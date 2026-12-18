#include <Arduino.h>
#include <time.h>
#include "Config.h"
#include "TimeSync.h"

void syncTime() {
  // Los Angeles, with automatic daylight saving time.
  configTzTime(LOCAL_ZONE, "pool.ntp.org", "time.cloudflare.com");
}
