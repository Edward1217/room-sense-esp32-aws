import unittest, json, os
from unittest.mock import MagicMock
import lambda_function as f
os.environ['OWNER_SUB']='example'
class Test(unittest.TestCase):
    def setUp(self):
        self.t=MagicMock()
        f.table_resource=lambda:self.t
        self.item=dict.fromkeys(f.FLAGS,True)
        self.item.update(lowTemp=15,highTemp=30,lowHumidity=30,highHumidity=70,cooldownMinutes=30)
        self.t.get_item.return_value={'Item':self.item}
    def call(self,method='GET',sub='example',token='access',**kw):
        event={'routeKey':method+' /alarm-settings','requestContext':{'http':{'method':method},'authorizer':{'jwt':{'claims':{'sub':sub,'token_use':token}}}},'body':json.dumps(kw)}
        return f.lambda_handler(event,None)['statusCode']
    def test_get(self):
        self.assertEqual(self.call(),200)
        self.assertEqual(self.t.get_item.call_count,2)
        self.t.update_item.assert_not_called()
    def test_auth(self):
        self.assertEqual(f.lambda_handler({},None)['statusCode'],401)
        self.assertEqual(self.call(token='id'),401)
        self.assertEqual(self.call('PUT',sub='other'),403)
        self.t.get_item.assert_not_called()
    def test_update(self):
        self.assertEqual(self.call('PUT',version=0,alarmEnabled=False,highTemp=29.5),200)
        args=self.t.update_item.call_args.kwargs
        self.assertEqual(args['Key'],{'deviceId':f.DEVICE})
        self.assertEqual(args['ExpressionAttributeValues'][':settingsVersion'],1)
    def test_validation(self):
        for d in [dict(deviceId='x'),dict(active={}),dict(alarmEnabled=1),dict(lowTemp=30),dict(highHumidity=101),dict(cooldownMinutes=1),dict(highTemp=30.22),dict(lowHumidity=80)]:
            self.assertEqual(self.call('PUT',version=0,**d),400)
        self.t.update_item.assert_not_called()
    def test_conflict(self):
        self.assertEqual(self.call('PUT',version=2,highTemp=31),409)
        self.t.update_item.assert_not_called()
if __name__=='__main__':
    unittest.main()
