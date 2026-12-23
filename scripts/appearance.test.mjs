import test from 'node:test';
import assert from 'node:assert/strict';
import { nightDarkness, nightPalette, nightAppearance } from '../mockups/klar-varianten/assets/data/appearance-preferences.js';
import { calendarPalette } from '../mockups/klar-varianten/assets/data/calendar-colors.js';
import { readFile, readdir } from 'node:fs/promises';
import vm from 'node:vm';
import { NIGHT_PALETTE_KEY } from '../mockups/klar-varianten/assets/data/appearance-preferences.js';

const UI_KEY = 'family-dashboard:klar-appearance:v1';
const assets = new URL('../mockups/klar-varianten/assets/', import.meta.url);
const boot = (await readFile(new URL('appearance-boot.js', assets), 'utf8')).trim();

function appearanceHarness({ theme = 'night', palette = nightPalette(85), blocked = false, embedded = false } = {}) {
  const values = new Map([[UI_KEY, JSON.stringify({ theme })], [NIGHT_PALETTE_KEY, JSON.stringify(palette)]]);
  const properties = new Map(), classes = new Set(), frames = new Map(), documentEvents = new Map(), windowEvents = new Map();
  let frameId = 0, settings = { nightDarkness: 85, idle: 0, dim: 35 }, writes = 0;
  const root = { dataset: {}, hasAttribute:()=>false, style: { setProperty: (name, value) => properties.set(name, value), removeProperty: name => properties.delete(name) }, classList: { toggle(name, on) { if (on) classes.add(name); else classes.delete(name); } } };
  const meta = {}, scheme = {content:'dark'}, frame = embedded ? {style:{}} : null, head = { append(value) { Object.assign(meta, value); } };
  const listen = listeners => (name, fn) => { if (!listeners.has(name)) listeners.set(name, []); listeners.get(name).push(fn); };
  const document = { hidden: false, documentElement: root, head, createElement: () => ({}),
    querySelector: selector => selector === 'meta[name="theme-color"]' ? meta : selector === 'meta[name="color-scheme"]' ? scheme : null,
    querySelectorAll: () => [], getElementById: () => ({}), addEventListener: listen(documentEvents) };
  const localStorage = { getItem(key) { if (blocked) throw Error('Storage unavailable'); return values.get(key) ?? null; },
    setItem(key, value) { if (blocked) throw Error('Storage unavailable'); writes++; values.set(key, value); } };
  const context = vm.createContext({
    document, localStorage, window: { frameElement:frame, addEventListener: listen(windowEvents) },
    UI_KEY, NIGHT_PALETTE_KEY, nightPalette, nightDarkness, nightAppearance, JSON, Object, Number, String, URL,
    applyCalendarColors() {}, applyHouseholdColors() {}, applySubjectColors() {}, icon: () => '',
    MutationObserver: class { observe() {} }, setTimeout: () => 1, clearTimeout() {},
    requestAnimationFrame(fn) { const id = ++frameId; frames.set(id, fn); return id; },
    cancelAnimationFrame(id) { frames.delete(id); },
    location: { href: 'https://dashboard.invalid/local/familie/klar-varianten/' }, history: { replaceState() {} }, performance: { now: () => 1000 },
    getSettings: () => settings
  });
  return { context, root, properties, meta, scheme, frame, values, classes, document,
    get writes() { return writes; }, setSettings(value) { settings = value; },
    boot: () => vm.runInContext(boot, context),
    async init() {
      const source = (await readFile(new URL('appearance.js', assets), 'utf8')).replace(/^import .*;\r?\n/gm, '').replace('export function', 'function');
      vm.runInContext(source + '\ninitAppearance(getSettings);', context);
    },
    emitDocument(name, event = {}) { documentEvents.get(name)?.forEach(fn => fn(event)); },
    emitWindow(name, event = {}) { windowEvents.get(name)?.forEach(fn => fn(event)); },
    paint() { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(fn => fn()); }
  };
}

test('every app and redirect page restores appearance inline before styles, content or module requests', async () => {
  const directory = new URL('../mockups/klar-varianten/', import.meta.url);
  const entries = [new URL('../mockups/index.html', import.meta.url), ...(await readdir(directory)).filter(name => name.endsWith('.html')).map(name => new URL(name, directory))];
  for (const entry of ['dashboard.html','iphone.html','kamera.html']) assert.ok(entries.some(file=>file.pathname.endsWith('/'+entry)),entry);
  for (const file of entries) {
    const html = await readFile(file, 'utf8'), match = html.match(/<script data-appearance-boot>([\s\S]*?)<\/script>/);
    assert.ok(match, file.pathname); assert.equal(match[1].trim(), boot, 'Entry page must use the canonical appearance bootstrap');
    assert.ok(html.indexOf('<head>') < match.index && match.index < html.indexOf('</head>'));
    assert.ok(html.indexOf('<meta charset="utf-8">') < match.index, 'Charset must remain in the first 1024 bytes');
    assert.ok(html.indexOf('<meta charset="utf-8">') < 1024);
    assert.match(html.slice(0,match.index),/<html[^>]+style="[^"]*background-color:#10151e;[^\"]*color-scheme:dark"/,'The parser must declare a dark native canvas before executing scripts');
    assert.ok(html.indexOf('<meta name="color-scheme" content="dark">') < match.index);
    assert.equal((html.match(/<meta name="color-scheme"/g)||[]).length,1,'A later light scheme must not override the initial canvas');
    assert.ok(match.index < html.search(/<body\b/));
    if (html.includes('rel="stylesheet"')) assert.ok(match.index < html.indexOf('rel="stylesheet"'));
    assert.doesNotMatch(match[0], /\bsrc=|\basync\b|\bdefer\b|type="module"|\bfetch\(/);
  }
});

test('night colors are restored before app code runs, including custom darkness and redirect backgrounds', () => {
  const h = appearanceHarness(); h.boot();
  assert.equal(h.root.dataset.appearance, 'night'); assert.equal(h.root.dataset.selectedTheme, 'night');
  assert.equal(h.properties.get('--night-canvas'), nightPalette(85).canvas);
  assert.equal(h.properties.get('--night-panel'), nightPalette(85).panel);
  assert.equal(h.root.style.backgroundColor, nightPalette(85).canvas);
  assert.equal(h.root.style.colorScheme, 'dark'); assert.equal(h.meta.content, nightPalette(85).canvas);
  assert.equal(h.writes, 0, 'Early rendering must never modify saved settings or the selected theme');
  const day = appearanceHarness({ theme: 'day' }); day.boot();
  assert.equal(day.root.dataset.appearance, 'day'); assert.equal(day.meta.content, '#f2f4f8');
});

test('native viewport and persistent Ingress frame use the selected canvas before and after initialization', async () => {
  const h=appearanceHarness({embedded:true});h.boot();
  assert.equal(h.frame.style.backgroundColor,nightPalette(85).canvas);
  assert.equal(h.frame.style.colorScheme,'dark');assert.equal(h.scheme.content,'dark');
  await h.init();
  assert.equal(h.root.style.backgroundColor,nightPalette(85).canvas,'Initialization must not remove the native canvas color');
  h.setSettings({nightDarkness:85,nightSurface:'gray',nightGray:0,idle:0,dim:35});h.emitWindow('family-settings');
  const gray=nightPalette(85,{nightSurface:'gray',nightGray:0});
  assert.equal(h.frame.style.backgroundColor,gray.canvas);assert.equal(h.root.style.backgroundColor,gray.canvas);
  h.values.set(UI_KEY,JSON.stringify({theme:'day'}));h.emitWindow('focus');
  assert.equal(h.frame.style.backgroundColor,'#f2f4f8');assert.equal(h.root.style.backgroundColor,'#f2f4f8');
  assert.equal(h.scheme.content,'light');assert.equal(h.frame.style.colorScheme,'light');
});

test('suspending freezes transitions before history and sleep snapshots; resume restores colors even without visibility events', async () => {
  const h=appearanceHarness({embedded:true});h.boot();await h.init();h.paint();h.paint();
  assert.equal('appearanceBoot' in h.root.dataset,false);
  for(const event of ['pagehide','blur']){
    h.emitWindow(event);assert.equal('appearanceBoot' in h.root.dataset,true);
    h.paint();h.paint();assert.equal('appearanceBoot' in h.root.dataset,true,'Suspension must not unfreeze itself');
    h.root.dataset.appearance='day';h.emitWindow('focus');assert.equal(h.root.dataset.appearance,'night');
    assert.equal(h.frame.style.colorScheme,'dark');h.paint();h.paint();
  }
  h.document.hidden=true;h.emitDocument('visibilitychange');assert.equal('appearanceBoot' in h.root.dataset,true);
  h.document.hidden=false;h.emitDocument('visibilitychange');h.paint();h.paint();
  h.emitDocument('freeze');assert.equal('appearanceBoot' in h.root.dataset,true);
  h.root.dataset.appearance='day';h.emitDocument('resume');assert.equal(h.root.dataset.appearance,'night');
  assert.equal(h.root.style.backgroundColor,nightPalette(85).canvas);
});

test('retired page documents tolerate late focus, visibility and paint callbacks after navigation', async () => {
  const h=appearanceHarness();h.boot();await h.init();
  const writes=h.writes;
  h.document.documentElement=null;
  assert.doesNotThrow(()=>{h.emitWindow('blur');h.emitWindow('focus');h.emitDocument('visibilitychange');h.emitDocument('resume');h.paint();h.paint();});
  assert.equal(h.writes,writes,'A retired document cannot overwrite the appearance cache');
});

test('upgrades without a paint cache and invalid or unavailable storage never break startup or inject styles', () => {
  const missing = appearanceHarness(); missing.values.delete(NIGHT_PALETTE_KEY); missing.boot();
  assert.equal(missing.root.dataset.appearance, 'night'); assert.equal(missing.meta.content, '#10151e');
  const invalid = appearanceHarness({ palette: { canvas: 'url(https://invalid.example)', panel: '#19212e', '__invalid': '#ffffff' } }); invalid.boot();
  assert.equal(invalid.meta.content, '#10151e'); assert.equal(invalid.properties.has('--night-canvas'), false);
  assert.equal(invalid.properties.has('--night-__invalid'), false);
  const corrupted = appearanceHarness(); corrupted.values.set(NIGHT_PALETTE_KEY, '{'); corrupted.boot();
  assert.equal(corrupted.root.dataset.appearance, 'night');
  const blocked = appearanceHarness({ blocked: true }); blocked.boot(); assert.equal(blocked.root.dataset.appearance, 'day');
});

test('app settings update the paint cache while unsaved previews never leak into the next page', async () => {
  const h = appearanceHarness(); h.boot(); await h.init();
  const saved = h.values.get(NIGHT_PALETTE_KEY), original = h.writes;
  h.emitWindow('family-data'); assert.equal(h.writes, original, 'Unchanged palettes do not cause repeated storage writes');
  h.emitDocument('input', { target: { matches: () => true, name: 'nightDarkness', value: '10' } });
  assert.equal(h.properties.get('--night-panel'), nightPalette(10).panel);
  assert.equal(h.values.get(NIGHT_PALETTE_KEY), saved);
  h.setSettings({ nightDarkness: 70, idle: 0, dim: 35 }); h.emitWindow('family-settings');
  assert.deepEqual(JSON.parse(h.values.get(NIGHT_PALETTE_KEY)), nightPalette(70));
  assert.equal(h.meta.content, nightPalette(70).canvas);
  assert.equal('appearanceBoot' in h.root.dataset, true); h.paint(); assert.equal('appearanceBoot' in h.root.dataset, true);
  h.paint(); assert.equal('appearanceBoot' in h.root.dataset, false);
});

test('wake and restored browser-history pages keep the selected night mode without a light transition', async () => {
  const h = appearanceHarness(); h.boot(); await h.init(); h.paint(); h.paint();
  h.root.dataset.appearance = 'day'; h.emitDocument('visibilitychange');
  assert.equal(h.root.dataset.appearance, 'night'); assert.equal('appearanceBoot' in h.root.dataset, true);
  h.paint(); h.paint(); h.root.dataset.appearance = 'day'; h.emitWindow('pageshow', { persisted: true });
  assert.equal(h.root.dataset.appearance, 'night');
  h.emitDocument('pointerdown', { target: { closest: () => null } });
  assert.equal(h.root.dataset.appearance, 'night');
  h.values.set(UI_KEY, JSON.stringify({ theme: 'day' })); h.emitWindow('pageshow', { persisted: true });
  assert.equal(h.root.dataset.appearance, 'day'); assert.equal(h.meta.content, '#f2f4f8');
});

function luminance(hex) {
  const values = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return values[0] * .2126 + values[1] * .7152 + values[2] * .0722;
}
function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }

test('existing installations retain the original night colors and malformed darkness settings are bounded', () => {
  for (const value of [undefined, null, '', false, {}, 'invalid', Infinity]) assert.equal(nightDarkness(value), 50);
  assert.equal(nightDarkness(-20), 0); assert.equal(nightDarkness(200), 100); assert.equal(nightDarkness('72'), 72);
  assert.equal(nightPalette().panel, '#19212e'); assert.equal(nightPalette().canvas, '#10151e');
  assert.deepEqual(nightPalette('invalid'), nightPalette(50));
});

test('night backgrounds become steadily darker without reducing text contrast', () => {
  let previous = Infinity;
  for (let level = 0; level <= 100; level++) {
    const colors = nightPalette(level), light = luminance(colors.panel);
    assert.ok(light <= previous); previous = light;
    assert.ok(luminance(colors.canvas) < light);
    for (const [ink, background] of [['ink', 'panel'], ['muted', 'panel'], ...['coral', 'blue', 'yellow', 'green', 'purple', 'orange', 'pink'].map(name => [name + '-ink', name + '-bg'])]) {
      assert.ok(contrast(colors[ink], colors[background]) >= 4.5, `${level}: ${ink} on ${background}`);
    }
  }
});

test('neutral surfaces range from light gray to charcoal with readable text and unchanged dimming', () => {
  assert.deepEqual(nightAppearance(), {nightDarkness:50, nightSurface:'blue', nightGray:50});
  assert.deepEqual(nightAppearance({nightSurface:'invalid',nightGray:-20}), {nightDarkness:50,nightSurface:'blue',nightGray:0});
  let previous = Infinity;
  for (let level = 0; level <= 100; level++) {
    const colors = nightPalette(50, {nightSurface:'gray',nightGray:level}), light = luminance(colors.panel);
    assert.ok(light < previous);previous = light;
    assert.ok(luminance(colors.canvas) < light);
    for (const key of ['canvas','panel','soft','line','weekend-bg']) assert.match(colors[key], /^#([\da-f]{2})\1\1$/);
    for (const key of ['ink','muted','accent']) assert.ok(contrast(colors[key], colors.panel) >= 4.5, `${level}: ${key}`);
    for (const color of ['#ffffff','#000000','#ff0000','#00ff00','#0000ff','#ffff00']) {
      const calendar = calendarPalette(color,'night',colors.panel);
      assert.ok(contrast(calendar.ink,calendar.bg) >= 4.5, `${level}: calendar ${color}`);
    }
  }
  assert.equal(nightPalette(50,{nightSurface:'gray',nightGray:0}).panel,'#bababa');
  assert.equal(nightPalette(50,{nightSurface:'gray',nightGray:100}).panel,'#202020');
  assert.deepEqual(nightPalette(50,{nightSurface:'blue',nightGray:0}),nightPalette(50));
});

test('gray previews remain unsaved until confirmation and the shared palette restores before painting', async () => {
  const h = appearanceHarness();h.boot();await h.init();
  const cached = h.values.get(NIGHT_PALETTE_KEY);
  h.emitDocument('input',{target:{matches:()=>true,name:'nightSurface',value:'gray'}});
  h.emitDocument('input',{target:{matches:()=>true,name:'nightGray',value:'0'}});
  assert.equal(h.properties.get('--night-panel'),'#bababa');
  assert.equal(h.properties.has('--dim-opacity'),false);
  assert.equal(h.values.get(NIGHT_PALETTE_KEY),cached);
  h.setSettings({nightDarkness:85,nightSurface:'gray',nightGray:0,idle:0,dim:35});h.emitWindow('family-settings');
  const saved = JSON.parse(h.values.get(NIGHT_PALETTE_KEY));
  assert.equal(saved.panel,'#bababa');
  const next = appearanceHarness({palette:saved});next.boot();
  assert.equal(next.properties.get('--night-panel'),'#bababa');
  assert.equal(next.root.dataset.appearance,'night');
});

test('custom calendar and household hues stay readable on the adjustable night surfaces', () => {
  for (const level of [0, 25, 50, 75, 100]) for (const color of ['#ffffff', '#000000', '#ff0000', '#00ff00', '#0000ff', '#ffff00']) {
    const palette = calendarPalette(color, 'night', nightPalette(level).panel);
    assert.equal(palette.color, color);
    assert.ok(contrast(palette.ink, palette.bg) >= 4.5);
    assert.deepEqual(calendarPalette(color, 'day', nightPalette(level).panel), calendarPalette(color, 'day'));
  }
});
