#pragma once
constexpr int DHT_PIN = 14;
constexpr int CLK_PIN = 18, MOSI_PIN = 23, CS_PIN = 27, DC_PIN = 16, RES_PIN = 17;
constexpr char LOCAL_ZONE[] = "PST8PDT,M3.2.0,M11.1.0";
constexpr unsigned long SENSOR_MS = 3000;
constexpr unsigned long DISPLAY_MS = 1000;
constexpr unsigned long SIGNAL_MS = 60000;
constexpr unsigned long RETRY_MS = 15000;
constexpr int BUTTON_PIN = 25;
constexpr char MQTT_ID[] = "ESP32-Environment-01";
constexpr char MQTT_TOPIC[] = "home/bedroom/esp32-01/telemetry";
constexpr unsigned long PUBLISH_MS = 60000;
