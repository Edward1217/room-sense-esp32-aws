#include <Arduino.h>
#include <DHT.h>
#include <math.h>
#include "Sensor.h"
#include "Config.h"

static DHT dht(DHT_PIN, DHT11);
void beginSensor() { dht.begin(); }

Reading readSensor() {
  float temperature = dht.readTemperature();
  float humidity = dht.readHumidity();
  if (isnan(temperature) || isnan(humidity)) {
    Serial.println("DHT11 read failed");
  } else {
    Serial.printf("Temp: %.1f C | Humidity: %.1f %%\n", temperature, humidity);
  }
  return {temperature, humidity, true};
}
