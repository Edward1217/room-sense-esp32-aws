#pragma once
struct Reading {
  float temperature;
  float humidity;
  bool sampled;
};
void beginSensor();
Reading readSensor();
