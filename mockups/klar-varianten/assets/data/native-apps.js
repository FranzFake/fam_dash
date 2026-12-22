// Fixed catalog: links and native package names never come from calendar/note content.
export const nativeApps = Object.freeze([
  Object.freeze({id:'cookidoo',name:'Cookidoo',provider:'Thermomix',description:'Rezepte entdecken und kochen',packageName:'com.vorwerk.cookidoo',activity:'com.cookidoo.android.presentation.splash.SplashScreenActivity',image:'./assets/cookidoo-icon.png',website:'https://cookidoo.de/'})
]);

export function nativeApp(id) {
  const app = nativeApps.find(app => app.id === id);
  if (!app) throw Error('Diese App ist nicht verfügbar.');
  return app;
}

export function normalizeAppComponent(id, value) {
  const { packageName } = nativeApp(id);
  const raw = value.trim();
  const component = /^intent:#Intent;component=([^;]+);end$/.exec(raw)?.[1] ?? raw;
  const packagePrefix = `${packageName}/`;
  const activity = component.slice(packagePrefix.length);
  return component.startsWith(packagePrefix) && /^\.?[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(activity) ? component : '';
}

export function androidAppIntent(id, component = '') {
  const app = nativeApp(id);
  const target = normalizeAppComponent(id, component) || (app.activity && `${app.packageName}/${app.activity}`);
  if (target) return `intent:#Intent;component=${target};end`;
  return `intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${app.packageName};end`;
}

export function launchNativeApp(id, {bridge = null, android = false, component = ''} = {}) {
  const app = nativeApp(id);
  const url = androidAppIntent(id, component);
  if (typeof bridge?.startIntent === 'function') {
    try {
      if (bridge.startIntent(url) === false) throw Error();
    } catch {
      throw Error(`${app.name} konnte nicht gestartet werden. Bitte Installation und App-Freigabe in Fully Kiosk prüfen.`);
    }
    return {method:'fully'};
  }
  if (android || typeof bridge?.startApplication === 'function' || normalizeAppComponent(id, component)) return {method:'intent',url};
  return {method:'unsupported'};
}

// Native bridges can live in the host document when the app is embedded.
export function fullyBridge(context = window) {
  let legacy = null;
  for (const target of [context, context.parent, context.top]) {
    try {
      const bridge = target?.fully;
      if (typeof bridge?.startIntent === 'function') return bridge;
      if (!legacy && typeof bridge?.startApplication === 'function') legacy = bridge;
    } catch { /* Cross-origin parent. */ }
  }
  return legacy;
}
