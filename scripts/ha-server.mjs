import http from 'node:http';
import { readFile, stat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { createWebUntisApi } from './webuntis-api.mjs';
import { createICloudApi } from './icloud-api.mjs';
import { createGoogleRoutesApi } from './google-routes-api.mjs';
import { createGoogleTilesApi } from './google-tiles-api.mjs';
import { createAppSettingsApi } from './app-settings-api.mjs';
import { createOrganizerApi } from './organizer-api.mjs';
import { createWasteApi } from './waste-api.mjs';
import { createDisplayControlApi } from './display-control-api.mjs';
import { authorizeIngress, localApiHeaders } from './ha-ingress.mjs';
import { randomUUID } from 'node:crypto';
import { createDirectAccess, directAccessNetworkOptions } from './direct-access.mjs';
import { createPhotoNotifications } from './photo-notifications.mjs';
import { createCalendarSubscriptionsApi } from './calendar-subscriptions-api.mjs';
import { createCamerasApi } from './cameras-api.mjs';
import { createHaShoppingApi } from './ha-shopping-api.mjs';
import { createAlexaRadioApi } from './alexa-radio-api.mjs';
import { createMobileApi } from './mobile-api.mjs';

const base = '/local/familie/';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
export function addonOptions(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Add-on-Konfiguration ist ungültig.');
  const options = {};
  for (const name of ['google_routes_key', 'google_tiles_key']) {
    if (value[name] !== undefined && (typeof value[name] !== 'string' || value[name].length > 1000 || /[\r\n\0]/.test(value[name]))) throw Error('Google-Schlüssel in der Add-on-Konfiguration prüfen.');
    options[name] = value[name]?.trim() || '';
  }
  if (value.direct_access_password !== undefined && (typeof value.direct_access_password !== 'string' || value.direct_access_password.length > 256 || /[\r\n\0]/.test(value.direct_access_password))) throw Error('Direktzugriff-Konfiguration prüfen.');
  if (value.direct_access_password !== undefined) options.direct_access_password = value.direct_access_password;
  return { ...options, ...directAccessNetworkOptions(value) };
}

export async function createHaServer({ root, options = {}, supervisorIp, fetchImpl = globalThis.fetch, connectionStore = null, supervisorToken = process.env.SUPERVISOR_TOKEN || '', Socket } = {}) {
  const directory = await realpath(root), keys = addonOptions(options);
  const instance = randomUUID();
  const organizer=createOrganizerApi({connectionStore});
  const icloud=createICloudApi({fetchImpl,connectionStore});
  const display=createDisplayControlApi({connectionStore,fetchImpl,supervisorToken,authorizeSettings:organizer.authorizeSettings,revokeSettings:organizer.revokeSettings});
  const notifications=createPhotoNotifications({connectionStore,fetchImpl,supervisorToken,authorizeSettings:organizer.authorizeSettings,isLocked:display.isLocked});
  const subscriptions = createCalendarSubscriptionsApi({ connectionStore, authorizeSettings: organizer.authorizeSettings });
  const cameras = createCamerasApi({connectionStore,authorizeSettings:organizer.authorizeSettings,isLocked:display.isLocked});
  const shopping = createHaShoppingApi({connectionStore,fetchImpl,supervisorToken,Socket,authorizeSettings:organizer.authorizeSettings,isLocked:display.isLocked});
  const radio = createAlexaRadioApi({connectionStore,fetchImpl,supervisorToken,authorizeSettings:organizer.authorizeSettings,isLocked:display.isLocked});
  const settings = createAppSettingsApi({connectionStore});
  const mobile = createMobileApi({organizer,settings,shopping});
  const handlers = [display, notifications, cameras, shopping, radio, settings, organizer, subscriptions, createWasteApi({connectionStore,fetchImpl,authorizeSettings:organizer.authorizeSettings,calendar:icloud}), createWebUntisApi({ fetchImpl, connectionStore, authorizeSettings: organizer.authorizeSettings }), icloud,
    createGoogleTilesApi({ fetchImpl, apiKey: keys.google_tiles_key || keys.google_routes_key }),
    createGoogleRoutesApi({ fetchImpl, apiKey: keys.google_routes_key })];
  const directAccess = createDirectAccess({
    password: keys.direct_access_password,
    httpsOrigin: keys.direct_access_https_origin,
    proxyIp: keys.direct_access_trusted_proxy_ip,
    proxyHost: keys.direct_access_proxy_host,
    connectionStore
  });
  const handleRequest = direct => async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    // A machine sender authenticates only this exact endpoint with its own key.
    // Every browser route below still requires the normal direct/ingress login.
    if (direct && req.url?.split('?')[0] === '/local/familie/api/notify') {
      const url = new URL(req.url, 'http://127.0.0.1:8098');
      if (await notifications.accept(req,res,url)) return;
    }
    if (direct ? await directAccess(req,res) : !authorizeIngress(req, { supervisorIp })) {
      if (direct) return;
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end('Bitte über Home Assistant öffnen.');
    }
    req.headers = localApiHeaders(req.headers);
    try {
      const url = new URL(req.url, 'http://127.0.0.1:8099');
      if (await mobile(req,res,url)) return;
      if (display.guard(req,res,url)) return;
      if (req.method === 'GET' && url.pathname === base + 'api/runtime') {
        const build = await readFile(path.join(directory, 'build-info.json'), 'utf8').then(raw => JSON.parse(raw).build).catch(() => 'unknown');
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({ instance, build }));
      }
      for (const handle of handlers) if (await handle(req, res, url)) return;
      if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); return res.end(); }
      if (url.pathname === '/') { res.writeHead(302, { Location: './local/familie/' + url.search }); return res.end(); }
      if (url.pathname === base.slice(0, -1)) { res.writeHead(302, { Location: './familie/' + url.search }); return res.end(); }
      if (!url.pathname.startsWith(base)) { res.writeHead(404); return res.end(); }
      const relative = decodeURIComponent(url.pathname.slice(base.length));
      let file = path.resolve(directory, relative || 'index.html');
      if (!file.startsWith(directory + path.sep) || relative.split(/[\\/]/).some(part => part.startsWith('.'))) { res.writeHead(404); return res.end(); }
      const info = await stat(file);
      if (info.isDirectory()) {
        if (!url.pathname.endsWith('/')) { res.writeHead(302, { Location: './' + url.pathname.split('/').at(-1) + '/' + url.search }); return res.end(); }
        file = path.join(file, 'index.html');
      } else if (!info.isFile()) { res.writeHead(404); return res.end(); }
      if (!(await realpath(file)).startsWith(directory + path.sep) || !types[path.extname(file)]) { res.writeHead(404); return res.end(); }
      const content = await readFile(file);
      res.writeHead(200, { 'Content-Type': types[path.extname(file)], 'Content-Length': content.length, 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch {
      if (!res.headersSent) res.writeHead(404);
      res.end();
    }
  };
  const server = http.createServer(handleRequest(false));
  server.createDirectServer = () => http.createServer(handleRequest(true));
  const reconnect = () => Promise.all(handlers.filter(h => h.reconnect).map(h => h.reconnect()));
  let timer;
  server.once('listening', () => { void reconnect(); timer = setInterval(() => { void reconnect(); }, 15000); timer.unref(); });
  server.once('close', () => { clearInterval(timer); notifications.close();shopping.close(); });
  return server;
}
