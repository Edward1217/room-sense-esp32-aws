import json,pathlib
ref=lambda k:{"Ref":k}
arn=lambda k:{"Fn::GetAtt":[k,"Arn"]}
sub=lambda s:{"Fn::Sub":s}
topic=sub("arn:aws:sns:us-east-2:${AWS::AccountId}:EnvironmentAlarmTopic")
resources={}
def add(name,t,**kw):
    resources[name]={"Type":"AWS::"+t,"Properties":kw}
def allow(action,target,**kw):
    return dict(Effect="Allow",Action=action,Resource=target,**kw)
def grant(action,target,keys=None):
    return allow(action,target,Condition={"ForAllValues:StringEquals":{"dynamodb:LeadingKeys":keys or [device]}})
def fn(name,file,env,rights):
    add(name+"Role","IAM::Role",AssumeRolePolicyDocument=dict(Version="2012-10-17",
       Statement=[allowTrust]),Policies=[dict(PolicyName="HistoryAccess",PolicyDocument=dict(
        Version="2012-10-17",Statement=rights+[allow(["logs:CreateLogStream","logs:PutLogEvents"],arn(name+"Logs"))]))])
    add(name+"Logs","Logs::LogGroup",LogGroupName=sub("/aws/lambda/Room26-${Number}-"+name),RetentionInDays=14)
    add(name,"Lambda::Function",FunctionName=sub("Room26-${Number}-"+name),Runtime="python3.13",
        Role=arn(name+"Role"),Timeout=25,MemorySize=512,Handler="index.handler",
        Environment={"Variables":{"TABLE":ref("History"),"DEVICE":device,**env}},
        Code={"ZipFile":pathlib.Path(file+".py").read_text()})
allowTrust=dict(Effect="Allow",Principal={"Service":"lambda.amazonaws.com"},Action="sts:AssumeRole")
add("History","DynamoDB::Table",BillingMode="PAY_PER_REQUEST",
    AttributeDefinitions=[dict(AttributeName=k,AttributeType="S") for k in ["deviceId","eventKey"]],
    KeySchema=[dict(AttributeName="deviceId",KeyType="HASH"),dict(AttributeName="eventKey",KeyType="RANGE")],
    TimeToLiveSpecification=dict(AttributeName="expiresAt",Enabled=True))
resources["History"].update(DeletionPolicy="Retain",UpdateReplacePolicy="Retain")
device=sub("ESP32-Environment-${Number}")
readings=sub("arn:aws:dynamodb:us-east-2:${AWS::AccountId}:table/EnvironmentReadings")
settings=sub("arn:aws:dynamodb:us-east-2:${AWS::AccountId}:table/AlarmSettings")
state=sub("STATE#ESP32-Environment-${Number}")
offline=sub("OFFLINE#ESP32-Environment-${Number}")
owner={"OWNER_SUB":ref("OwnerSub")}
fn("Readings","readings",owner,[grant("dynamodb:Query",readings)])
fn("Settings","settings",owner,[grant("dynamodb:GetItem",settings,[device,state]),grant("dynamodb:UpdateItem",settings)])
fn("Reader","reader",owner,[grant("dynamodb:Query",arn("History")),grant("dynamodb:Query",readings)])
fn("Writer","writer",{"TOPIC":topic},[grant("dynamodb:PutItem",arn("History"))])
fn("Ingest","ingest",{"TOPIC":topic,"ALARM_MODE":"live"},[grant("dynamodb:PutItem",readings),grant("dynamodb:PutItem",settings),grant("dynamodb:GetItem",settings,[device,state]),grant("dynamodb:UpdateItem",settings,[state]),allow("sns:Publish",topic)])
fn("Offline","offline",{"TOPIC":topic,"MODE":"live"},[grant("dynamodb:Query",readings),grant("dynamodb:GetItem",settings,[device,offline]),grant("dynamodb:UpdateItem",settings,[offline]),allow("sns:Publish",topic)])
def permit(k,name,service,source):
    add(k,"Lambda::Permission",FunctionName=ref(name),Principal=service+".amazonaws.com",Action="lambda:InvokeFunction",SourceArn=source,SourceAccount=ref("AWS::AccountId"))
permit("AllowTopic","Writer","sns",topic)
add("Subscription","SNS::Subscription",TopicArn=topic,Protocol="lambda",Endpoint=arn("Writer"))
resources["Subscription"]["DependsOn"]="AllowTopic"
add("Timer","Events::Rule",ScheduleExpression="rate(1 minute)",State="ENABLED",Targets=[dict(Arn=arn("Offline"),Id="Check",Input='{"action":"scheduled-check"}')])
permit("AllowTimer","Offline","events",arn("Timer"))
mqtt="home/room/esp32-${Number}/telemetry"
permit("AllowIoT","Ingest","iot",sub("arn:aws:iot:us-east-2:${AWS::AccountId}:rule/Room26_${Number}"))
add("Rule","IoT::TopicRule",RuleName=sub("Room26_${Number}"),TopicRulePayload=dict(AwsIotSqlVersion="2016-03-23",RuleDisabled=False,
 Sql=sub("SELECT deviceId, timestamp, temperature, humidity, wifiQuality, rssi, wifiReconnects, bootId FROM '"+mqtt+"' WHERE clientid() = 'ESP32-Environment-${Number}'"),Actions=[{"Lambda":{"FunctionArn":arn("Ingest")}}]))
resources["Rule"]["DependsOn"]="AllowIoT"
add("DevicePolicy","IoT::Policy",PolicyDocument=dict(Version="2012-10-17",Statement=[
 allow("iot:Connect",sub("arn:aws:iot:us-east-2:${AWS::AccountId}:client/ESP32-Environment-${Number}")),
 allow("iot:Publish",sub("arn:aws:iot:us-east-2:${AWS::AccountId}:topic/"+mqtt))]))
for name,routes in {"Readings":["GET latest","GET history"],"Reader":["GET alarm-history"],"Settings":["GET alarm-settings","PUT alarm-settings"]}.items():
    k=name+"Api"
    add(k,"ApiGatewayV2::Integration",ApiId=ref("ApiId"),IntegrationType="AWS_PROXY",IntegrationUri=arn(name),IntegrationMethod="POST",PayloadFormatVersion="2.0",TimeoutInMillis=29000)
    for i,route in enumerate(routes):
        verb,path=route.split()
        path="/devices/${Number}/"+path
        key=name+str(i)
        permit("Allow"+key,name,"apigateway",sub("arn:aws:execute-api:us-east-2:${AWS::AccountId}:${ApiId}/*/"+verb+path))
        add(key,"ApiGatewayV2::Route",ApiId=ref("ApiId"),RouteKey=sub(verb+" "+path),AuthorizationType="JWT",AuthorizerId=ref("AuthorizerId"),Target=sub("integrations/${"+k+"}"))
        resources[key]["DependsOn"]="Allow"+key
template=dict(AWSTemplateFormatVersion="2010-09-09",Description="Room Sense 26 - one additional physical ESP32 in Ohio",
 Parameters=dict(Number=dict(Type="String",AllowedValues=["0"+str(i) for i in range(2,10)],Default="02"),
 OwnerSub=dict(Type="String",AllowedPattern="[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"),
 ApiId=dict(Type="String"),AuthorizerId=dict(Type="String")),
 Rules={"Ohio":{"Assertions":[{"Assert":{"Fn::Equals":[ref("AWS::Region"),"us-east-2"]},"AssertDescription":"Select Ohio"}]}},
 Resources=resources,Outputs={"DeviceId":{"Value":device},"Topic":{"Value":sub(mqtt)},"PolicyName":{"Value":ref("DevicePolicy")},"HistoryTable":{"Value":ref("History")}})
pathlib.Path("../Lab27-Device.json").write_text(json.dumps(template,separators=(',',':'),ensure_ascii=False))
