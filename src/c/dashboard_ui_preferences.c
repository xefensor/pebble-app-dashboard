#include <pebble.h>
#include <string.h>
#include "dashboard_ui_preferences.h"

#define UI_PREFERENCES_KEY 3

static uint32_t prv_u32(const uint8_t *at) {
  return (uint32_t)at[0]|(uint32_t)at[1]<<8|(uint32_t)at[2]<<16|(uint32_t)at[3]<<24;
}
static void prv_put_u32(uint8_t *at,uint32_t value) {
  for(unsigned i=0;i<4;++i)at[i]=(uint8_t)(value>>(8*i));
}
DashboardUiPreferences dashboard_ui_preferences_defaults(bool legacy_dark) {
  const uint8_t appearance=legacy_dark?DASHBOARD_UI_DARK:DASHBOARD_UI_LIGHT;
  return (DashboardUiPreferences){.appearance=appearance,.last_explicit=appearance};
}
bool dashboard_ui_preferences_valid(const DashboardUiPreferences *value) {
  return value&&value->text_size<=3&&value->appearance<=DASHBOARD_UI_DARK&&
      value->accent_color<=DASHBOARD_UI_ACCENT_MAX&&(value->has_accent||!value->accent_color)&&
      value->last_explicit>=DASHBOARD_UI_LIGHT&&value->last_explicit<=DASHBOARD_UI_DARK&&
      (value->appearance==DASHBOARD_UI_FOLLOW||value->appearance==value->last_explicit);
}
size_t dashboard_ui_preferences_encode(const DashboardUiPreferences *value,uint8_t status,
    uint8_t flags,uint8_t bytes[DASHBOARD_UI_PREFERENCES_BYTES]) {
  memset(bytes,0,DASHBOARD_UI_PREFERENCES_BYTES);
  bytes[0]=value->has_accent?2:1;bytes[1]=value->has_accent?4:3;bytes[2]=status;bytes[3]=flags;
  prv_put_u32(bytes+4,value->revision);prv_put_u32(bytes+8,value->text_size);
  prv_put_u32(bytes+12,value->appearance);prv_put_u32(bytes+16,value->last_explicit);
  if(value->has_accent)prv_put_u32(bytes+20,value->accent_color);
  return value->has_accent?DASHBOARD_UI_PREFERENCES_BYTES:DASHBOARD_UI_PREFERENCES_LEGACY_BYTES;
}
bool dashboard_ui_preferences_decode(const uint8_t *bytes,size_t length,
    DashboardUiPreferences *value,uint8_t *status,uint8_t *flags) {
  if(!bytes||!value)return false;
  const bool accent=length==DASHBOARD_UI_PREFERENCES_BYTES;
  if((!accent&&length!=DASHBOARD_UI_PREFERENCES_LEGACY_BYTES)||
      bytes[0]!=(accent?2:1)||bytes[1]!=(accent?4:3)||
      bytes[2]>DASHBOARD_UI_SAVE_FAILED||(bytes[3]&~DASHBOARD_UI_HELLO)||
      prv_u32(bytes+8)>3||prv_u32(bytes+12)>2||prv_u32(bytes+16)>2||
      (accent&&prv_u32(bytes+20)>DASHBOARD_UI_ACCENT_MAX))return false;
  const DashboardUiPreferences decoded={.revision=prv_u32(bytes+4),.text_size=(uint8_t)prv_u32(bytes+8),
      .appearance=(uint8_t)prv_u32(bytes+12),.last_explicit=(uint8_t)prv_u32(bytes+16),
      .accent_color=accent?(uint8_t)prv_u32(bytes+20):0,.has_accent=accent};
  if(!dashboard_ui_preferences_valid(&decoded))return false;
  *value=decoded;
  if(status)*status=bytes[2];
  if(flags)*flags=bytes[3];
  return true;
}
bool dashboard_ui_preferences_dark(const DashboardUiPreferences *value) {
  return (value->appearance==DASHBOARD_UI_FOLLOW?value->last_explicit:value->appearance)==DASHBOARD_UI_DARK;
}
bool dashboard_ui_preferences_load(DashboardUiPreferences *value) {
  *value=dashboard_ui_preferences_defaults(persist_read_bool(2));
  if(!persist_exists(2))value->appearance=DASHBOARD_UI_FOLLOW;
  if(!persist_exists(UI_PREFERENCES_KEY))return true;
  uint8_t bytes[DASHBOARD_UI_PREFERENCES_BYTES],status,flags;
  DashboardUiPreferences stored;
  const int length=persist_get_size(UI_PREFERENCES_KEY);
  if((length!=DASHBOARD_UI_PREFERENCES_LEGACY_BYTES&&length!=DASHBOARD_UI_PREFERENCES_BYTES)||
      persist_read_data(UI_PREFERENCES_KEY,bytes,length)!=length||
      !dashboard_ui_preferences_decode(bytes,length,&stored,&status,&flags)||
      status||flags||!stored.revision)return false;
  *value=stored;return true;
}
bool dashboard_ui_preferences_save(const DashboardUiPreferences *value) {
  if(!dashboard_ui_preferences_valid(value)||!value->revision)return false;
  uint8_t bytes[DASHBOARD_UI_PREFERENCES_BYTES],readback[DASHBOARD_UI_PREFERENCES_BYTES];
  const int length=(int)dashboard_ui_preferences_encode(value,DASHBOARD_UI_APPLIED,0,bytes);
  const bool same=persist_get_size(UI_PREFERENCES_KEY)==length&&
      persist_read_data(UI_PREFERENCES_KEY,readback,length)==length&&
      !memcmp(readback,bytes,length);
  if(!same&&persist_write_data(UI_PREFERENCES_KEY,bytes,length)!=length)return false;
  if(persist_get_size(UI_PREFERENCES_KEY)!=length||
      persist_read_data(UI_PREFERENCES_KEY,readback,length)!=length||
      memcmp(readback,bytes,length))return false;
  /* The verified blob is authoritative. Keep the older colour-only build's
   * fallback current without persisting any source or command data. */
  (void)persist_write_bool(2,dashboard_ui_preferences_dark(value));
  return true;
}
