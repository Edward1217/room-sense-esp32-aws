#include <Arduino.h>
#include <SPI.h>
#include <U8g2lib.h>
#include <time.h>
#include <math.h>
#include "Display.h"
#include "Config.h"
#include "WifiManager.h"

static U8G2_SH1106_128X64_NONAME_F_4W_SW_SPI oled(
    U8G2_R0, CLK_PIN, MOSI_PIN, CS_PIN, DC_PIN, RES_PIN);
void beginDisplay() { oled.begin(); }

static void home(const Reading& reading) {
  oled.clearBuffer();
  oled.setFont(u8g2_font_6x10_tr);
  struct tm localTime = {};
  if (getLocalTime(&localTime, 10)) {
    char dateText[16], dayText[8], clockText[12];
    strftime(dateText, sizeof(dateText), "%Y-%m-%d", &localTime);
    strftime(dayText, sizeof(dayText), "%a", &localTime);
    strftime(clockText, sizeof(clockText), "%H:%M:%S", &localTime);
    oled.drawStr(0, 9, dateText);
    oled.drawStr(108, 9, dayText);
    oled.setFont(u8g2_font_ncenB14_tr);
    oled.drawStr((128 - oled.getStrWidth(clockText)) / 2, 28, clockText);
  } else {
    oled.drawStr(0, 9, "ESP32 Monitor");
    oled.drawStr(0, 24, isOnline() ? "Syncing time..." : "Waiting for WiFi");
  }
  oled.drawHLine(0, 31, 128);
  oled.setFont(u8g2_font_6x10_tr);
  if (!reading.sampled) {
    oled.drawStr(0, 45, "Reading sensor...");
  } else if (isnan(reading.temperature) || isnan(reading.humidity)) {
    oled.drawStr(0, 45, "DHT11 error");
  } else {
    oled.drawStr(0, 41, "Temp:");
    oled.setCursor(78, 41);
    oled.print(reading.temperature, 1);
    oled.print(" C");
    oled.drawStr(0, 51, "Humidity:");
    oled.setCursor(78, 51);
    oled.print(reading.humidity, 1);
    oled.print(" %");
  }
  // Only display the cached value. Do not sample RSSI here.
  oled.setCursor(0, 61);
  oled.print("WiFi: ");
  oled.print(signalLabel());
  oled.sendBuffer();
}

#include <WiFi.h>
#include <esp_timer.h>

static void line(int y, const char* label) {
  oled.setCursor(0, y);
  oled.print(label);
}

void updateDisplay(const Reading& r, unsigned page) {
  if (page == 0) {
    home(r);
    return;
  }
  oled.clearBuffer();
  oled.setFont(u8g2_font_6x10_tr);
  oled.drawHLine(0, 12, 128);
  if (page == 1) {
    line(9,"NETWORK          2/4");
    if (isOnline()) {
      line(24,"IP   "); oled.print(WiFi.localIP());
      line(36,"GW   "); oled.print(WiFi.gatewayIP());
      line(48,"Mask "); oled.print(WiFi.subnetMask());
    }
    line(60,"WiFi "); oled.print(signalLabel());
  } else if (page == 2) {
    line(9,"SENSOR           3/4");
    if (!r.sampled || isnan(r.temperature) || isnan(r.humidity)) {
      line(36, r.sampled ? "DHT11 error" : "Reading...");
    } else {
      line(24,"Temp     "); oled.print(r.temperature,1); oled.print(" C");
      line(36,"Humidity "); oled.print(r.humidity,1); oled.print(" %");
      line(48,"Dew est. ");
      if (r.humidity > 0 && r.humidity <= 100) {
        float g = logf(r.humidity/100.f) + 17.62f*r.temperature/(243.12f+r.temperature);
        oled.print(243.12f*g/(17.62f-g),1); oled.print(" C");
      } else oled.print("--");
      line(60,"DHT11 online");
    }
  } else {
    line(9,"SYSTEM           4/4");
    line(24,"CPU  "); oled.print(ESP.getCpuFreqMHz()); oled.print(" MHz");
    line(36,"Free "); oled.print(ESP.getFreeHeap()/1024); oled.print(" KiB");
    unsigned long s = esp_timer_get_time()/1000000ULL;
    char buf[24];
    snprintf(buf,sizeof(buf),"Up   %02lu:%02lu:%02lu",s/3600,s/60%60,s%60);
    line(48,buf);
    line(60,isOnline() ? "WiFi connected" : "WiFi offline");
  }
  oled.sendBuffer();
}
