let vendor;

// One shared loader: route maps and the rain radar can be opened in any order.
export function loadLeaflet() {
  if (vendor) return vendor;
  if (window.L) return Promise.resolve(window.L);
  vendor = new Promise((resolve, reject) => {
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = new URL('./vendor/leaflet/leaflet.css', import.meta.url).href;
    const script = document.createElement('script');
    script.src = new URL('./vendor/leaflet/leaflet.js', import.meta.url).href;
    const loaded = [new Promise((yes, no) => { style.onload = yes; style.onerror = no; }), new Promise((yes, no) => { script.onload = yes; script.onerror = no; })];
    document.head.append(style, script);
    Promise.all(loaded).then(() => resolve(window.L), () => {
      style.remove(); script.remove(); vendor = null;
      reject(Error('Kartenansicht konnte nicht geladen werden.'));
    });
  });
  return vendor;
}
