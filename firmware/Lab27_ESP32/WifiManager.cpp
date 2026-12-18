#include <Arduino.h>
#include <WiFi.h>
#include "Config.h"
#include "Secrets.h"
#include "TimeSync.h"
#include "WifiManager.h"

static bool wifiConnected = false, previouslyConnected = false;
static unsigned long reconnects = 0;
static int signalDbm = 0;
int signalRssi() { return signalDbm; }
unsigned long reconnectCount() { return reconnects; }
static const char* wifiQuality = "OFFLINE";
static unsigned long lastRetry = 0, lastSignal = 0;
static void printNetworkInfo();
static void updateWiFiSignal();
static const char* getWiFiQuality(int rssi);

bool isOnline() { return wifiConnected; }
const char* signalLabel() { return wifiQuality; }

void connectWiFi() {
  Serial.println("Connecting to Wi-Fi...");
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(ssid, password);
  lastRetry = millis();
}

void checkWiFi(unsigned long now) {
  if (WiFi.status() == WL_CONNECTED) {
    if (!wifiConnected) {
      wifiConnected = true;
      if (previouslyConnected) ++reconnects;
      previouslyConnected = true;
      printNetworkInfo();
      syncTime();
      lastSignal = now;
      updateWiFiSignal();  // First sample on every connection
    }
    if (now - lastSignal >= SIGNAL_MS) {
      lastSignal = now;
      updateWiFiSignal();
    }
    return;
  }

  if (wifiConnected) {
    wifiConnected = false;
    wifiQuality = "OFFLINE";
    lastRetry = now;
    Serial.println("Wi-Fi disconnected");
  }
  if (now - lastRetry >= RETRY_MS) {
    lastRetry = now;
    Serial.println("Retrying Wi-Fi...");
    WiFi.reconnect();
  }
}

void printNetworkInfo() {
  Serial.print("IP: ");      Serial.println(WiFi.localIP());
  Serial.print("Mask: ");    Serial.println(WiFi.subnetMask());
  Serial.print("Gateway: "); Serial.println(WiFi.gatewayIP());
  Serial.print("DNS: ");     Serial.println(WiFi.dnsIP());
  Serial.print("MAC: ");     Serial.println(WiFi.macAddress());
}

const char* getWiFiQuality(int rssi) {
  if (rssi >= -30) return "Excellent";
  if (rssi >= -50) return "Very Good";
  if (rssi >= -60) return "Good";
  if (rssi >= -67) return "Reliable";
  if (rssi >= -70) return "Fair";
  if (rssi >= -80) return "Weak";
  return "Very Poor";
}

void updateWiFiSignal() {
  signalDbm = WiFi.RSSI();
  wifiQuality = getWiFiQuality(signalDbm);
  Serial.print(millis() / 1000);
  Serial.print("s | WiFi: ");
  Serial.println(wifiQuality);
}
