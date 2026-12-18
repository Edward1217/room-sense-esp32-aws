import os
"""ESP32 alarm processor. Handler: lambda_function.lambda_handler."""
import os
import time
from datetime import datetime,timezone
from math import isfinite
from uuid import uuid4

DEVICE=os.environ["DEVICE"]
STATE = "STATE#" + DEVICE
TOPIC = os.environ["TOPIC"]
RULES = {
    "highTemp": ("temperature", 1, "High temperature"),
    "lowTemp": ("temperature", -1, "Low temperature"),
    "highHumidity": ("humidity", 1, "High humidity"),
    "lowHumidity": ("humidity", -1, "Low humidity"),
}


def number(x):
    if isinstance(x, (bool, str)) or not isfinite(float(x)):
        raise ValueError("Invalid measurement or setting")
    return float(x)


def evaluate(cfg, sample, previous, now):
    values = {k: number(sample[k]) for k in ("temperature", "humidity")}
    if not 0 <= values["humidity"] <= 100:
        raise ValueError("Humidity out of range")
    interval = int(cfg["cooldownMinutes"]) * 60
    if interval < 60:
        raise ValueError("Minimum cooldown is one minute")
    active, notices = {}, []
    abnormal = {field for key, (field, direction, _) in RULES.items()
                if cfg[key+"Enabled"] is True
                and direction * (values[field] - number(cfg[key])) > 0}
    for key, (field, direction, label) in RULES.items():
        if cfg[key + "Enabled"] is not True:
            continue
        limit = number(cfg[key])
        last = previous.get(key)
        if direction * (values[field] - limit) > 0:
            if last is None or now - int(last) >= interval:
                notices.append(label + (" alert" if last is None else " reminder"))
                active[key] = now
            else:
                active[key] = int(last)
        elif field not in abnormal and last is not None and cfg["recoveryEnabled"] is True:
            notices.append(label + " recovered")
    return active, notices


def handler(event, context):
    import boto3
    if event.get("deviceId") != DEVICE:
        raise ValueError("Unexpected deviceId")
    table = boto3.resource("dynamodb", region_name="us-east-2").Table("AlarmSettings")
    def read(key):
        return table.get_item(Key={"deviceId": key}, ConsistentRead=True).get("Item", {})

    from decimal import Decimal
    stamp=datetime.strptime(event["timestamp"],"%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    if not -60<=time.time()-stamp.timestamp()<=300:
        return {"status":"outside_time_window"}
    temp,rh=number(event["temperature"]),number(event["humidity"])
    if not -40<=temp<=85 or not 0<=rh<=100:raise ValueError("invalid reading")
    extra={}
    for k,lo,hi in (("rssi",-127,-1),("wifiReconnects",0,4294967295)):
        if type(event.get(k)) is int and lo<=event[k]<=hi:extra[k]=event[k]
    boot=event.get("bootId")
    if isinstance(boot,str) and len(boot)==8 and all(c in "0123456789abcdef" for c in boot):extra["bootId"]=boot
    boto3.resource("dynamodb").Table("EnvironmentReadings").put_item(Item={**extra,
        "deviceId":DEVICE,"timestamp":event["timestamp"],"temperature":Decimal(str(temp)),
        "humidity":Decimal(str(rh)),"wifiQuality":str(event.get("wifiQuality") or "—")[:40]})
    cfg = read(DEVICE)
    if not cfg:
        try:
            table.put_item(Item=dict(deviceId=DEVICE,alarmEnabled=False,emailEnabled=True,
                recoveryEnabled=True,lowTemp=15,highTemp=30,lowHumidity=30,highHumidity=70,
                highTempEnabled=True,lowTempEnabled=True,lowHumidityEnabled=True,highHumidityEnabled=True,
                cooldownMinutes=30),ConditionExpression="attribute_not_exists(deviceId)")
        except table.meta.client.exceptions.ConditionalCheckFailedException:
            pass
        cfg=read(DEVICE)
    if not cfg:
        raise RuntimeError("AlarmSettings item missing")
    if os.getenv("ALARM_MODE") != "live":
        return {"mode": "preview", "notices": evaluate(cfg, event, {}, 0)[1]}

    ts=int(stamp.timestamp()*1000)
    now=int(time.time())
    state = read(STATE)
    if ts <= state.get("lastSampleMs", -1):
        return {"status": "duplicate_or_older"}
    enabled = cfg["alarmEnabled"] is True and cfg["emailEnabled"] is True
    if enabled:
        active, notices = evaluate(cfg, event, state.get("active", {}), now)
    else:
        active, notices = {}, []

    # Reserve the state before sending. Concurrent conflicts raise for async retry.
    key = {"deviceId": STATE}
    token = str(uuid4())
    table.update_item(Key=key,
        UpdateExpression="SET leaseToken=:token, leaseUntil=:expiry",
        ConditionExpression="(attribute_not_exists(leaseUntil) OR leaseUntil < :now) AND "
                            "(attribute_not_exists(lastSampleMs) OR lastSampleMs = :old)",
        ExpressionAttributeValues={":token": token, ":expiry": now+30, ":now": now,
                                   ":old": int(state.get("lastSampleMs", -1))})
    try:
        if notices:
            message = (f"{DEVICE}\n{event['timestamp']}\n" + ", ".join(notices)
                       + f"\nTemperature {event['temperature']} °C\nRelative humidity {event['humidity']}%")
            boto3.client("sns", region_name="us-east-2").publish(
                TopicArn=TOPIC, Subject=("[ESP32] " + ", ".join(notices))[:99], Message=message)
        table.update_item(Key=key,
            UpdateExpression="SET #a=:active, lastSampleMs=:ts REMOVE leaseToken, leaseUntil",
            ConditionExpression="leaseToken=:token",
            ExpressionAttributeNames={"#a": "active"},
            ExpressionAttributeValues={":token": token, ":active": active, ":ts": ts})
    except Exception:
        table.update_item(Key=key, UpdateExpression="REMOVE leaseToken, leaseUntil",
                          ConditionExpression="leaseToken=:token",
                          ExpressionAttributeValues={":token": token})
        raise
    return {"status": "processed" if enabled else "disabled", "notices": notices}
