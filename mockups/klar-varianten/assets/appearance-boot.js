// Inlined in every HTML entry point so restoration never waits for a request.
(() => {
  const root = document.documentElement;
  let theme = 'day', palette;
  try { theme = JSON.parse(localStorage.getItem('family-dashboard:klar-appearance:v1'))?.theme === 'night' ? 'night' : 'day'; } catch {}
  try { palette = JSON.parse(localStorage.getItem('family-dashboard:appearance-palette:v1')); } catch {}
  const color = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  if (palette && typeof palette === 'object') for (const [name, value] of Object.entries(palette)) {
    if (/^[a-z][a-z-]{0,30}$/.test(name) && color(value)) root.style.setProperty('--night-' + name, value);
  }
  const background = theme === 'night' ? color(palette?.canvas) ? palette.canvas : '#10151e' : '#f2f4f8';
  const foreground = theme === 'night' ? color(palette?.ink) ? palette.ink : '#dbe3ef' : '#202c3d';
  root.dataset.appearance = root.dataset.selectedTheme = theme;
  root.dataset.appearanceBoot = '';
  // Redirect pages also need a canvas, even though they do not load stylesheets.
  root.style.backgroundColor = `var(--canvas, ${background})`;
  root.style.color = `var(--ink, ${foreground})`;
  root.style.colorScheme = theme === 'night' ? 'dark' : 'light';
  const meta = document.createElement('meta');
  meta.name = 'theme-color'; meta.content = background; document.head.append(meta);
})();
