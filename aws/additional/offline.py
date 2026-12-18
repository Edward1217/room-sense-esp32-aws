import os
"""Scheduled checks only. Manual {} invocations are read-only."""
import os, time, json, uuid
from datetime import datetime, timezone

DEVICE=os.environ["DEVICE"]
KEY = {"deviceId": "OFFLINE#" + DEVICE}

def check(db, sns, now, live):
    table = db.Table("AlarmSettings")
    def read(key):
        return table.get_item(Key=key, ConsistentRead=True).get("Item", {})
    cfg = read({"deviceId": DEVICE})
    if not cfg:return dict(status="waiting")
    for k in ("alarmEnabled","emailEnabled","recoveryEnabled"):
        if type(cfg.get(k)) is not bool:
            raise ValueError("Missing or invalid AlarmSettings: "+k)
    state = read(KEY)
    end = datetime.fromtimestamp(now+60, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = db.Table("EnvironmentReadings").query(
        KeyConditionExpression="deviceId = :d AND #t <= :end",
        ExpressionAttributeNames={"#t":"timestamp"},
        ExpressionAttributeValues={":d":DEVICE, ":end":end},
        ProjectionExpression="#t", ConsistentRead=True,
        ScanIndexForward=False, Limit=1)["Items"]
    if not rows:
        raise RuntimeError("No eligible sample. Verify device, UTC clock and table.")
    stamp = rows[0]["timestamp"]
    at = datetime.fromisoformat(stamp)
    if at.tzinfo is None:
        raise ValueError("Expected UTC timestamp")
    age = int(now-at.timestamp())
    offline = age > 180
    enabled = cfg["alarmEnabled"] and cfg["emailEnabled"]
    previous = state.get("phase")
    phase = ("OFFLINE" if offline else "ONLINE") if enabled else "MUTED"
    notice = None
    if phase=="OFFLINE" and previous!="OFFLINE":
        notice = "Device offline"
    if phase=="ONLINE" and previous=="OFFLINE" and cfg["recoveryEnabled"]:
        notice = "Device back online"
    result = dict(mode="live" if live else "preview", latest=stamp,
                  ageSeconds=age, status="OFFLINE" if offline else "ONLINE",
                  phase=phase, previous=previous, notice=notice)
    if not live or previous==phase:
        return result
    # A short lease protects SNS publishing across overlapping schedule deliveries.
    revision = int(state.get("revision",0))
    token = uuid.uuid4().hex
    try:
        table.update_item(Key=KEY,
            UpdateExpression="SET leaseOwner=:id, leaseUntil=:expiry",
            ConditionExpression="(attribute_not_exists(revision) OR revision=:rev) AND "
                                "(attribute_not_exists(leaseUntil) OR leaseUntil < :now)",
            ExpressionAttributeValues={":id":token,":expiry":now+45,":now":now,":rev":revision})
    except db.meta.client.exceptions.ConditionalCheckFailedException:
        return dict(result, skipped="busy_or_changed")
    # Failure leaves a lease that expires before the next regular check.
    if notice:
        result["messageId"] = sns.publish(TopicArn=os.environ["TOPIC"],
            Subject="[ESP32] "+notice,
            Message=f"{DEVICE}\n{notice}\nLast reading (UTC) {stamp}\nSample age {age} s\n"
                    "No new reading for over 180 seconds. Check power, network connectivity and telemetry uploads."
                    if offline else f"{DEVICE}\n{notice}\nLatest reading (UTC) {stamp}")["MessageId"]
    table.update_item(Key=KEY,
        UpdateExpression="SET #p=:phase, revision=:rev, changedAtEpoch=:now, "
                         "sampleAtChange=:stamp REMOVE leaseOwner, leaseUntil",
        ConditionExpression="leaseOwner=:id",
        ExpressionAttributeNames={"#p":"phase"},
        ExpressionAttributeValues={":phase":phase,":rev":revision+1,":now":now,
                                   ":stamp":stamp,":id":token})
    return result

def handler(event, context):
    import boto3
    live = os.getenv("MODE")=="live" and event=={"action":"scheduled-check"}
    result = check(boto3.resource("dynamodb"),boto3.client("sns"),int(time.time()),live)
    print(json.dumps(result,ensure_ascii=False))
    return result
