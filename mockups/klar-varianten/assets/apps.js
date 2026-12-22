import { store } from './data/store.js';
import { nativeApps, androidAppIntent, launchNativeApp, fullyBridge, normalizeAppComponent } from './data/native-apps.js';
import { $, esc, initDialogs } from './ui.js';
import { icon } from './icons.js';
import { pageLayout } from './page-layout.js';
import { initShell } from './shell.js';
import { initAppearance } from './appearance.js';
import { navigateApp } from './page-navigation.js';

const componentKey = 'family-dashboard:cookidoo-component:v1';
let launch = null, checkTimer, cookidooComponent = '';
try { cookidooComponent = normalizeAppComponent('cookidoo', localStorage.getItem(componentKey) ?? ''); } catch {}
const configuredComponent = id => id === 'cookidoo' ? cookidooComponent : '';

function status(message, error = false) {
  const target = $('#native-app-status');
  target.textContent = message;
  target.classList.toggle('is-error', error);
}

function render() {
  const tiles = nativeApps.map(app => `<article class="native-app"><a class="native-app-tile" href="${esc(androidAppIntent(app.id, configuredComponent(app.id)))}" target="_top" data-native-app="${app.id}" aria-label="${esc(app.name)} · Android-App öffnen"><span class="native-app-image"><img src="${app.image}" width="128" height="128" alt=""><span>${icon('arrow')}</span></span><h2>${esc(app.name)}</h2><span class="native-app-provider">${esc(app.provider)}</span><p>${esc(app.description)}</p><span class="native-app-open">App öffnen ${icon('arrow')}</span></a><a class="native-app-web" href="${app.website}" target="_blank" rel="noopener noreferrer">Im Browser öffnen ${icon('arrow')}</a></article>`).join('');
  const content = `<div class="page-content apps-content">
    <div class="apps-heading"><span class="apps-eyebrow">AUF DIESEM DISPLAY</span><p>Eine App antippen, um sie zu öffnen.</p></div><div class="native-app-grid">${tiles}</div><p id="native-app-status" class="native-app-status" role="status" aria-live="polite"></p>
    <section class="apps-return"><span class="apps-return-icon">${icon('home')}</span><div><h2>Zurück zum Familienkalender</h2><p>Mit der Android-Home-Taste zurück zu Fully Kiosk wechseln. Nach der Rückkehr öffnet sich hier der Kalender.</p><small>Voraussetzung: Fully Kiosk ist als Standard-Startapp eingerichtet. Android-Zurück führt ebenfalls zurück, sobald Cookidoo verlassen wird.</small></div><a class="apps-calendar-link" href="./index.html">Zum Kalender ${icon('right')}</a></section>
    <details class="apps-setup"><summary>${icon('settings')} Cookidoo & Rückweg einrichten</summary><ol>
      <li>Die <strong>Thermomix Cookidoo App</strong> auf dem Android-Display installieren und einmal anmelden.</li>
      <li>In Fully Kiosk unter <strong>Advanced Web Settings → Open Other URL Schemes</strong> das Öffnen von Android-App-Links erlauben.</li>
      <li>Die Cookidoo-Kachel kennt die Startaktivität bereits. Wenn Fully für deine App-Version einen anderen <strong>Component Name</strong> anzeigt, kannst du ihn hier für diesen Browser hinterlegen. Du findest ihn unter <strong>Universal Launcher → Select Items to Show → Cookidoo</strong>.</li>
      <li>Fully Kiosk in Android als <strong>Standard-Startapp / Home-App</strong> festlegen und die Home-Taste bzw. Home-Geste erreichbar lassen. So führt Home jederzeit aus Cookidoo zurück zum Dashboard.</li>
      <li>Falls der Kiosk-Modus Cookidoo sofort wieder schließt: <strong>com.vorwerk.cookidoo</strong> in der App-Freigabeliste von Fully erlauben. Bei Android Lock Task Mode auch die entsprechende App-Freigabe prüfen.</li>
    </ol><form class="apps-component" id="cookidoo-component-form">
      <label for="cookidoo-component">Abweichender Component Name von Cookidoo (optional)</label>
      <div><input id="cookidoo-component" name="component" type="text" maxlength="256" autocomplete="off" spellcheck="false" value="${esc(cookidooComponent)}"><button type="submit">Speichern</button></div>
      <p id="cookidoo-component-status" role="status"></p>
    </form><p>Ein Button aus dieser Webseite kann nicht über der Cookidoo-App liegen. Für einen dauerhaft sichtbaren Rückkehrbutton wäre eine gesonderte Android-App nötig.</p><a href="https://www.fully-kiosk.com/docs/en/faq/otherapps" target="_blank" rel="noopener noreferrer">Fully-Anleitung zu externen Apps ${icon('arrow')}</a></details></div>`;
  $('#app').innerHTML = pageLayout('apps','Apps','Rezepte & weitere Anwendungen','',content);
  $('#cookidoo-component-form').addEventListener('submit', event => {
    event.preventDefault();
    if (document.documentElement.hasAttribute('data-display-lock')) return;
    const field = event.currentTarget.elements.component, info = $('#cookidoo-component-status');
    const value = field.value.trim(), component = normalizeAppComponent('cookidoo', value);
    field.setAttribute('aria-invalid', String(Boolean(value && !component)));
    if (value && !component) {
      info.textContent = 'Bitte den vollständigen Component Name aus dem Cookidoo-Eintrag in Fully Kiosk übernehmen.';
      return;
    }
    try {
      if (component) localStorage.setItem(componentKey, component);
      else localStorage.removeItem(componentKey);
    } catch {
      info.textContent = 'Dieser Browser konnte die Einstellung nicht speichern.';
      return;
    }
    cookidooComponent = field.value = component;
    $('[data-native-app="cookidoo"]').href = androidAppIntent('cookidoo', component);
    info.textContent = component ? 'Gespeichert. Jetzt die Cookidoo-Kachel antippen.' : 'Standard für den App-Start wiederhergestellt.';
  });
}

function returnToCalendar() {
  if (!launch?.away || document.hidden || document.documentElement.hasAttribute('data-display-lock')) return;
  launch = null;
  clearTimeout(checkTimer);
  navigateApp('./index.html');
}

document.addEventListener('click', event => {
  const tile = event.target.closest('[data-native-app]');
  if (!tile) return;
  if (document.documentElement.hasAttribute('data-display-lock')) {event.preventDefault();return;}
  clearTimeout(checkTimer);
  launch = {away:false};
  try {
    const id = tile.dataset.nativeApp;
    const result = launchNativeApp(id,{bridge:fullyBridge(),android:/Android/i.test(navigator.userAgent),component:configuredComponent(id)});
    if (result.method !== 'intent') event.preventDefault();
    if (result.method === 'unsupported') {
      launch = null;
      status('Die installierte Android-App lässt sich auf dem Android-Display öffnen. Hier kannst du „Im Browser öffnen“ verwenden.');
      return;
    }
    status('Cookidoo wird geöffnet … Zurück geht es mit Android-Home oder Android-Zurück.');
    // Fully and Android may ignore a launch when the package is missing or blocked.
    // Only leaving the browser confirms a switch; never claim installation detection.
    checkTimer = setTimeout(() => {
      if (launch && !launch.away && !document.hidden) {
        launch = null;
        status('Cookidoo wurde noch nicht geöffnet. Prüfe „Open Other URL Schemes“ in Fully Kiosk und den Component Name unter „Cookidoo & Rückweg einrichten“.',true);
      }
    },8000);
  } catch (error) {
    event.preventDefault();launch = null;status(error.message,true);
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && launch) launch.away = true;
  else returnToCalendar();
});
window.addEventListener('blur', () => { if (launch) launch.away = true; });
window.addEventListener('focus', returnToCalendar);
// The server's display lock must finish checking before showing the calendar.
new MutationObserver(returnToCalendar).observe(document.documentElement,{attributes:true,attributeFilter:['data-display-lock']});
window.addEventListener('pagehide', () => clearTimeout(checkTimer));

initDialogs();initShell();render();initAppearance(() => store.data.settings);
