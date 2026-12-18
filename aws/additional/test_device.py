import os, sys, json,time
from types import SimpleNamespace
from datetime import datetime,timezone
os.environ.update(DEVICE="ESP32-Environment-02",TOPIC="test",OWNER_SUB="owner",ALARM_MODE="live")
import ingest,writer,offline,settings,reader
device=ingest.DEVICE
class Table:
 def __init__(self):self.data={}
 def get_item(self,Key,**kw):
  k=Key["deviceId"]
  return {"Item":self.data[k]} if k in self.data else {}
 def put_item(self,Item,**kw):self.data[Item["deviceId"]]=Item
 def update_item(self,Key,ExpressionAttributeValues,**kw):
  k=Key["deviceId"]
  assert k.endswith("02")
  v=ExpressionAttributeValues
  i=self.data.setdefault(k,{})
  if ":ts" in v:i.update(lastSampleMs=v[":ts"],active=v[":active"])
  if ":phase" in v:i["phase"]=v[":phase"]
 def query(self,**kw):
  assert kw["ExpressionAttributeValues"][":d"]==device
  return {"Items":list(self.data.values())}
class SNS:
 def __init__(self):self.messages=[]
 def publish(self,**kw):
  self.messages.append(kw["Message"])
  return {"MessageId":"test"}
tables={"AlarmSettings":Table(),"EnvironmentReadings":Table()}
sns=SNS()
db=SimpleNamespace(Table=tables.get)
sys.modules["boto3"]=SimpleNamespace(resource=lambda *a,**k:db,client=lambda *a,**k:sns)
now=int(time.time())
def sample(t):return dict(deviceId=device,timestamp=datetime.fromtimestamp(t,timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),temperature=34,humidity=45,rssi=-55,bootId='0a12bcde',wifiReconnects=1)
try:ingest.handler(dict(sample(now),deviceId="ESP32-Environment-01"),None)
except ValueError:pass
else:raise AssertionError()
assert not tables["EnvironmentReadings"].data
assert ingest.handler(sample(now-60),None)["status"]=="disabled"
assert not sns.messages
assert tables["EnvironmentReadings"].data[device]["rssi"]==-55
cfg=tables["AlarmSettings"].data[device]
cfg["alarmEnabled"]=True
assert ingest.handler(sample(now),None)["notices"]==["High temperature alert"]
assert ingest.handler(sample(now),None)["status"]=="duplicate_or_older"
assert offline.check(db,sns,now+181,True)["notice"]=="Device offline"
assert offline.check(db,sns,now+241,True)["notice"]==None
assert len(sns.messages)==2
for text in sns.messages:
 msg=dict(Timestamp=sample(now)["timestamp"],MessageId="test",Message=text)
 assert list(writer.parse(msg))[0]["deviceId"]==device
 assert not list(writer.parse(dict(msg,Message=text.replace(device,"ESP32-Environment-01"))))
claims=dict(sub="owner",token_use="access")
event=dict(requestContext=dict(authorizer=dict(jwt=dict(claims=claims)),http=dict(method="GET")),routeKey="GET /devices/02/alarm-settings")
assert settings.handler(event,None)["statusCode"]==200
claims["sub"]="wrong"
assert settings.handler(event,None)["statusCode"]==403
assert reader.handle(event,now*1000,lambda:db)["statusCode"]==403
template=json.load(open("../Lab27-Device.json"))
routes=[]
for r in template["Resources"].values():
 p=r["Properties"]
 if r["Type"]=="AWS::Lambda::Function":
  compile(p["Code"]["ZipFile"],"index.py","exec")
  assert 'def handler(' in p["Code"]["ZipFile"]
 if r["Type"]=="AWS::ApiGatewayV2::Route":
  assert p["AuthorizationType"]=="JWT"
  routes.append(p["RouteKey"])
assert len(routes)==5
print("PASS device IDs, first reading, disabled defaults, alarms, duplicates, offline, SNS parsing, owner checks and template")
