'use strict';
// Execute the shipped controller in a small DOM model. This covers persistence
// semantics without a browser socket; it does not measure layout or WebView UI.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const settings = require('../src/pkjs/settings');
const page = require('../src/pkjs/settings-page');

function boot(initial, language = 'en', options = {}) {
  const all = [], byId = {}, events = {}, timers = new Map(); let timer = 0;
  class Element {
    constructor(tag, attrs = {}) { this.tagName = tag.toUpperCase(); this.attrs = attrs; this.children = []; this.value = attrs.value || ''; this.type = attrs.type || ''; this.checked = false; this.disabled = false; this.hidden = 'hidden' in attrs; this.style = {setProperty() {}}; this.textContent = ''; all.push(this); }
    appendChild(child) { child.parentNode = this; this.children.push(child); if (this.tagName === 'SELECT' && this.children.length === 1) this.value = child.value; return child; }
    set textContent(value) { this.textWrites=(this.textWrites||0)+1;this._text = value; if (this.children.some(child=>child.contains(document.activeElement))) document.activeElement=document.body; this.children = []; }
    get textContent() { return this._text; }
    setAttribute(name, value) { this.attrs[name] = value; }
    getAttribute(name) { return this.attrs[name] ?? null; }
    addEventListener() {}
    get lastElementChild() {return this.children.at(-1);}
    focus() {if(!this.disabled) document.activeElement=this;}
    getBoundingClientRect() { return {height:120}; }
    closest(selector) { return selector === '#pins' && this.parentNode ? this.parentNode.attrs.id === 'pins' ? this.parentNode : this.parentNode.closest(selector) : null; }
    contains(element) { return element === this || this.children.some(child => child.contains(element)); }
    querySelector(selector) { return this.children.find(child => selector === 'button' && child.tagName === 'BUTTON') || this.children.map(child => child.querySelector(selector)).find(Boolean) || null; }
  }
  const html = page.config();
  for (const match of html.matchAll(/<([a-z]+)\b([^>]*\bid="[^"]+"[^>]*)>/g)) {
    const attrs = {}; for (const attr of match[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) attrs[attr[1]] = attr[2] ?? '';
    byId[attrs.id] = new Element(match[1], attrs);
  }
  const body = new Element('body'), documentElement = new Element('html');
  const document = {body, documentElement, activeElement:body, title:'Dashboard settings', getElementById:id => {assert.ok(byId[id], id); return byId[id];}, createElement:tag => new Element(tag), createTreeWalker:() => ({nextNode:() => null}), querySelectorAll:selector => selector === '[data-edit]' ? all.filter(el => 'data-edit' in el.attrs) : []};
  const state = {ui:{version:2,textSize:'follow',appearance:initial.dark?'dark':'light',lastExplicit:initial.dark?'dark':'light'},saved:structuredClone(initial), writes:[], reads:[], targetRequests:[], deferTargets:false, reject:false, mismatch:false};
  if(options.ui)state.ui=structuredClone(options.ui);
  const location = {href:'preview://settings'};
  const window = {scrollX:0, scrollY:193, innerHeight:800, addEventListener() {}, scrollTo(x,y) {this.scrollX=x; this.scrollY=y;}};
  const Pebble = {addEventListener:(type, fn) => {events[type] = fn;}, targets:() => state.deferTargets?new Promise(resolve=>state.targetRequests.push(resolve)):Promise.resolve([{id:'plugin'}, {id:'pkjs'}]), sendMessage:async (target, message) => {
    if (message.type === 'load_settings') return {ok:true,settings:state.saved,uiPreferences:{ok:true,settings:state.ui,saved:state.uiStored!==false,delivery:{applied:!!state.applied,pending:!state.applied}}};
    if(message.type==='getUiPreferences'||message.type==='retryUiPreferences'){state.reads.push(message.type);return {ok:true,settings:state.ui,saved:state.uiStored!==false,delivery:{applied:!!state.applied,pending:!state.applied}};}
    if (message.type === 'catalogue') return {ok:true,catalogue:{plugins:[],instances:[],activities:options.activities||[]}};
    if (message.type === 'save_settings') {
      state.writes.push({target, settings:structuredClone(message.settings)});
      if (state.reject) throw Error('uncertain write');
      state.saved = structuredClone(message.settings);state.ui=structuredClone(message.uiPreferences);state.uiStored=true;
      return {ok:true,settings:state.mismatch ? {...state.saved,dark:!state.saved.dark} : state.saved,uiPreferences:{ok:true,settings:state.ui,saved:state.uiStored!==false,delivery:{applied:!!state.applied,pending:!state.applied}}};
    }
    throw Error('Unexpected request '+message.type);
  }};
  const context = {window, document, location, navigator:{language}, Pebble, Promise, setTimeout:fn => {timers.set(++timer,fn); return timer;}, clearTimeout:id => timers.delete(id), console};
  vm.runInNewContext(html.match(/<script>([\s\S]*)<\/script>/)[1], context);
  events.ready({target:'plugin'});
  return {byId, state, window, location, document,timerCount:()=>timers.size,tick(){const entry=timers.entries().next().value;assert.ok(entry);timers.delete(entry[0]);entry[1]();}, async flush() {for(let i=0;i<30;i++) await Promise.resolve();}, change(value) {byId.dark.value=value; byId.dark.onchange();}};
}
for (const locale of ['en', 'cs']) test('appearance selector preserves boolean persistence, confirmed stay-open Save and reopen in '+locale, async () => {
  const initial=settings.defaults(); initial.dark=true;
  initial.pins[0].openApp={watchAppUuid:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', label:'My custom Weather'};
  const ui=boot(initial,locale); await ui.flush();
  assert.equal(ui.byId.dark.value,'dark'); assert.equal(ui.byId.save.disabled,true);
  ui.change('light'); assert.equal(ui.byId.save.disabled,false);
  ui.byId.save.onclick(); await ui.flush();
  assert.equal(ui.state.writes.length,1); assert.equal(ui.state.writes[0].target,'pkjs');
  assert.equal(ui.state.saved.dark,false); assert.equal(typeof ui.state.saved.dark,'boolean');
  assert.deepEqual(ui.state.saved.pins,initial.pins);
  assert.equal(ui.location.href,'preview://settings'); assert.equal(ui.window.scrollY,193); assert.equal(ui.document.activeElement,ui.document.body);
  assert.equal(ui.byId.status.textContent,locale==='cs'?'✓ Uloženo':'✓ Saved'); assert.equal(ui.byId.save.disabled,true);
  await ui.flush(); assert.equal(ui.byId.status.textContent,locale==='cs'?'✓ Uloženo':'✓ Saved');
  const reopened=boot(ui.state.saved,locale); await reopened.flush(); assert.equal(reopened.byId.dark.value,'light'); assert.equal(reopened.byId.save.disabled,true);
  ui.change('dark'); assert.equal(ui.byId.save.disabled,false); assert.equal(ui.byId.status.textContent,locale==='cs'?'Neuložené změny.':'Unsaved changes.');
});
test('mismatched persistence acknowledgement keeps the appearance draft unconfirmed until explicit reload', async () => {
  const ui=boot(settings.defaults()); await ui.flush(); ui.change('dark'); ui.state.mismatch=true;
  ui.byId.save.onclick(); await ui.flush();
  assert.equal(ui.byId.dark.value,'dark'); assert.equal(ui.byId.save.disabled,false);
  assert.match(ui.byId.status.textContent,/not confirmed/); assert.equal(ui.state.writes.length,1);
  ui.byId.discard.onclick(); await ui.flush(); assert.equal(ui.byId.dark.value,'dark'); assert.equal(ui.byId.save.disabled,true);
});

for(const locale of require('../src/common/translations.json').languages) test('localized settings save/reopen with unchanged bindings: '+locale,async()=>{
 const initial=settings.defaults(),ui=boot(initial,locale);await ui.flush();
 assert.equal(ui.document.documentElement.lang,locale);
 ui.change('dark');ui.byId.save.onclick();await ui.flush();
 assert.equal(ui.byId.status.textContent,require('../src/common/translations.json').words[locale]['✓ Saved']);
 assert.deepEqual(ui.state.saved.pins,initial.pins);
 const reopened=boot(ui.state.saved,locale);await reopened.flush();assert.equal(reopened.byId.dark.value,'dark');assert.equal(reopened.byId.save.disabled,true);
});

test('manual text size, Follow fallback, discard and applied receipt preserve pins',async()=>{
 const initial=settings.defaults(),ui=boot(initial);await ui.flush();ui.change('dark');
 ui.byId['text-size'].value='large';ui.byId['text-size'].onchange();
 ui.change('follow');ui.byId.save.onclick();await ui.flush();
 assert.deepEqual(ui.state.ui,{version:2,textSize:'large',appearance:'follow',lastExplicit:'dark'});
 assert.deepEqual(ui.state.saved.pins,initial.pins);assert.match(ui.byId['display-status'].textContent,/Pending on watch/);
 ui.state.applied=true;ui.tick();await ui.flush();assert.equal(ui.byId['display-status'].textContent,'Applied on watch');
 ui.byId['text-size'].value='small';ui.byId['text-size'].onchange();ui.byId.discard.onclick();
 assert.equal(ui.byId['text-size'].value,'large');assert.equal(ui.byId.dark.value,'follow');
});

test('fresh display defaults are never labelled saved before verified phone persistence',async()=>{
 const ui=boot(settings.defaults());ui.state.uiStored=false;await ui.flush();
 assert.equal(ui.byId.save.disabled,false);assert.equal(ui.byId['display-status'].textContent,'Unsaved changes.');
 ui.byId.save.onclick();await ui.flush();assert.match(ui.byId['display-status'].textContent,/Saved on phone/);
 assert.equal(ui.byId.save.disabled,true);
});

test('delayed delivery target discovery cannot dispatch across edit and Save',async()=>{
 const ui=boot(settings.defaults());await ui.flush();ui.state.deferTargets=true;
 ui.byId['display-retry'].onclick();await ui.flush();assert.equal(ui.state.targetRequests.length,1);
 ui.change('dark');ui.byId.save.onclick();await ui.flush();assert.equal(ui.state.targetRequests.length,2);
 ui.state.deferTargets=false;ui.state.targetRequests[1]([{id:'plugin'},{id:'pkjs'}]);await ui.flush();
 assert.equal(ui.byId.status.textContent,'✓ Saved');const reads=ui.state.reads.length;
 ui.state.targetRequests[0]([{id:'plugin'},{id:'pkjs'}]);await ui.flush();
 assert.equal(ui.state.reads.length,reads);assert.equal(ui.byId.status.textContent,'✓ Saved');
 assert.equal(ui.byId.save.disabled,true);assert.equal(ui.byId.dark.disabled,false);
});
test('unchanged delivery polls do not rewrite the live status and loaded Follow stays compatible',async()=>{
 const legacy={version:2,textSize:'follow',appearance:'follow',lastExplicit:'dark'},ui=boot(settings.defaults(),'en',{ui:legacy});await ui.flush();
 assert.equal(ui.byId.dark.value,'follow');assert.equal(ui.byId['appearance-follow'].disabled,true);
 assert.equal(ui.byId['appearance-follow'].textContent,'Follow Pebble — Dark');
 const writes=ui.byId['display-status'].textWrites;ui.tick();await ui.flush();assert.equal(ui.byId['display-status'].textWrites,writes);
 ui.byId['text-size'].value='large';ui.byId['text-size'].onchange();ui.byId.save.onclick();await ui.flush();
 assert.equal(ui.state.ui.appearance,'follow');assert.equal(ui.state.ui.lastExplicit,'dark');
});

test('Accent Color uses existing Appearance Save without changing theme or pin settings',async()=>{
 const initial=settings.defaults();initial.dark=true;
 const ui=boot(initial);await ui.flush();
 const accent=ui.byId['accent-color'];assert.equal(accent.value,'0');
 accent.value='8';accent.onchange();assert.equal(ui.byId['accent-swatch'].style.backgroundColor,'#aa55ff');
 assert.equal(ui.byId.save.disabled,false);ui.byId.save.onclick();await ui.flush();
 assert.deepEqual(ui.state.ui,{version:2,textSize:'follow',appearance:'dark',lastExplicit:'dark',accentColor:8});
 assert.deepEqual(ui.state.saved,initial);
 const reopened=boot(ui.state.saved,'en',{ui:ui.state.ui});await reopened.flush();
 const selected=reopened.byId['accent-color'];assert.equal(selected.value,'8');
 selected.value='0';selected.onchange();reopened.byId.discard.onclick();assert.equal(selected.value,'8');
 selected.value='0';selected.onchange();reopened.byId.save.onclick();await reopened.flush();
 assert.equal(reopened.state.ui.accentColor,0);
});


test('reordering keeps keyboard focus on the moved pin, never rebuilding the activity list',async()=>{
 const ui=boot(settings.defaults());await ui.flush();
 const list=ui.byId.pins,other=ui.byId.activities,writes=other.textWrites;
 const name=list.children[0].children[0].children[0].textContent;
 const move=list.children[0].children[2].children[2];move.focus();move.onclick();
 assert.equal(list.children[1].children[0].children[0].textContent,name);
 const arrows=list.children[1].children[2].children;
 assert.equal(ui.document.activeElement,arrows[2].disabled?arrows[1]:arrows[2]);
 assert.equal(other.textWrites,writes);assert.equal(ui.byId.save.disabled,false);
 const remove=arrows[3];remove.focus();remove.onclick();
 assert.equal(ui.document.activeElement,list.children[Math.min(1,list.children.length-1)].children[2].children[0]);
 assert.equal(other.textWrites,writes);
});

test('moving an activity focuses its remaining arrow at the list boundary',async()=>{
 const ui=boot(settings.defaults(),'en',{activities:[{key:'01234567-89ab-cdef-0123-456789abcdef',name:'Timer'}]});await ui.flush();
 const list=ui.byId.activities,other=ui.byId.pins,writes=other.textWrites;
 const down=list.children[0].children[1].children[1];down.focus();down.onclick();
 assert.equal(ui.document.activeElement,list.children[1].children[1].children[0]);
 assert.equal(other.textWrites,writes);assert.equal(ui.byId.save.disabled,false);
});

test('confirmed appearance does not keep querying the phone bridge',async()=>{
 const ui=boot(settings.defaults());await ui.flush();assert.ok(ui.timerCount());
 ui.state.applied=true;ui.tick();await ui.flush();
 assert.equal(ui.state.reads.length,1);assert.equal(ui.byId['display-status'].textContent,'Applied on watch');
 assert.equal(ui.timerCount(),0);
});
