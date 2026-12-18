# Deploy Room Sense to an isolated AWS test environment

The [local demo](../README.md) needs no AWS resources. This guide covers the single-owner live setup in Ohio (us-east-2). Set a budget alert, check for naming conflicts and choose data retention periods before creating resources. Scheduling, notifications, logs and storage may incur charges. Create the base services manually before deploying the extension stacks.

**Language compatibility.** The English edition uses English SNS messages and event categories. Deploy the matching publishers, history writers and dashboard together in a separate environment. Existing localized records are not migrated automatically. Keep the original deployment intact when evaluating this version.

## 1. Register a device and store readings

Use on-demand DynamoDB tables with string keys.

| Table | Partition key | Sort key | Writer |
|---|---|---|---|
| EnvironmentReadings | deviceId | timestamp | IoT rule |
| AlarmSettings | deviceId | None | Settings and alert functions |
| Event history (created by the history stack) | deviceId | eventKey | History writer |

Insert the [initial settings](../aws/default-settings.json) into AlarmSettings using standard JSON. Preserve numbers and booleans. Alerts start disabled. The application maintains STATE# and OFFLINE# records. Create a standard SNS topic named EnvironmentAlarmTopic and confirm a subscription for your test mailbox.

Register ESP32-Environment-01 with its own certificate. Restrict the IoT policy to its client ID and publish topic. Enter the data endpoint hostname without a protocol or port. Follow [Lab 02](labs/02.md) and [Lab 03](labs/03.md) for firmware and library setup. Run only one instance with this identity.

Create an IoT rule with SQL version 2016-03-23.

```sql
SELECT * FROM 'home/bedroom/esp32-01/telemetry'
```

Use a DynamoDBv2 action with PutItem on EnvironmentReadings. Verify a stored reading before attaching the alert function. Restrict publishing to the intended device.

## 2. Configure Cognito and an HTTP API

Use an invitation-only Cognito user pool, sign-in domain and public app client. Enable authorization code flow with PKCE and the openid and email scopes. Start with http://localhost:5173/ for both callback and sign-out. Add the production HTTPS root URL later. Record the invited owner's sub. Keep client secrets, private keys and AWS credentials out of Vite.

Create an API Gateway HTTP API with auto-deployment on the $default stage. Set the JWT authorizer to use the Authorization header, pool issuer and app client ID as audience. Protect every application route below and use Lambda proxy payload format 2.0. Configure CORS with the site origin and http://localhost:5173 without a trailing slash. Allow GET, PUT, OPTIONS and the authorization and content-type headers. Allow unauthenticated preflight requests.

## 3. Deploy the three base functions

For each Python 3.13 Lambda, put lambda_function.py at the root of a separate ZIP and use lambda_function.lambda_handler. Grant each execution role access to its own logs and only the resources listed below. Restrict invocations from API Gateway and IoT by source ARN.

| Source | Trigger | Environment | Permissions |
|---|---|---|---|
| aws/readings | GET /latest, /history, /statistics | OWNER_SUB | Query on EnvironmentReadings |
| aws/settings | GET and PUT /alarm-settings | OWNER_SUB | GetItem and UpdateItem on AlarmSettings |
| aws/alarms | Second action on device 01's IoT rule | TOPIC set to the SNS ARN, ALARM_MODE set to preview | GetItem and UpdateItem on AlarmSettings, Publish on the SNS topic |

Verify GET /latest rejects requests without a JWT. Sign in as the owner and confirm GET /history?hours=1 returns an items array. Invoke the alert handler with the following event to simulate six time points.

```json
{"deviceId":"ESP32-Environment-01","simulate":true}
```

Simulation does not verify email delivery. Only set ALARM_MODE to live and enable alerts when test recipients are ready.

## 4. Deploy extensions in order

1. **Offline detection.** Create a preview stack from aws/offline/Lab23-Offline.yaml. Confirm a valid sample exists. Invoke EnvironmentOfflineChecker with an empty JSON object and check ageSeconds. Set Mode to live for one-minute scheduled checks. Missing initial data raises an error.
2. **History.** Use aws/history/Lab24-History.json with your ApiId, AuthorizerId and OwnerSub. The stack creates GET /alarm-history, the event table, a subscription and two functions. Verify JWT protection. Only new messages are archived.
3. **Optional boards 02–09.** Create one stack per board using aws/Lab27-Device.json. Supply the same parameters and the device Number. Use a separate certificate and the output PolicyName. Match MQTT_ID and MQTT_TOPIC to the outputs, for example ESP32-Environment-02 and home/room/esp32-02/telemetry. Add the device through Devices after its first reading. Additional boards still need hardware verification. Skip this step for device 01 and simulations.

## 5. Connect the website

Copy web/.env.example to web/.env.local. Set VITE_MODE to aws, VITE_API_URL to the HTTPS invoke URL, VITE_AUTHORITY to the pool issuer and VITE_CLIENT_ID to the public app client ID. These values are embedded in the build. Restart the development server after changes.

```sh
cd web
npm ci
npm run dev
```

Stop the development server and run `npm run build`. Zip the contents of dist with index.html and assets at the archive root. In Amplify select **My file contains built assets**. Verify callback, sign-out and CORS settings. For a public demonstration, build separately in demo mode without live configuration.

## 6. Verify and clean up

- Test signed-out, non-owner and owner sessions. Switch from a simulated device back to device 01. Verify UTC and local times, current readings, settings conflicts, offline alerts and recovery.
- With recipients informed, temporarily set the low threshold above room temperature but below the high threshold. Verify the alert on the next sample, restore the threshold and check recovery after another reading.
- Disable notifications, rules and schedules before exporting data. Detach policies from extra device certificates before removing their stacks. Remove history and offline stacks in that order and check for retained tables. Review the API, functions, subscriptions, logs, certificates, tables, IAM roles, Amplify and Cognito resources you created. Preserve shared resources.
