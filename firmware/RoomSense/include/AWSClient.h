#pragma once
#include "Sensor.h"
void beginCloud();
void offerReading(const Reading& reading, const char* quality, bool online);
