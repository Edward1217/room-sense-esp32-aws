#include <Arduino.h>
#include "Config.h"
#include "Button.h"
static int stable, raw;
static unsigned long changed;

void beginButton() {
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  stable = raw = digitalRead(BUTTON_PIN);
  changed = millis();
}

bool pressedOnce(unsigned long now) {
  int sample = digitalRead(BUTTON_PIN);
  if (sample != raw) {
    raw = sample;
    changed = now;
  }
  if (raw == stable || now - changed < 35) return false;
  stable = raw;
  return stable == LOW;
}
