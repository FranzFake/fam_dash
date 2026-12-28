import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createWebUntisApi } from './webuntis-api.mjs';
import { createICloudApi } from './icloud-api.mjs';
import { createGoogleRoutesApi } from './google-routes-api.mjs';
import { createGoogleTilesApi } from './google-tiles-api.mjs';
import { loadServerEnvironment } from './server-secrets.mjs';
import { createAppSettingsApi } from './app-settings-api.mjs';
import { createOrganizerApi } from './organizer-api.mjs';
import { createWasteApi } from './waste-api.mjs';
import { createDisplayControlApi } from './display-control-api.mjs';
import { openConnectionStore } from './connection-store.mjs';
import { createPhotoNotifications } from './photo-notifications.mjs';
import { createCalendarSubscriptionsApi } from './calendar-subscriptions-api.mjs';
import { createCamerasApi } from './cameras-api.mjs';
import { withDashboardVersion } from './dashboard-version.mjs';
import { createHaShoppingApi } from './ha-shopping-api.mjs';
import { createAlexaRadioApi } from './alexa-radio-api.mjs';
import { createMobileApi } from './mobile-api.mjs';

try { loadServerEnvironment(); }
catch (error) { console.error(error.message); process.exit(1); }

const root = path.resolve(fileURLToPath(new URL('../mockups/', import.meta.url)));
const base = '/local/familie/';
const port = Number(process.env.FAMILY_PORT || 3145);
const instance = randomUUID();
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const connectionStore = await openConnectionStore(fileURLToPath(new URL('../.local/app-settings/', import.meta.url)));
const icloud = createICloudApi({connectionStore});
const googleRoutes = createGoogleRoutesApi();
const googleTiles = createGoogleTilesApi();
const appSettings = createAppSettingsApi({connectionStore});
const organizer = createOrganizerApi({connectionStore});
const webuntis = createWebUntisApi({connectionStore, authorizeSettings: organizer.authorizeSettings});
const subscriptions = createCalendarSubscriptionsApi({ connectionStore, authorizeSettings: organizer.authorizeSettings });
const display = createDisplayControlApi({connectionStore,authorizeSettings:organizer.authorizeSettings,revokeSettings:organizer.revokeSettings});
const shopping = createHaShoppingApi({connectionStore,authorizeSettings:organizer.authorizeSettings,isLocked:display.isLocked});
const mobile = createMobileApi({organizer,settings:appSettings,shopping});
const radio = createAlexaRadioApi({connectionStore,authorizeSettings:organizer.authorizeSettings,isLocked:display.isLocked});
const cameras = createCamerasApi({connectionStore,authorizeSettings:organizer.authorizeSettings,isLocked:display.isLocked});
const notifications = createPhotoNotifications({connectionStore,authorizeSettings:organizer.authorizeSettings,isLocked:display.isLocked});
const waste = createWasteApi({connectionStore,authorizeSettings:organizer.authorizeSettings,calendar:icloud});
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (await notifications.accept(req,res,url)) return;
    if (await mobile(req,res,url)) return;
    if (display.guard(req,res,url)) return;
    if (req.method === 'GET' && url.pathname === base + 'api/runtime') {
      const build = await readFile(path.resolve(root,'../dist/build-info.json'),'utf8').then(raw=>JSON.parse(raw).build).catch(()=>'development');
      res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
      return res.end(JSON.stringify({instance,build}));
    }
    if (await display(req,res,url)) return;
    if (await notifications(req,res,url)) return;
    if (await cameras(req,res,url)) return;
    if (await appSettings(req, res, url)) return;
    if (await organizer(req, res, url)) return;
    if (await shopping(req, res, url)) return;
    if (await radio(req, res, url)) return;
    if (await subscriptions(req, res, url)) return;
    if (await waste(req, res, url)) return;
    if (await webuntis(req, res, url)) return;
    if (await icloud(req, res, url)) return;
    if (await googleTiles(req, res, url)) return;
    if (await googleRoutes(req, res, url)) return;
    if (url.pathname === '/' || url.pathname === '/local/familie') {
      res.writeHead(302, { Location: base });
      return res.end();
    }
    if (!url.pathname.startsWith(base)) { res.writeHead(404); return res.end('Nicht gefunden'); }
    let file = path.resolve(root, decodeURIComponent(url.pathname.slice(base.length)) || 'index.html');
    if (!file.startsWith(root + path.sep) && file !== path.join(root, 'index.html')) { res.writeHead(403); return res.end(); }
    const info = await stat(file);
    if (info.isDirectory()) {
      if (!url.pathname.endsWith('/')) { res.writeHead(302, { Location: url.pathname + '/' + url.search }); return res.end(); }
      file = path.join(file, 'index.html');
    } else if (!info.isFile()) { res.writeHead(404); return res.end(); }
    const extension = path.extname(file);
    const content = extension === '.html' ? withDashboardVersion(await readFile(file, 'utf8')) : await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extension] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(content);
  } catch { res.writeHead(404); res.end('Nicht gefunden'); }
});
let monitorTimer;
const refreshConnections = () => {
  void organizer.reconnect();
  void display.reconnect();
  void icloud.reconnect();
  void webuntis.reconnect();
  void waste.reconnect();
  void subscriptions.reconnect();
};
server.once('listening', () => {
  refreshConnections();
  monitorTimer = setInterval(refreshConnections, 15000);
  monitorTimer.unref();
});
server.once('close',()=>{clearInterval(monitorTimer);notifications.close();});
server.listen(port, '127.0.0.1', () => console.log(`Familien-Dashboard: http://127.0.0.1:${port}${base}`));
