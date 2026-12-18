import sys, json, unittest
from unittest.mock import MagicMock
sys.modules["boto3"] = MagicMock()
import lambda_function as app
import os
os.environ["OWNER_SUB"]="test-user"

def item(value):
    return {"timestamp":{"S":"2026-12-13T23:14:06Z"},"temperature":{"N":"22.4"},
            "humidity":{"N":str(value)},"wifiQuality":{"S":"Very Good"}}

class Tests(unittest.TestCase):
    def setUp(self):
        app.db = MagicMock()

    def call(self, path, hours="24", expected=200):
        result = app.lambda_handler({"requestContext":{"authorizer":{"jwt":{"claims":{"sub":"test-user","token_use":"access"}}}},"rawPath":path,"queryStringParameters":{"hours":hours}},None)
        self.assertEqual(result["statusCode"],expected)
        return json.loads(result["body"])

    def test_denied(self):
        self.assertEqual(app.lambda_handler({},None)["statusCode"],403)
        app.db.query.assert_not_called()

    def test_latest(self):
        app.db.query.return_value={"Items":[item(28.1)]}
        self.assertEqual(self.call("/latest")["humidity"],28.1)
        args=app.db.query.call_args.kwargs
        self.assertEqual(args["Limit"],1)
        self.assertFalse(args["ScanIndexForward"])

    def test_network(self):
        row=dict(item(44),rssi={"N":"-67"},wifiReconnects={"N":"2"},bootId={"S":"876543ab"})
        self.assertEqual(app.network(row),dict(rssi=-67,wifiReconnects=2,bootId="876543ab"))
        self.assertEqual(app.network(item(44)),{})
        self.assertEqual(app.network({"rssi":{"N":"0"}}),{})
        app.db.query.return_value={"Items":[row,item(40)]}
        self.assertEqual(self.call("/history","25")["items"][0]["rssi"],-67)

    def test_pages(self):
        key={"deviceId":{"S":app.DEVICE},"timestamp":{"S":"2026-12-13T23:13:06Z"}}
        app.db.query.side_effect=[{"Items":[item(28.2)],"LastEvaluatedKey":key},{"Items":[item(28.1)]}]
        self.assertEqual(self.call("/history","168")["count"],2)
        self.assertEqual(app.db.query.call_args.kwargs["ExclusiveStartKey"],key)

    def test_stats(self):
        app.db.query.return_value={"Items":[item(28.2),item(28.1)]}
        self.assertEqual(self.call("/statistics")["humidity"],{"min":28.1,"max":28.2,"avg":28.15})

    def test_empty(self):
        app.db.query.return_value={"Items":[]}
        self.call("/latest",expected=404)
        self.assertEqual(self.call("/history")["items"],[])
        self.assertIsNone(self.call("/statistics")["humidity"])

    def test_invalid(self):
        for hours in ["0","169","-1","abc","1.5"]:
            self.call("/history",hours,400)
        self.call("/other",expected=404)
        app.db.query.assert_not_called()

if __name__ == "__main__":
    unittest.main()
