import os
import os,time,json
from datetime import datetime,timezone

DEVICE=os.environ["DEVICE"]
DAY=86400000
def iso(ms):
    return datetime.fromtimestamp(ms/1000,timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

def rows(table,field,lo,hi,maximum):
    args=dict(KeyConditionExpression="deviceId=:d AND #k BETWEEN :a AND :b",
        ExpressionAttributeNames={"#k":field},ExpressionAttributeValues={":d":DEVICE,":a":lo,":b":hi},
        Limit=1000)
    if field=="timestamp":
        args["ProjectionExpression"]="#k"
    count=0
    while True:
        page=table.query(**args)
        count+=len(page["Items"])
        if count>maximum:
            raise OverflowError()
        yield from page["Items"]
        if not page.get("LastEvaluatedKey"):
            return
        args["ExclusiveStartKey"]=page["LastEvaluatedKey"]

def coverage(stamps,start,end):
    # Union of [sample, sample + 180 s] intersected with the selected range.
    cursor=start
    total=0
    for t in stamps:
        stop=min(end,t+180000)
        total+=max(0,stop-max(cursor,t))
        cursor=max(cursor,stop)
    return round(total*100/(end-start),2)

def history(db,start,end):
    stream=rows(db.Table(os.environ["TABLE"]),"eventKey",f"{start:013d}#",f"{end:013d}",3000)
    opens={}
    events=[]
    for row in stream:
        e={k:row[k] for k in ("kind","action","label","detail","sample")}
        e["at"]=int(row["at"])
        key=e["kind"]
        if e["action"]=="open":
            opens[key]=e["at"]
        elif e["action"]=="close" and key in opens:
            e["durationSeconds"]=(e["at"]-opens.pop(key))//1000
        events.append(e)
    return events[::-1]

def handle(event,now,db_factory):
    def reply(status,**data):
        return {"statusCode":status,"headers":{"Content-Type":"application/json","Cache-Control":"no-store"},
                "body":json.dumps(data,ensure_ascii=False)}
    claims=event.get("requestContext",{}).get("authorizer",{}).get("jwt",{}).get("claims",{})
    if claims.get("token_use")!="access" or not claims.get("sub"):
        return reply(401)
    if claims["sub"]!=os.environ["OWNER_SUB"]:
        return reply(403)
    if event.get("routeKey")!="GET /devices/"+DEVICE[-2:]+"/alarm-history":
        return reply(404)
    q=event.get("queryStringParameters") or {}
    try:
        start=int(q.get("from",now-DAY))
        end=min(now,int(q.get("to",now)))
        if start<now-90*DAY or not 0<end-start<=7*DAY+3600000:
            return reply(400)
        db=db_factory()
        if q.get("metric")=="availability":
            samples=rows(db.Table("EnvironmentReadings"),"timestamp",iso(start-180000),iso(end),13000)
            times=[int(datetime.fromisoformat(r["timestamp"]).timestamp()*1000) for r in samples]
            return reply(200,percent=coverage(times,start,end) if times else None,samples=len(times))
        return reply(200,items=history(db,start,end))
    except (ValueError,TypeError):
        return reply(400)
    except OverflowError:
        return reply(413)

def handler(event,context):
    import boto3
    return handle(event,int(time.time()*1000),lambda:boto3.resource("dynamodb"))
