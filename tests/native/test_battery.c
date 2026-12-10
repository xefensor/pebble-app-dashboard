#include <assert.h>
#include <stdio.h>
#include "dashboard_battery.h"

int main(void) {
  DbWatchBattery sample={0};
  assert(db_watch_battery_update(&sample,80,false,false));
  assert(sample.percent==80&&sample.power==DB_WATCH_UNPLUGGED);
  for(unsigned i=0;i<60;++i)assert(!db_watch_battery_update(&sample,80,false,false));
  assert(db_watch_battery_update(&sample,80,true,false));
  assert(sample.percent==80&&sample.power==DB_WATCH_CHARGING);
  for(unsigned i=0;i<60;++i)assert(!db_watch_battery_update(&sample,80,true,(i%2)!=0));
  assert(db_watch_battery_update(&sample,80,false,true));
  assert(sample.percent==80&&sample.power==DB_WATCH_PLUGGED);
  assert(db_watch_battery_update(&sample,81,false,true));
  assert(sample.percent==81&&sample.power==DB_WATCH_PLUGGED);
  assert(db_watch_battery_update(&sample,255,false,true));
  assert(sample.percent==100&&!db_watch_battery_update(&sample,100,false,true));
  assert(db_watch_battery_update(&sample,100,false,false));
  assert(sample.power==DB_WATCH_UNPLUGGED);
  puts("Watch battery: charge/plug distinction, complete percentage and 120 visually unchanged samples passed");
  return 0;
}
