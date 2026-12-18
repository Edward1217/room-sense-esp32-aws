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
def grant(action,target):
    return allow(action,target,Condition={"ForAllValues:StringEquals":{"dynamodb:LeadingKeys":["ESP32-Environment-01"]}})
def fn(name,file,env,rights):
    add(name+"Role","IAM::Role",AssumeRolePolicyDocument=dict(Version="2012-10-17",
       Statement=[allowTrust]),Policies=[dict(PolicyName="HistoryAccess",PolicyDocument=dict(
        Version="2012-10-17",Statement=rights+[allow(["logs:CreateLogStream","logs:PutLogEvents"],arn(name+"Logs"))]))])
    add(name+"Logs","Logs::LogGroup",LogGroupName="/aws/lambda/RoomSenseHistory"+name,RetentionInDays=14)
    add(name,"Lambda::Function",FunctionName="RoomSenseHistory"+name,Runtime="python3.13",
        Role=arn(name+"Role"),Timeout=25,MemorySize=512,Handler="index.handler",
        Environment={"Variables":{"TABLE":ref("History"),**env}},
        Code={"ZipFile":pathlib.Path(file+".py").read_text()})
allowTrust=dict(Effect="Allow",Principal={"Service":"lambda.amazonaws.com"},Action="sts:AssumeRole")
add("History","DynamoDB::Table",BillingMode="PAY_PER_REQUEST",
    AttributeDefinitions=[dict(AttributeName=k,AttributeType="S") for k in ["deviceId","eventKey"]],
    KeySchema=[dict(AttributeName="deviceId",KeyType="HASH"),dict(AttributeName="eventKey",KeyType="RANGE")],
    TimeToLiveSpecification=dict(AttributeName="expiresAt",Enabled=True))
resources["History"].update(DeletionPolicy="Retain",UpdateReplacePolicy="Retain")
fn("Writer","writer",{"TOPIC":topic},[grant("dynamodb:PutItem",arn("History"))])
fn("Reader","reader",{"OWNER_SUB":ref("OwnerSub")},[grant("dynamodb:Query",arn("History")),
    grant("dynamodb:Query",sub("arn:aws:dynamodb:us-east-2:${AWS::AccountId}:table/EnvironmentReadings"))])
add("AllowTopic","Lambda::Permission",FunctionName=ref("Writer"),Principal="sns.amazonaws.com",
    Action="lambda:InvokeFunction",SourceArn=topic)
add("Subscription","SNS::Subscription",TopicArn=topic,Protocol="lambda",Endpoint=arn("Writer"))
resources["Subscription"]["DependsOn"]="AllowTopic"
add("AllowApi","Lambda::Permission",FunctionName=ref("Reader"),Principal="apigateway.amazonaws.com",
    Action="lambda:InvokeFunction",SourceArn=sub("arn:aws:execute-api:us-east-2:${AWS::AccountId}:${ApiId}/*/GET/alarm-history"))
add("Integration","ApiGatewayV2::Integration",ApiId=ref("ApiId"),IntegrationType="AWS_PROXY",
    IntegrationUri=arn("Reader"),IntegrationMethod="POST",PayloadFormatVersion="2.0",TimeoutInMillis=29000)
add("Route","ApiGatewayV2::Route",ApiId=ref("ApiId"),RouteKey="GET /alarm-history",AuthorizationType="JWT",
    AuthorizerId=ref("AuthorizerId"),Target=sub("integrations/${Integration}"))
resources["Route"]["DependsOn"]="AllowApi"
template=dict(AWSTemplateFormatVersion="2010-09-09",Description="Lab 24 - Room Sense SNS notification history in Ohio",
 Parameters=dict(OwnerSub=dict(Type="String",AllowedPattern="[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"),
                 ApiId=dict(Type="String"),AuthorizerId=dict(Type="String")),
 Rules={"Ohio":{"Assertions":[{"Assert":{"Fn::Equals":[ref("AWS::Region"),"us-east-2"]},"AssertDescription":"Select Ohio"}]}},
 Resources=resources,Outputs={"TableName":{"Value":ref("History")}})
pathlib.Path("Lab24-History.json").write_text(json.dumps(template,indent=2,ensure_ascii=False))
