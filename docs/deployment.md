# 部署手冊 ｜從本機展示到獨立 AWS 測試環境

**只看展示版不需建立以下資源。** 此專案採單一擁有者設計。基礎設施需手動建立，三個 CloudFormation 範本提供增量功能。使用獨立的 Ohio（us-east-2）測試帳號或隔離環境，先確認同名資源沒有衝突。排程、資料、日誌與通知會產生用量。先設預算提醒並決定保留期間。

## 1　建立資料與裝置

| DynamoDB 表 | Partition key | Sort key | 寫入者 |
|---|---|---|---|
| EnvironmentReadings | deviceId (String) | timestamp (String) | IoT Rule |
| AlarmSettings | deviceId (String) | 無 | 設定與警報 Lambda |
| 事件表 | deviceId (String) | eventKey (String) | 歷史 Stack 自動建立與寫入 |

使用隨需容量。以一般 JSON 模式新增 [起始設定](../aws/default-settings.json)，保留布林和數值型別。初次總開關為關閉。STATE# 與 OFFLINE# 項目由程式維護。建立標準 SNS 主題 EnvironmentAlarmTopic，加入自己的測試信箱並確認訂閱。

建立 01 裝置，將專屬憑證與限定 Client ID 和發布主題的 IoT 政策關聯。使用資料端點的主機名稱。韌體和 Arduino 依賴見 [02](labs/02.md)、[03](labs/03.md)。使用同一套憑證時只運行一份實機程式。

建立規則，版本 2016-03-23，SQL 如下。將 DynamoDBv2 動作指向 EnvironmentReadings，角色允許對該表 PutItem。只允許預期裝置發布至此主題。確認資料出現後才接警報動作。

```sql
SELECT * FROM 'home/bedroom/esp32-01/telemetry'
```

## 2　建立 Cognito 與 HTTP API

使用受邀帳號的 Cognito User Pool、公開用戶端、登入網域、授權碼流程與 PKCE。使用 openid 和 email。回呼和登出先設 http://localhost:5173/，之後加入正式 HTTPS 網站根網址。記下自己的使用者 sub。請勿將 client secret、私鑰或 AWS 存取金鑰放入 Vite。

使用 API Gateway HTTP API，$default Stage 自動部署。JWT authorizer 使用 Authorization 標頭、該 User Pool issuer 及 App Client ID。下列每條路由都要附加授權，並使用 Lambda proxy 2.0。允許站點來源與 http://localhost:5173（不含結尾斜線），GET、PUT、OPTIONS 及 authorization、content-type。預檢請求不能要求使用者先提供 JWT。

## 3　部署三個基本 Lambda

各自以 Python 3.13 執行，將對應資料夾內的 lambda_function.py 放在各自 ZIP 根目錄。Handler 均為 lambda_function.lambda_handler。各角色允許寫自己的日誌，應用權限限制在下表資源。對 API Gateway 和 IoT 的呼叫權限限制來源 ARN。

| 資料夾 | 輸入 | 環境變數 | 應用權限 |
|---|---|---|---|
| aws/readings | GET /latest、/history、/statistics | OWNER_SUB | EnvironmentReadings Query |
| aws/settings | GET、PUT /alarm-settings | OWNER_SUB | AlarmSettings GetItem、UpdateItem |
| aws/alarms | 01 IoT Rule 第二個動作 | TOPIC 為 SNS ARN、ALARM_MODE 先 preview | AlarmSettings GetItem、UpdateItem 及該 SNS 主題 Publish |

檢查 GET /latest 缺 JWT 時被拒絕。設定正確的使用者登入後，GET /history?hours=1 應傳回 items 陣列。警報先用下方事件驗證六個時間點。結果為模擬，無法證明郵件已送達。要寄信時才將 ALARM_MODE 改為 live，並開啟帳戶內的警報總開關。

```json
{"deviceId":"ESP32-Environment-01","simulate":true}
```

## 4　疊加 CloudFormation

1. 使用 aws/offline/Lab23-Offline.yaml 建立預覽 Stack。先確認有效讀數，以空 JSON 呼叫 EnvironmentOfflineChecker，確認 ageSeconds。更新 Mode 為 live 後，排程每分鐘檢查一次。無初始量測會報錯。
2. 使用 aws/history/Lab24-History.json 建立歷史 Stack。填入自己的 ApiId、AuthorizerId、OwnerSub。它會建立 GET /alarm-history、事件表、訂閱和兩個函式。確認新路由有 JWT，舊通知不回填。
3. 選修的 aws/Lab27-Device.json 只用於新增實機 02–09。每台各建一個 Stack，沿用上述三個參數，加上自己的 Number。依 Outputs 使用獨立的憑證及 PolicyName，將 MQTT_ID、MQTT_TOPIC 改為輸出值，例如 ESP32-Environment-02 和 home/room/esp32-02/telemetry。板子首次上傳後才可從設備管理加入。多台實機尚待驗收。不要在 01 或模擬路線執行本步。

## 5　連接網站

複製 web/.env.example 為 web/.env.local。VITE_MODE 設 aws，VITE_API_URL 填自己的 HTTPS Invoke URL，VITE_AUTHORITY 填 User Pool issuer，VITE_CLIENT_ID 填公開用戶端 ID。這些值會寫進前端建置結果。重啟開發伺服器。若只展示，保持 demo 並重新建置。

```sh
cd web
npm ci
npm run dev
npm run build
```

開發測試結束後先停止 dev，再 build。將 dist 內的 index.html 與 assets 放在 ZIP 根目錄。Amplify 選 My file contains built assets。正式網站登入前核對 callback、sign-out 和 CORS。公開教學只分享 demo 建置。

## 6　驗收與清理

- 測試未登入、非擁有者及正常帳號。以同一模擬 ID 測試後切回 01。核對 UTC 與本地時間、讀取最新資料、設定版本衝突、離線及恢復事件。
- 先確認訂閱者知情。將低溫門檻暫時升到高於室溫且低於高溫門檻，下一筆資料應觸發低溫。記得還原。等待新讀數核對恢復通知。
- 結束實驗時先關通知、停用規則與排程、匯出所需資料。先解除附加裝置憑證上的政策再刪附加 Stack。依序移除歷史和離線 Stack，確認 Retain 保留的事件表。再檢查自己建立的 API、Lambda、SNS 訂閱、日誌、裝置憑證、表格、IAM 角色、Amplify 和 Cognito。不要刪除共用資源。
