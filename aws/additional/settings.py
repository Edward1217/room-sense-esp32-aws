import os
"""HTTP API payload 2.0. Require the Cognito JWT authorizer on both routes.
Only trusted operators should have permission to invoke Lambda directly.
"""
import json
import os
from datetime import datetime, timezone
from decimal import Decimal

DEVICE=os.environ["DEVICE"]
FLAGS = ('alarmEnabled','emailEnabled','recoveryEnabled','highTempEnabled',
         'lowTempEnabled','highHumidityEnabled','lowHumidityEnabled')
LIMITS = ('lowTemp','highTemp','lowHumidity','highHumidity')
FIELDS = FLAGS + LIMITS + ('cooldownMinutes',)


def reply(code, **data):
    def numeric(value):
        if isinstance(value, Decimal):
            return int(value) if value == int(value) else float(value)
        raise TypeError()
    return {'statusCode': code,
            'headers': {'Content-Type': 'application/json', 'Cache-Control': 'no-store'},
            'body': json.dumps(data, default=numeric, ensure_ascii=False)}


def valid(settings):
    for key in FLAGS:
        if type(settings.get(key)) is not bool:
            return False
    for key in LIMITS:
        n = settings.get(key)
        if type(n) not in (int, Decimal):
            return False
        if isinstance(n, Decimal) and not n.is_finite():
            return False
        low, high = (0,100) if 'Humidity' in key else (-40,85)
        if not low <= n <= high or n != Decimal(n).quantize(Decimal('0.1')):
            return False
    minutes = settings.get('cooldownMinutes')
    return (type(minutes) in (int, Decimal) and minutes in (5,15,30,60)
            and settings['lowTemp'] < settings['highTemp']
            and settings['lowHumidity'] < settings['highHumidity'])


def table_resource():
    import boto3
    return boto3.resource('dynamodb', region_name='us-east-2').Table('AlarmSettings')


def handler(event, context):
    ctx = event.get('requestContext') or {}
    auth = ctx.get('authorizer') or {}
    claims = (auth.get('jwt') or {}).get('claims') or {}
    if not claims.get('sub') or claims.get('token_use') != 'access':
        return reply(401, error='Access token required')
    owner = os.environ.get('OWNER_SUB','').strip()
    if not owner:
        return reply(503, error='Configure OWNER_SUB')
    if claims['sub'] != owner:
        return reply(403, error='Forbidden')
    method = (ctx.get('http') or {}).get('method')
    if method not in ('GET','PUT') or event.get('routeKey') != method+' /devices/'+DEVICE[-2:]+'/alarm-settings':
        return reply(404, error='Unknown route')
    table = table_resource()
    key = {'deviceId': DEVICE}
    item = table.get_item(Key=key, ConsistentRead=True).get('Item')
    if not item:
        return reply(404, error='Settings not found')
    settings = {k:item.get(k) for k in FIELDS}
    version = int(item.get('settingsVersion',0))
    if method == 'GET':
        state = table.get_item(Key={'deviceId':'STATE#'+DEVICE}, ConsistentRead=True).get('Item',{})
        return reply(200, deviceId=DEVICE, settings=settings, version=version,
                     updatedAt=item.get('updatedAt'), active=state.get('active',{}),
                     lastSampleMs=state.get('lastSampleMs'))
    if event.get('isBase64Encoded') or not isinstance(event.get('body'),str):
        return reply(400, error='Send JSON text')
    try:
        data = json.loads(event['body'], parse_float=Decimal)
    except (ValueError, ArithmeticError, RecursionError):
        return reply(400, error='Invalid JSON')
    if not isinstance(data,dict) or type(data.get('version')) is not int:
        return reply(400, error='Integer version required')
    if data.pop('version') != version:
        return reply(409, error='Reload settings')
    if not data or not set(data).issubset(FIELDS):
        return reply(400, error='Unknown or missing settings')
    settings.update(data)
    if not valid(settings):
        return reply(400, error='Invalid flags, thresholds or cooldown')
    stamp = datetime.now(timezone.utc).isoformat()
    changes = dict(data, settingsVersion=version+1, updatedAt=stamp)
    names = {'#'+k:k for k in changes}
    values = {':'+k:v for k,v in changes.items()}
    values[':expected'] = version
    check = '#settingsVersion = :expected'
    if version == 0:
        check = '(attribute_not_exists(#settingsVersion) OR '+check+')'
    try:
        table.update_item(Key=key,
            UpdateExpression='SET '+', '.join('#'+k+' = :'+k for k in changes),
            ConditionExpression='attribute_exists(deviceId) AND '+check,
            ExpressionAttributeNames=names, ExpressionAttributeValues=values)
    except table.meta.client.exceptions.ConditionalCheckFailedException:
        return reply(409, error='Reload settings')
    return reply(200, deviceId=DEVICE, settings=settings, version=version+1, updatedAt=stamp)
