import os
os.environ["TOPIC"]="mock"
import lambda_function as a
import sys, os, datetime
from unittest.mock import MagicMock
cfg=dict(highTemp=30, lowTemp=15, highHumidity=70, lowHumidity=30,
         cooldownMinutes=30, recoveryEnabled=True, alarmEnabled=False, emailEnabled=True)
cfg.update({k+'Enabled':True for k in a.RULES})
sdk=MagicMock()
sys.modules['boto3']=sdk
table=sdk.resource().Table()
state={}
table.get_item.side_effect=lambda Key,**kw: {'Item':cfg if Key['deviceId']==a.DEVICE else state}
event=dict(deviceId=a.DEVICE, simulate=True)
run=lambda: a.lambda_handler(event,None)
r=run()
print(r)
assert [len(i['notices']) for i in r['results']]==[1,0,1,1,2,2]
event=dict(deviceId=a.DEVICE,temperature=30,humidity=30,timestamp=datetime.datetime.now(datetime.timezone.utc).isoformat())
os.environ.pop('ALARM_MODE',None)
assert not run()['notices']
table.update_item.assert_not_called()
os.environ['ALARM_MODE']='live'
event['temperature']=32
assert run()['status']=='disabled'
sdk.client().publish.assert_not_called()
cfg['alarmEnabled']=True
assert run()['notices']==['High temperature alert']
sdk.client().publish.assert_called_once()
state['lastSampleMs']=int(datetime.datetime.fromisoformat(event['timestamp']).timestamp()*1000)
assert run()['status']=='duplicate_or_older'
assert a.evaluate(dict(cfg,highTempEnabled=False), event, {}, 0)==({},[])
assert a.evaluate(dict(cfg,recoveryEnabled=False),dict(event,temperature=22),{'highTemp':0},60)==({},[])
print('OK')
