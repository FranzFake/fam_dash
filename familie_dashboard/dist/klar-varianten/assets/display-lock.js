import { displayRequest } from './data/display-api.js';
import { icon } from './icons.js';
import { dashboardPage, navigateApp } from './page-navigation.js';
import { onFullyScreenWake } from './screen-wake.js';

// This module has no dependency on app data. Its initial gate runs before the
// store and every page that imports the store can read or render family data.
const root = document.documentElement;
let dialog, keypadVisible = false, digits = '', submitting = false, lastState = null, checking = null, readyResolve;
const ready = new Promise(resolve => {readyResolve = resolve;});
let booting = true, suspended = false, calendarOnWake = false;
let generation = 0;
function showCalendarOnWake() {
  if (!calendarOnWake || suspended || document.hidden || root.hasAttribute('data-display-lock')) return false;
  calendarOnWake = false;
  const calendar = dashboardPage('./index.html');
  if (!calendar || [calendar.pathname, new URL('./',calendar).pathname].includes(location.pathname)) return false;
  location.replace(calendar.href);
  return true;
}
function mount() {
  if (dialog?.isConnected) return;
  dialog = document.createElement('dialog');dialog.id = 'display-lock';
  dialog.setAttribute('aria-label','Display gesperrt');
  dialog.innerHTML = `<section class="display-pin" hidden><span class="display-lock-symbol">${icon('lock')}</span><h1>PIN eingeben</h1><output class="display-pin-dots" aria-label="Keine Ziffern eingegeben"></output><p class="display-pin-error" role="status" aria-live="polite"></p><div class="display-keypad">${[1,2,3,4,5,6,7,8,9].map(n=>`<button type="button" data-display-digit="${n}">${n}</button>`).join('')}<button type="button" data-display-clear aria-label="PIN löschen">C</button><button type="button" data-display-digit="0">0</button><button type="button" data-display-back aria-label="Letzte Ziffer löschen">${icon('left')}</button></div><button type="button" class="display-pin-submit" data-display-submit>Freigeben</button></section><p class="display-check-message" role="status"></p>`;
  dialog.addEventListener('cancel',event => event.preventDefault());
  dialog.addEventListener('pointerdown',event => {if (!keypadVisible && lastState?.locked && !submitting) {event.preventDefault();event.stopPropagation();showKeypad();}});
  dialog.addEventListener('click',event => {
    const button = event.target.closest('button');
    if (!button || submitting) return;
    if (button.hasAttribute('data-display-digit')) digits = (digits + button.dataset.displayDigit).slice(0,4);
    else if (button.hasAttribute('data-display-clear')) digits = '';
    else if (button.hasAttribute('data-display-back')) digits = digits.slice(0,-1);
    else if (button.hasAttribute('data-display-submit')) {void unlock();return;}
    else if (button.hasAttribute('data-display-retry')) {void refresh(true);return;}
    drawDigits();message('');
  });
  document.body.append(dialog);
}
function drawDigits() {
  const output = dialog.querySelector('output');
  output.textContent = '●'.repeat(digits.length) + '○'.repeat(4 - digits.length);
  output.setAttribute('aria-label',`${digits.length} von 4 Ziffern eingegeben`);
}
function message(text) {if (dialog) dialog.querySelector('.display-pin-error').textContent = text;}
function obscure() {
  root.dataset.displayLock = lastState?.locked ? 'locked' : 'pending';mount();
  document.querySelectorAll('dialog[open]:not(#display-lock)').forEach(d => d.close());
  document.getElementById('app')?.setAttribute('inert','');
  if (!dialog.open) dialog.showModal();
}
function showKeypad() {
  mount();keypadVisible = true;dialog.querySelector('.display-pin').hidden = false;
  dialog.querySelector('.display-check-message').replaceChildren();drawDigits();
  dialog.querySelector('[data-display-digit]')?.focus({preventScroll:true});
}
function reveal() {
  if (suspended) return;
  delete root.dataset.displayLock;document.getElementById('app')?.removeAttribute('inert');
  dialog?.close();keypadVisible = false;digits = '';message('');
  if (dialog) dialog.querySelector('.display-pin').hidden = true;
  if (booting) {booting = false;readyResolve();}
}
function setState(state, {announce = false} = {}) {
  const wasLocked = lastState?.locked;
  if (state.locked) {
    lastState = state;obscure();root.dataset.displayLock = 'locked';
    window.dispatchEvent(new Event('display-locked'));
    if (announce && (state.error || state.screenError)) {showKeypad();message([state.screenError,state.error].filter(Boolean).join(' '));}
  } else {
    const needsReload = wasLocked && !booting;
    reveal();lastState = state;
    // On another display the successful unlock must also discard stale forms.
    if (!showCalendarOnWake() && needsReload && root.dataset.displayLock === undefined) location.reload();
  }
}
async function refresh(cover = false) {
  if (cover) obscure();
  if (checking) return checking;
  const requestedGeneration = generation;
  checking = displayRequest('status').then(state => {
    if (!suspended && requestedGeneration === generation) setState(state);
  }).catch(() => {
    if (requestedGeneration !== generation) return;
    obscure();
    const target = dialog.querySelector('.display-check-message');
    target.replaceChildren();const text = document.createElement('span');text.textContent = 'Verbindung zur Displaysperre fehlt.';
    const retry = document.createElement('button');retry.type = 'button';retry.dataset.displayRetry = '';retry.textContent = 'Erneut prüfen';
    target.append(text,retry);
  }).finally(() => {checking = null;});
  return checking;
}
async function unlock() {
  if (submitting || digits.length !== 4) {message('Vierstellige Display-PIN eingeben.');return;}
  submitting = true;generation++;const pin = digits;digits = '';drawDigits();
  dialog.querySelectorAll('button').forEach(b => b.disabled = true);message('Wird geprüft …');
  try {const state = await displayRequest('unlock',{pin});setState(state);}
  catch (error) {message(error.message);}
  finally {submitting = false;dialog.querySelectorAll('button').forEach(b => b.disabled = false);}
}
export async function deactivateDisplay() {
  if (submitting) return;
  submitting = true;generation++;obscure();root.dataset.displayLock = 'locked';
  try {setState(await displayRequest('deactivate',{}),{announce:true});}
  catch (error) {
    // A lost reply may follow a successful durable lock: query authority before
    // ever showing the dashboard again.
    try {setState(await displayRequest('status'));}
    catch {showKeypad();message('Sperrzustand nicht erreichbar. Bitte Verbindung prüfen.');return;}
    if (!lastState?.locked && !root.hasAttribute('data-display-lock')) {
      window.dispatchEvent(new CustomEvent('display-lock-error',{detail:error.message}));
      if (error.status === 409) navigateApp('./einstellungen.html#display-settings');
    }
  } finally {submitting = false;}
}
document.addEventListener('keydown',event => {
  if (!root.hasAttribute('data-display-lock') || !lastState?.locked || event.ctrlKey || event.metaKey || event.altKey) return;
  if (!/^[0-9]$/.test(event.key) && !['Backspace','Delete','Enter','Escape'].includes(event.key)) return;
  event.preventDefault();event.stopImmediatePropagation();showKeypad();
  if (submitting || event.key === 'Escape') return;
  if (event.key === 'Enter') {void unlock();return;}
  digits = event.key === 'Backspace' ? digits.slice(0,-1) : event.key === 'Delete' ? '' : (digits + event.key).slice(0,4);
  message('');drawDigits();
},true);
window.addEventListener('pageshow',event => {if (event.persisted) {suspended = false;void refresh(true);}});
window.addEventListener('pagehide',() => {suspended = true;obscure();});
window.addEventListener('online',() => {void refresh();});
window.addEventListener('focus',() => {if (!suspended) void refresh();});
document.addEventListener('visibilitychange',() => {
  suspended = document.hidden;
  if (suspended) {digits = '';keypadVisible = false;obscure();dialog.querySelector('.display-pin').hidden = true;}
  else void refresh(true);
});
setInterval(() => {if (!document.hidden && !submitting) void refresh();},2000);
// A route or notice requested before deactivation may finish afterwards. It
// must not open a new modal above the PIN pad and steal its touch events.
new MutationObserver(() => {
  if (!root.hasAttribute('data-display-lock')) return;
  document.querySelectorAll('dialog[open]:not(#display-lock)').forEach(d => d.close());
  if (dialog?.isConnected && !dialog.open) dialog.showModal();
}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
obscure();
// The host handles screen events once for all of its page frames.
if (!(window.parent !== window && window.frameElement?.hasAttribute('data-dashboard-page'))) {
  onFullyScreenWake(() => {calendarOnWake = true;showCalendarOnWake();});
}
void refresh();
await ready;
