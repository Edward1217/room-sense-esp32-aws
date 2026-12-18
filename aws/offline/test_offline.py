from unittest.mock import MagicMock
import datetime as dt, yaml, os
from pathlib import Path
class Loader(yaml.SafeLoader): pass
Loader.add_multi_constructor('!', lambda l,t,n:l.construct_sequence(n) if isinstance(n,yaml.SequenceNode) else n.value)
template=yaml.load(Path("Lab23-Offline.yaml").read_text(),Loader=Loader)
src=template['Resources']['Checker']['Properties']['Code']['ZipFile']
assert src==Path('index.py').read_text()
exec(compile(src,'index.py','exec'))
os.environ['TOPIC']='mock'
db=MagicMock()
sns=MagicMock()
table=db.Table.return_value
sns.publish.return_value={'MessageId':'test'}
cfg=dict(alarmEnabled=True,emailEnabled=True,recoveryEnabled=True)
state={}
table.get_item.side_effect=lambda Key,**kw:{'Item':state.copy() if Key==KEY else cfg}
class Conflict(Exception): pass
db.meta.client.exceptions.ConditionalCheckFailedException=Conflict
def write(Key,ExpressionAttributeValues,**kw):
    assert Key==KEY
    v=ExpressionAttributeValues
    if ':expiry' in v:
        if state.get('lock',0)>=v[':now']:raise Conflict
        state['lock']=v[':expiry']
    else:state.update(phase=v[':phase'],revision=v[':rev'],lock=0)
table.update_item.side_effect=write
now=1797540000
def run(age,live=True,delay=0):
    stamp=dt.datetime.fromtimestamp(now+delay-age,dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    table.query.return_value={'Items':[] if age==-1 else [{'timestamp':stamp}]}
    return check(db,sns,now+delay,live)
assert run(181,False)['notice']=='Device offline' and not state and not sns.publish.called
assert run(180)['phase']=='ONLINE'
assert run(181)['notice']=='Device offline'
assert run(600)['notice']==None and sns.publish.call_count==1
assert run(10)['notice']=='Device back online'
assert run(60)['notice']==None and sns.publish.call_count==2
cfg['alarmEnabled']=False
assert run(300)['phase']=='MUTED'
cfg.update(alarmEnabled=True,emailEnabled=False)
assert run(301)['phase']=='MUTED' and sns.publish.call_count==2
cfg.update(emailEnabled=True,recoveryEnabled=False)
assert run(302)['notice']=='Device offline'
assert run(4)['notice']==None and sns.publish.call_count==3
try:run(-1);assert False
except RuntimeError:pass
sns.publish.side_effect=RuntimeError()
try:run(400);assert False
except RuntimeError:pass
assert state['phase']=='ONLINE'
assert run(405,True,5)['skipped']=='busy_or_changed'
sns.publish.side_effect=None
assert run(460,True,60)['messageId']=='test'
assert 'Device offline' in sns.publish.call_args.kwargs['Subject']
print('PASS yaml, preview, boundary, alert, dedup, recovery, mute, no sample, publish failure, lease and retry')
