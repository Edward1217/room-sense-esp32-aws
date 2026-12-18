import os
import os, re
from datetime import datetime

DEVICE=os.environ["DEVICE"]
def parse(msg):
    lines=msg["Message"].splitlines()
    if len(lines)<3 or lines[0].strip()!=DEVICE:
        return []
    ts=datetime.fromisoformat(msg["Timestamp"])
    if ts.tzinfo is None:
        raise ValueError("Missing SNS timezone")
    millis=int(ts.timestamp()*1000)
    text=lines[1] if lines[1].startswith("設備") else lines[2]
    stamp=re.search(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)',msg["Message"])
    detail=" · ".join(x for x in lines[3:] if re.fullmatch(r'(?:溫度|相對濕度|距離量測) -?[0-9.]+ ?(?:°C|%|秒)',x))
    for i,label in enumerate(text.split("、")):
        if label in ("設備離線","設備恢復上線"):
            kind="設備連線"
            action="open" if label=="設備離線" else "close"
        else:
            m=re.fullmatch("(高溫|低溫|高濕度|低濕度)(警報|持續提醒|恢復正常)",label)
            if not m:
                continue
            kind=m[1]
            action={"警報":"open","持續提醒":"repeat","恢復正常":"close"}[m[2]]
        yield dict(deviceId=DEVICE,eventKey=f"{millis:013d}#{msg['MessageId']}#{i}",
                   at=millis,kind=kind,action=action,label=label,detail=detail,
                   sample=stamp[0] if stamp else "",expiresAt=millis//1000+90*86400)

def handler(event,context):
    import boto3
    table=boto3.resource("dynamodb").Table(os.environ["TABLE"])
    count=0
    for record in event["Records"]:
        msg=record["Sns"]
        if msg["TopicArn"]!=os.environ["TOPIC"]:
            raise ValueError("Unexpected topic")
        for item in parse(msg):
            table.put_item(Item=item)
            count+=1
    print("events",count)
    return {"events":count}
