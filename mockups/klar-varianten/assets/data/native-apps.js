// Fixed catalog: links and native package names never come from calendar/note content.
export const nativeApps = Object.freeze([
  Object.freeze({id:'cookidoo',name:'Cookidoo',provider:'Thermomix',description:'Rezepte entdecken und kochen',packageName:'com.vorwerk.cookidoo',image:'./assets/cookidoo-icon.png',website:'https://cookidoo.de/'})
]);

export function nativeApp(id) {
  const app = nativeApps.find(app => app.id === id);
  if (!app) throw Error('Diese App ist nicht verfügbar.');
  return app;
}

export function androidAppIntent(id) {
  return `intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${nativeApp(id).packageName};end`;
}

export function launchNativeApp(id, {bridge = null, android = false} = {}) {
  const app = nativeApp(id);
  if (typeof bridge?.startApplication === 'function') {
    try {
      if (bridge.startApplication(app.packageName) === false) throw Error();
    } catch {
      throw Error(`${app.name} konnte nicht gestartet werden. Bitte Installation und App-Freigabe in Fully Kiosk prüfen.`);
    }
    return {method:'fully'};
  }
  if (android) return {method:'intent',url:androidAppIntent(id)};
  return {method:'unsupported'};
}

// Native bridges can live in the host document when the app is embedded.
export function fullyBridge(context = window) {
  for (const target of [context, context.parent, context.top]) {
    try { if (typeof target?.fully?.startApplication === 'function') return target.fully; } catch { /* Cross-origin parent. */ }
  }
  return null;
}
