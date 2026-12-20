// Ask the Ingress host for its native kiosk layout. Home Assistant restores
// its own navigation when this app panel is left or disconnected.
let started = false;
export function initHomeAssistantEmbed() {
  if (started || window.parent === window || !/^\/api\/hassio_ingress\//.test(location.pathname)) return;
  started = true;
  const requestLayout = () => {
    // Cached HA panels can stay mounted while another panel is visible.
    if (document.hidden || window.frameElement?.getClientRects().length === 0) return;
    window.parent.postMessage({ type: 'home-assistant/subscribe-properties', kioskMode: true }, location.origin);
  };
  requestLayout();
  window.addEventListener('pageshow', event => { if (event.persisted) requestLayout(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) requestLayout(); });
  // Do not unsubscribe on internal page navigation: that would briefly show
  // the HA header between pages. The host owns the panel's kiosk lifecycle.
}

initHomeAssistantEmbed();
