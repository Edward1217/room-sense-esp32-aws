# Room Sense

**ESP32 environmental monitoring and Wi-Fi diagnostics on AWS**

When an ESP32 stops reporting, a missing temperature reading alone cannot tell you whether the sensor, network or cloud path failed. Room Sense puts telemetry gaps, signal strength, reconnect counters and alert history on the same timeline so you can investigate.

[11 hands-on labs in Traditional Chinese](docs/index.md) · [AWS setup and cleanup](docs/deployment.md) · [Dashboard](docs/overview.png) · [Event log](docs/events.png)

![Simulated Wi-Fi signal with a shaded telemetry gap in the Traditional Chinese dashboard](docs/network.png)

*Simulated data. The shaded interval begins after the 180-second reporting allowance.*

## Run the demo

Use Node.js 24 and npm. Start from the repository root with the default configuration. No board, AWS credentials or cloud resources are required.

```sh
cd web
npm ci
npm run dev
```

Open [the local dashboard](http://localhost:5173/). Select 客廳 (SIM-02), then 網路品質 (Network) and 1H. Hover over the last point before the gap. Switch to 事件紀錄 (Events) and query yesterday through today to include events across midnight. Compare the readings with 車庫 (SIM-03). Simulated events are predefined. Editing demo settings does not send email.

## How the live system works

```mermaid
flowchart TD
  Sensor["ESP32 + DHT11"] -->|"MQTT over TLS"| Rule["AWS IoT Core rule"]
  Rule --> Data[("DynamoDB readings")]
  Rule --> Alarm["Threshold Lambda"]
  Timer["EventBridge Scheduler"] --> Check["Offline Lambda"]
  Check -->|"Read latest"| Data
  Check --> Topic["Amazon SNS"]
  Alarm --> Topic
  Topic --> Mail["Email subscriber"]
  Topic --> Writer["History Lambda"]
  Writer --> Events[("DynamoDB events")]
  UI["React on Amplify"] -->|"Sign in"| Auth["Amazon Cognito"]
  UI -->|"JWT"| API["HTTP API Gateway"]
  API --> Readers["Python Lambda APIs"]
  Readers --> Data
  Readers --> Events
  Readers --> Settings[("DynamoDB settings and state")]
  Alarm --> Settings
  Check --> Settings
```

- **Device.** The ESP32 displays local readings on an SH1106 OLED and publishes a timestamped sample about every 60 seconds. It also reports RSSI, a boot identifier and a Wi-Fi reconnect counter.
- **Detection.** New readings drive temperature and humidity alerts. An independent scheduled check compares the latest sample time with the current time. A sample age greater than 180 seconds qualifies as offline. The next scheduled check determines when the alert is raised.
- **Investigation.** Filter notifications by category and date, export CSV and compare them with the signal chart. History starts when the subscription is deployed. A matched recovery duration measures elapsed time between notifications.
- **Access.** The live example is for a single owner. API Gateway validates the JWT and the API functions check the owner's subject. Keep credentials and private keys out of the browser and repository.

## A controlled interruption

One physical ESP32 was deliberately disconnected during a one-hour observation window. The live dashboard recorded the following values, separately from the simulation above.

| Observation | Result | Interpretation |
| --- | ---: | --- |
| Samples received | 43 | Count of readings in the window |
| Estimated coverage | 78.22% | Fraction of the window covered by the union of 180-second intervals after samples |
| Offline notifications | 2 | Recorded by the notification history |
| Observed Wi-Fi reconnects | 2 | Counter increases between samples from the same boot |

The matching counts alone cannot establish why each gap occurred. A power cycle resets device state, and a cloud delivery failure can also interrupt readings. In a separate check, an offline notification reported a sample age of 182 seconds. The recovery notification followed about one minute later. These measurements describe a test window, not a service-level guarantee.

## Code and verification

| Path | Contents |
| --- | --- |
| [firmware](firmware/) | Arduino IDE sketch and optional PlatformIO layout |
| [aws](aws/) | Python handlers, test fixtures and CloudFormation extensions |
| [web](web/) | React dashboard, local simulation and authenticated client |
| [docs](docs/index.md) | Lab steps, expected outcomes and troubleshooting |

From the repository root, use Python 3.11+ in a virtual environment and Node.js 24.

```sh
python -m pip install -r requirements.txt
npm ci --prefix web
python verify.py
```

The verifier runs six Python test scripts and six JavaScript test scripts, regenerates the history and additional-device templates, and builds the web app. [CI](.github/workflows/check.yml) also checks for template drift. These checks use local fixtures and do not flash a board or provision AWS.

## Live deployment boundaries

Follow the [deployment guide](docs/deployment.md) in an isolated AWS environment. The base tables, IoT rule, authentication, API and initial functions require manual setup. The three templates extend that base with offline monitoring, event history and optional devices. AWS usage can incur charges. Start in preview mode and confirm the SNS recipient before enabling live notifications.

The original setup was exercised with one physical ESP32. The demo uses two simulated devices. Additional physical boards, a fresh deployment of this sanitized edition and the PlatformIO hardware build still require independent verification. Never publish a configured firmware binary, device certificate bundle, local environment file or production build.
