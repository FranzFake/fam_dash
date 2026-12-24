import { safeUrl } from './ui.js';

export async function playCameraStream({ picture, camera, title, signal, onStatus, onError, controls = true }) {
  if (signal.aborted) return;
  const url = safeUrl(camera.url);
  const fail = text => {
    if (signal.aborted) return;
    onError(text);
  };
  if (!url) return fail('Die Stream-Adresse in den Kamera-Einstellungen prüfen.');
  if (location.protocol === 'https:' && new URL(url).protocol === 'http:') return fail('Für diese HTTPS-Seite braucht der Stream ebenfalls eine HTTPS-Adresse. Alternativ das Dashboard über seinen Direktzugriff im Heimnetz öffnen.');
  const format = camera.format === 'auto' ? (/\.m3u8$/i.test(new URL(url).pathname) ? 'hls' : /\.(mp4|webm|ogg)$/i.test(new URL(url).pathname) ? 'video' : 'mjpeg') : camera.format;
  const streamError = 'Der Stream ist nicht erreichbar oder kann nicht wiedergegeben werden. Adresse und Format in den Einstellungen prüfen.';
  if (format === 'mjpeg') {
    const image = document.createElement('img');
    image.alt = title;
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('load', () => { if (!signal.aborted) onStatus('Bild verfügbar'); }, { signal });
    image.addEventListener('error', () => { image.removeAttribute('src'); fail(streamError); }, { signal });
    signal.addEventListener('abort', () => image.removeAttribute('src'), { once: true });
    picture.replaceChildren(image);
    image.src = url;
    return;
  }

  const video = document.createElement('video');
  video.autoplay = video.muted = video.defaultMuted = video.playsInline = true;
  video.controls = controls;
  video.setAttribute('aria-label', title);
  video.addEventListener('playing', () => { onStatus('Wiedergabe läuft'); }, { signal });
  video.addEventListener('canplay', () => { if (video.paused) onStatus('Wiedergabe bereit'); }, { signal });
  let player;
  const stopVideo = () => {
    player?.destroy(); player = null;
    video.pause(); video.removeAttribute('src'); video.load();
  };
  signal.addEventListener('abort', stopVideo, { once: true });
  video.addEventListener('error', () => { if (picture.contains(video)) { fail(streamError); stopVideo(); } }, { signal });
  picture.replaceChildren(video);
  if (format !== 'hls' || video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = url;
    return;
  }
  try {
    const { default: Hls } = await import('./vendor/hls/hls.js');
    if (signal.aborted) return;
    if (!Hls.isSupported()) { fail('Dieser Browser unterstützt HLS nicht. Wenn möglich den MJPEG-Stream der Kamera verwenden.'); return; }
    player = new Hls({ maxBufferLength: 12, backBufferLength: 10 });
    player.on(Hls.Events.ERROR, (_, data) => {
      if (data.fatal) { fail('Der HLS-Stream konnte nicht geladen werden. Adresse und CORS-Freigabe der Stream-Quelle prüfen.'); stopVideo(); }
    });
    player.loadSource(url);
    player.attachMedia(video);
  } catch { fail(streamError); stopVideo(); }
}
