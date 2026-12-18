import json,os
from unittest.mock import MagicMock
import reader,writer
os.environ.update(TABLE="test",OWNER_SUB="owner")
def make(body,ts,id):
    return list(writer.parse(dict(Message=writer.DEVICE+"\n"+body,MessageId=id,Timestamp=ts)))
a=make("2026-12-17T22:36:49Z\nLow temperature alert\nTemperature 16.7 °C\nRelative humidity 58.1%","2026-12-17T22:36:49.000Z","1")
b=make("2026-12-17T22:38:49Z\nLow temperature recovered\nTemperature 16.7 °C\nRelative humidity 58.1%","2026-12-17T22:38:49Z","2")
c=make("Device offline\nLast reading (UTC) 2026-12-18T16:03:07Z\nSample age 238 s\ndescription","2026-12-18T16:07:05Z","3")
d=make("Device back online\nLatest reading (UTC) 2026-12-18T17:15:44Z","2026-12-18T17:16:05Z","4")
assert c[0]["detail"]=="Sample age 238 s" and d[0]["sample"].endswith("44Z")
assert a[0]['detail']=="Temperature 16.7 °C · Relative humidity 58.1%"
m=make("2026-12-17T22:36:49Z\nLow temperature alert, High humidity reminder","2026-12-17T22:36:49Z","1")
assert m[0]['eventKey']==a[0]['eventKey'] and m[1]['action']=='repeat' and m[0]['eventKey']!=m[1]['eventKey']
assert not make("test\ntest","2026-12-17T22:36:49Z","5")
db=MagicMock()
db.Table.return_value.query.side_effect=[{"Items":a+b,"LastEvaluatedKey":{"test":1}},{"Items":c+d}]
now=d[0]['at']+100
def get(sub="owner",token="access",params=None):
    return reader.handle(dict(routeKey="GET /alarm-history",queryStringParameters=params,
           requestContext=dict(authorizer=dict(jwt=dict(claims=dict(sub=sub,token_use=token))))),now,lambda:db)
assert get("someone")["statusCode"]==403 and get(token="id")["statusCode"]==401
assert get(params={"from":"0"})["statusCode"]==400 and not db.Table.called
data=json.loads(get()["body"])["items"]
assert len(data)==4 and data[0]["durationSeconds"]==4140 and data[2]["durationSeconds"]==120
assert reader.coverage([-60000,0,60000,420000],0,600000)==70
assert reader.coverage([-120000,400000],0,120000)==50
template=json.load(open('Lab24-History.json'))
for name in ['Writer','Reader']:
    assert template["Resources"][name]["Properties"]["Code"]["ZipFile"]==open(name.lower()+'.py').read()
assert template["Resources"]["Route"]["Properties"]["AuthorizationType"]=="JWT"
print("PASS notification formats, stable keys, pagination, pairing, JWT claims, range, coverage, inline code")
