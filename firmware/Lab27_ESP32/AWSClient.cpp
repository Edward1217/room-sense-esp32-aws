#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <freertos/task.h>
#include <time.h>
#include <math.h>
#include <string.h>
#include "AWSClient.h"
#include "WifiManager.h"
#include <esp_system.h>
#include "Config.h"
#include "Certificates.h"

namespace {
unsigned long bootId = 0;
struct Sample {
  int rssi;
  unsigned long reconnects;
  float temp, rh;
  char quality[24];
  time_t utc;
  unsigned long sampledAt;
};
QueueHandle_t inbox = nullptr;
constexpr time_t VALID_TIME = 1704067200; // Jan 2024, reject unset clocks

bool formatMessage(const Sample& s, char* out, size_t cap) {
  if (!isfinite(s.temp) || !isfinite(s.rh) || s.rh < 0 || s.rh > 100 ||
      s.utc < VALID_TIME || millis() - s.sampledAt > 2 * SENSOR_MS) return false;
  struct tm utc = {};
  char stamp[24];
  if (!gmtime_r(&s.utc, &utc) ||
      !strftime(stamp, sizeof stamp, "%Y-%m-%dT%H:%M:%SZ", &utc)) return false;
  int n = snprintf(out, cap,
    R"json({"deviceId":"%s","timestamp":"%s","temperature":%.1f,"humidity":%.1f,"wifiQuality":"%s","rssi":%d,"wifiReconnects":%lu,"bootId":"%08lx"})json",
    MQTT_ID, stamp, s.temp, s.rh, s.quality, s.rssi, s.reconnects, bootId);
  return n > 0 && (size_t)n < cap;
}

// Only this task owns the MQTT socket. TLS handshakes can take several seconds.
void cloudTask(void*) {
  WiFiClientSecure tls;
  tls.setCACert(ROOT_PEM);
  tls.setCertificate(DEVICE_PEM);
  tls.setPrivateKey(KEY_PEM);
  PubSubClient mqtt(tls);
  mqtt.setServer(AWS_HOST, 8883);
  mqtt.setSocketTimeout(6);
  mqtt.setKeepAlive(30);
  if (!mqtt.setBufferSize(512)) {
    Serial.println("[AWS] Buffer allocation failed");
    vTaskDelete(nullptr);
    return;
  }
  bool sent = false, waiting = false;
  unsigned long lastSend = 0, lastAttempt = 0;
  for (;;) {
    vTaskDelay(pdMS_TO_TICKS(100));
    if (WiFi.status() != WL_CONNECTED || time(nullptr) < VALID_TIME) {
      if (mqtt.connected()) tls.stop();
      continue;
    }
    if (!mqtt.connected()) {
      if (waiting && millis()-lastAttempt < 20000UL) continue;
      lastAttempt = millis();
      waiting = true;
      Serial.println("[AWS] Connecting...");
      if (!mqtt.connect(MQTT_ID)) {
        Serial.printf("[AWS] Connect failed, state=%d\n", mqtt.state());
        tls.stop();
        continue;
      }
      Serial.println("[AWS] MQTT connected");
    }
    if (!mqtt.loop()) continue;
    if (sent && millis()-lastSend < PUBLISH_MS) continue;
    Sample s;
    char payload[320];
    if (xQueueReceive(inbox, &s, 0) != pdTRUE ||
        !formatMessage(s, payload, sizeof payload)) continue;
    if (mqtt.publish(MQTT_TOPIC, payload)) {
      sent = true;
      lastSend = millis();
      Serial.printf("[AWS] Sent QoS 0: %s\n", payload);
    } else {
      Serial.println("[AWS] Publish failed");
      tls.stop();
    }
  }
}
}

void beginCloud() {
  if (!strcmp(AWS_HOST,"YOUR_ENDPOINT") || !strstr(ROOT_PEM,"BEGIN CERTIFICATE") ||
      !strstr(DEVICE_PEM,"BEGIN CERTIFICATE") || !strstr(KEY_PEM,"PRIVATE KEY-----")) {
    Serial.println("[AWS] Check Certificates.h. Local display only.");
    return;
  }
  bootId = esp_random();
  inbox = xQueueCreate(1, sizeof(Sample));
  if (!inbox || xTaskCreate(cloudTask,"aws",12288,nullptr,1,nullptr) != pdPASS) {
    if (inbox) vQueueDelete(inbox);
    inbox = nullptr;
    Serial.println("[AWS] Unable to start task");
  } else Serial.println("[AWS] Waiting for WiFi and time");
}

void offerReading(const Reading& r, const char* quality, bool online) {
  if (!inbox) return;
  Sample s = {};
  s.rssi = signalRssi();
  s.reconnects = reconnectCount();
  s.temp = r.temperature;
  s.rh = r.humidity;
  snprintf(s.quality, sizeof s.quality, "%s", quality);
  s.utc = online && r.sampled ? time(nullptr) : 0;
  s.sampledAt = millis();
  xQueueOverwrite(inbox, &s);
}
