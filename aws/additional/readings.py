import os
"""ESP32 read API for Lambda console and API Gateway HTTP API payload 2.0."""
import json
import logging
import math
from datetime import datetime, timedelta, timezone
from statistics import fmean
import boto3

db = boto3.client("dynamodb")
DEVICE=os.environ["DEVICE"]
TABLE = "EnvironmentReadings"


def response(code, data):
    return {"statusCode": code, "headers": {"Content-Type": "application/json",
                                            "Cache-Control": "no-store"},
            "body": json.dumps(data, allow_nan=False, separators=(",", ":"))}


def iso(t):
    return t.strftime("%Y-%m-%dT%H:%M:%SZ")


def network(item):
    out={}
    for k,lo,hi in (("rssi",-127,-1),("wifiReconnects",0,4294967295)):
        try:
            n=int(item[k]["N"])
            if lo<=n<=hi:out[k]=n
        except (KeyError,ValueError,TypeError):pass
    boot=item.get("bootId",{}).get("S")
    if boot and len(boot)==8 and all(c in "0123456789abcdef" for c in boot):
        out["bootId"]=boot
    return out

def readings(hours):
    args = dict(TableName=TABLE, KeyConditionExpression="deviceId = :id",
                ExpressionAttributeValues={":id": {"S": DEVICE}})
    if hours is None:
        args.update(ScanIndexForward=False, Limit=1)
    else:
        end = datetime.now(timezone.utc)
        args["KeyConditionExpression"] += " AND #ts BETWEEN :start AND :end"
        args["ExpressionAttributeNames"] = {"#ts": "timestamp"}
        args["ExpressionAttributeValues"].update({
            ":start": {"S": iso(end - timedelta(hours=hours))},
            ":end": {"S": iso(end)}})
    while True:
        page = db.query(**args)
        for item in page["Items"]:
            yield {"deviceId": DEVICE, "timestamp": item["timestamp"]["S"],
                   "temperature": float(item["temperature"]["N"]),
                   "humidity": float(item["humidity"]["N"]),
                   **network(item), "wifiQuality": item.get("wifiQuality", {}).get("S")}
        if not page.get("LastEvaluatedKey") or hours is None:
            return
        args["ExclusiveStartKey"] = page["LastEvaluatedKey"]


def handler(event, context):
    claims=event.get("requestContext",{}).get("authorizer",{}).get("jwt",{}).get("claims",{})
    if claims.get("token_use")!="access" or claims.get("sub")!=os.environ["OWNER_SUB"]:
        return response(403, {"error":"Forbidden"})
    http = event.get("requestContext", {}).get("http", {})
    if http.get("method", event.get("httpMethod", "GET")) != "GET":
        return response(405, {"error": "GET only"})
    path = event.get("rawPath") or event.get("path") or "/latest"
    path=path.removeprefix("/devices/"+DEVICE[-2:])
    if path not in ("/latest", "/history", "/statistics"):
        return response(404, {"error": "Unknown route"})
    try:
        if path == "/latest":
            row = next(readings(None), None)
            return response(200, row) if row else response(404, {"error": "No readings"})
        raw = str((event.get("queryStringParameters") or {}).get("hours", "24"))
        if not (raw.isascii() and raw.isdigit() and len(raw) <= 3 and 1 <= int(raw) <= 168):
            return response(400, {"error": "hours must be an integer from 1 to 168"})
        hours = int(raw)
        rows = list(readings(hours))
        data = {"deviceId": DEVICE, "hours": hours, "count": len(rows)}
        if path == "/history":
            data["items"] = rows
        else:
            for field in ("temperature", "humidity"):
                values = [r[field] for r in rows if math.isfinite(r[field])]
                data[field] = ({"min": min(values), "max": max(values),
                                "avg": round(fmean(values), 2)} if values else None)
        return response(200, data)
    except Exception:
        logging.exception("Failed to query or decode EnvironmentReadings")
        return response(500, {"error": "Check Lambda logs for details"})
