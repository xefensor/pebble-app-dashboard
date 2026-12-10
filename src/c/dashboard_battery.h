#pragma once

#include <stdbool.h>
#include <stdint.h>

typedef enum {
  DB_WATCH_UNPLUGGED,
  DB_WATCH_CHARGING,
  DB_WATCH_PLUGGED
} DbWatchPower;

typedef struct {
  uint8_t percent;
  DbWatchPower power;
} DbWatchBattery;

/* Capture only displayed state. Charging implies a power source even on
 * emulator/firmware versions which do not set is_plugged consistently. */
static inline bool db_watch_battery_update(DbWatchBattery *current,uint8_t percent,bool charging,bool plugged) {
  const DbWatchBattery next={percent>100?100:percent,
    charging?DB_WATCH_CHARGING:plugged?DB_WATCH_PLUGGED:DB_WATCH_UNPLUGGED};
  const bool changed=current->percent!=next.percent||current->power!=next.power;
  *current=next;
  return changed;
}
