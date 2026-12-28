// Inlined in every HTML entry point so restoration never waits for a request.
(() => {
  const root = document.documentElement;
  // Cover all content before any app module runs. Only the server can release
  // this gate; device caches never decide whether the dashboard is unlocked.
  if (!root.hasAttribute('data-dashboard-host') && !root.classList.contains('mobile-page')) {
    root.dataset.displayLock = 'pending';
    const lockStyle = document.createElement('style');
    lockStyle.textContent = 'html[data-display-lock="pending"],html[data-display-lock="pending"] body{background:var(--display-pending-canvas,#10151e)!important}html[data-display-lock="locked"],html[data-display-lock="locked"] body{background:#000!important;color-scheme:dark!important}html[data-display-lock] body>:not(#display-lock){visibility:hidden!important}';
    document.head.append(lockStyle);
  }
  let theme = 'day', palette;
  try { theme = JSON.parse(localStorage.getItem('family-dashboard:klar-appearance:v1'))?.theme === 'night' ? 'night' : 'day'; } catch {}
  try { palette = JSON.parse(localStorage.getItem('family-dashboard:appearance-palette:v1')); } catch {}
  const color = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  if (palette && typeof palette === 'object') for (const [name, value] of Object.entries(palette)) {
    if (/^[a-z][a-z-]{0,30}$/.test(name) && color(value)) root.style.setProperty('--night-' + name, value);
  }
  const background = theme === 'night' ? color(palette?.canvas) ? palette.canvas : '#10151e' : '#f2f4f8';
  const foreground = theme === 'night' ? color(palette?.ink) ? palette.ink : '#dbe3ef' : '#202c3d';
  root.style.setProperty('--display-pending-canvas',background);
  root.dataset.appearance = root.dataset.selectedTheme = theme;
  root.dataset.appearanceBoot = '';
  // Redirect pages also need a canvas, even though they do not load stylesheets.
  root.style.backgroundColor = background;
  root.style.color = foreground;
  root.style.colorScheme = theme === 'night' ? 'dark' : 'light';
  const meta = document.createElement('meta');
  meta.name = 'theme-color'; meta.content = background; document.head.append(meta);
  const scheme = document.querySelector('meta[name="color-scheme"]');
  if (scheme) scheme.content = theme === 'night' ? 'dark' : 'light';
  // Match the persistent embedding element to the app during navigation.
  // Browser-owned blank surfaces still need a matching WebView setting.
  try {
    const frame = window.frameElement;
    if (frame) { frame.style.backgroundColor = background; frame.style.colorScheme = root.style.colorScheme; }
  } catch { /* A cross-origin host remains responsible for its own surface. */ }
})();
