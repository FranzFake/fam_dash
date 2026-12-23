const screenOnEvent = 'family-dashboard-screen-on';

export function onFullyScreenWake(listener) {
  const bridge = window.fully;
  if (typeof bridge?.bind !== 'function') return;
  window.addEventListener(screenOnEvent, listener);
  try {
    bridge.bind('screenOn', `window.dispatchEvent(new Event('${screenOnEvent}'));`);
  } catch {
    window.removeEventListener(screenOnEvent, listener);
  }
}
