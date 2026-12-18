// Lab 11 | ESP32 Environment Monitor
#include "AWSClient.h"
#include "Button.h"
unsigned page = 0;
#include <Arduino.h>
#include "Config.h"
#include "WifiManager.h"
#include "Sensor.h"
#include "Display.h"

Reading latest = {};
unsigned long lastSensor = 0, lastDisplay = 0;

void setup() {
  Serial.begin(115200);
  beginButton();
  beginSensor();
  beginDisplay();
  connectWiFi();
  beginCloud();
  updateDisplay(latest, page);
}

void loop() {
  const unsigned long now = millis();
  checkWiFi(now);
  bool next = pressedOnce(now);
  if (next) {
    page = (page + 1) % 4;
    Serial.printf("Page %u/4\n", page + 1);
  }

  if (now - lastSensor >= SENSOR_MS) {
    lastSensor = now;
    latest = readSensor();
    offerReading(latest, signalLabel(), isOnline());
  }
  if (next || now - lastDisplay >= DISPLAY_MS) {
    lastDisplay = now;
    updateDisplay(latest, page);
  }
  delay(1);
}
