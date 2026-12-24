import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

const COOKIE = 'family_dashboard_access', TTL = 90 * 86400000;
const safeMethod = method => method === 'GET' || method === 'HEAD';
const formType = /^application\/x-www-form-urlencoded(?:;|$)/i;
const authorityPattern = /^(?:[a-z0-9][a-z0-9.-]*|\[[a-f0-9:.]+\])(?::\d{1,5})?$/i;

function hostOrigin(authority, scheme) {
  if (typeof authority !== 'string' || authority.trim() !== authority || !authorityPattern.test(authority)) return '';
  try { return new URL(scheme + '://' + authority).origin; }
  catch { return ''; }
}

function peerIp(value) {
  if (typeof value !== 'string') return '';
  const family = isIP(value);
  if (family === 4) return value;
  if (family !== 6 || value.includes('%')) return '';
  const host = new URL('http://[' + value + ']').hostname;
  const mapped = /^\[::ffff:([a-f0-9]+):([a-f0-9]+)\]$/.exec(host);
  if (!mapped) return host;
  return mapped.slice(1).flatMap(part => {
    const word = Number.parseInt(part, 16);
    return [word >> 8, word & 255];
  }).join('.');
}

export function directAccessNetworkOptions({ direct_access_https_origin: origin, direct_access_trusted_proxy_ip: proxyIp, direct_access_proxy_host: proxyHost }) {
  const options = {};
  if (origin !== undefined && origin !== '') {
    if (typeof origin !== 'string' || !origin.startsWith('https://')) throw Error('Externe Dashboard-Adresse als HTTPS-Ursprung ohne Pfad eintragen.');
    const canonical = hostOrigin(origin.slice(8).replace(/\/$/, ''), 'https');
    if (!canonical) throw Error('Externe Dashboard-Adresse als HTTPS-Ursprung ohne Pfad eintragen.');
    options.direct_access_https_origin = canonical;
  }
  if (![proxyIp, proxyHost].every(value => value === undefined || value === '')) {
    if (!options.direct_access_https_origin || !peerIp(proxyIp) || !hostOrigin(proxyHost, 'http')) {
      throw Error('Für einen Host-Override den externen HTTPS-Ursprung, eine einzelne Proxy-IP und den internen Ziel-Host eintragen.');
    }
    Object.assign(options, { direct_access_trusted_proxy_ip: proxyIp, direct_access_proxy_host: proxyHost });
  }
  return options;
}

function requestOrigin(req, { httpsOrigin, trustedPeer, upstreamOrigin }) {
  const { host, 'x-forwarded-proto': forwardedProto, 'x-forwarded-host': forwardedHost } = req.headers;
  const localOrigin = hostOrigin(host, 'http');
  if (!localOrigin) return '';
  // A Host preserved by the tunnel identifies the configured HTTPS origin without forwarding headers.
  if (httpsOrigin && hostOrigin(host, 'https') === httpsOrigin) return httpsOrigin;
  // Only the immediate, explicitly configured peer can attest to HTTPS for a rewritten Host.
  if (httpsOrigin && trustedPeer && localOrigin === upstreamOrigin && peerIp(req.socket?.remoteAddress) === trustedPeer &&
      (forwardedProto !== undefined || forwardedHost !== undefined)) {
    if (forwardedProto !== 'https' || (forwardedHost !== undefined && hostOrigin(forwardedHost, 'https') !== httpsOrigin)) return '';
    return httpsOrigin;
  }
  return localOrigin;
}

function sameOrigin(req, expectedOrigin) {
  if (req.headers.origin !== expectedOrigin) return false;
  const referer = req.headers.referer;
  if (referer === undefined) return true; // A privacy policy may omit it. Origin is still required.
  try { return new URL(referer).origin === expectedOrigin; }
  catch { return false; }
}

const digest = value => createHash('sha256').update(value).digest('hex');
const equal = (a,b) => timingSafeEqual(Buffer.from(digest(a),'hex'),Buffer.from(digest(b),'hex'));
const nextPath = value => {
  try {const url = new URL(value,'http://localhost');return url.origin === 'http://localhost' && url.pathname.startsWith('/local/familie/') ? url.pathname + url.search + url.hash : '/local/familie/';}
  catch {return '/local/familie/';}
};
const escape = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function loginPage(next,error = '') {
  return `<!doctype html><html lang="de" style="background:#10151e;color:#dbe3ef;color-scheme:dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dashboard öffnen</title><link rel="icon" href="data:,"><style>*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;font:17px system-ui;background:inherit}form{width:min(380px,90vw);padding:28px;border:1px solid #3c4654;border-radius:20px;background:#1c2532}h1{font-size:24px}p{color:#b4bdcc;line-height:1.5}label{display:grid;gap:10px}input,button{font:inherit;padding:16px;border-radius:12px;border:1px solid #536074;min-height:56px;width:100%;margin-top:8px}input{background:#10151e;color:#fff}button{background:#c6d8f1;color:#152337;font-weight:600}p[role]{color:#ffafb5}</style></head><body><form method="post" action="/login"><h1>Familien-Dashboard</h1><p>Dieses Gerät einmal anmelden. Die Anmeldung bleibt nach einem Neustart erhalten.</p>${error ? `<p role="alert">${escape(error)}</p>` : ''}<input type="hidden" name="next" value="${escape(next)}"><label>Zugangskennwort<input name="password" type="password" required autocomplete="current-password" maxlength="256"></label><button>Dashboard öffnen</button></form></body></html>`;
}

// A separate listener: Home Assistant Ingress headers never grant direct access.
// Browser access is remembered with an opaque HttpOnly cookie; credentials and
// persistent sessions remain in the encrypted add-on data directory.
export function createDirectAccess({password = '',httpsOrigin = '',proxyIp = '',proxyHost = '',connectionStore,now = Date.now} = {}) {
  let queue = Promise.resolve();
  const originPolicy = { httpsOrigin, trustedPeer: peerIp(proxyIp), upstreamOrigin: hostOrigin(proxyHost, 'http') };
  const serial = task => {const result=queue.then(task);queue=result.catch(()=>{});return result;};
  const passwordVersion = digest(password);
  const read = () => {
    if (!connectionStore) throw Error('Storage unavailable');
    const stored = connectionStore.get('direct-access');
    return stored?.passwordVersion === passwordVersion ? stored : {passwordVersion,sessions:[],failures:0,blockedUntil:0};
  };
  const tokenFrom = req => (req.headers.cookie || '').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1) || '';
  const authenticated = req => {
    const token=tokenFrom(req);
    return /^[a-f0-9]{64}$/.test(token) && read().sessions.some(s=>s.expires > now() && equal(s.hash,digest(token)));
  };
  return async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Frame-Options','SAMEORIGIN');
    res.setHeader('Content-Security-Policy',"frame-ancestors 'self'");
    const reply = (status,text,type='text/plain; charset=utf-8') => {res.writeHead(status,{'Content-Type':type});res.end(req.method === 'HEAD' ? undefined : text);return true;};
    const redirect = target => {res.writeHead(303,{Location:target});res.end();return true;};
    if (password.length < 8) return reply(503, [
      'Direktzugriff in Home Assistant einrichten:',
      '1. Einstellungen → Apps (früher Add-ons) → Familien-Dashboard → Konfiguration → Optionen öffnen.',
      '2. „Zugangskennwort für den Direktzugriff“ (direct_access_password) mit mindestens acht Zeichen festlegen. Falls das Feld fehlt, die ungenutzten optionalen Optionen einblenden.',
      '3. Speichern, die App Familien-Dashboard neu starten und diese Seite neu laden.'
    ].join('\n'));
    const browserNavigation = safeMethod(req.method) && req.headers['sec-fetch-mode'] === 'navigate' && req.headers['sec-fetch-dest'] === 'document' && !req.url.startsWith('/local/familie/api/');
    if (['cross-site','same-site'].includes(req.headers['sec-fetch-site']) && !browserNavigation) return reply(403,'Bitte das Dashboard direkt öffnen.');
    try {
      const url = new URL(req.url,'http://localhost');
      const expectedOrigin = requestOrigin(req, originPolicy);
      if (!expectedOrigin) return reply(403,'Anfrage abgelehnt: Host oder Proxy-Konfiguration prüfen.');
      if (url.pathname === '/' && safeMethod(req.method)) return redirect('/local/familie/'+url.search);
      if (url.pathname === '/login') {
        if (safeMethod(req.method)) {
          if (authenticated(req)) return redirect(nextPath(url.searchParams.get('next')));
          return reply(200,loginPage(nextPath(url.searchParams.get('next'))),'text/html; charset=utf-8');
        }
        if (req.method !== 'POST') return reply(405,'Methode nicht erlaubt.');
        if (!sameOrigin(req, expectedOrigin) || !formType.test(req.headers['content-type'] || '')) {
          return reply(403,loginPage(nextPath(url.searchParams.get('next')),'Anfrage abgelehnt. Bei Zugriff über HTTPS den externen HTTPS-Ursprung und den Host im Tunnel prüfen.'),'text/html; charset=utf-8');
        }
        const chunks=[];let size=0;
        for await (const chunk of req) {size+=chunk.length;if(size>4096)return reply(413,'Anfrage zu groß.');chunks.push(chunk);}
        const input = new URLSearchParams(Buffer.concat(chunks).toString('utf8')),next=nextPath(input.get('next'));
        return await serial(async()=>{
          const value=read();
          if(value.blockedUntil > now()) return reply(429,loginPage(next,'Zu viele Versuche. Bitte in einer Minute erneut versuchen.'),'text/html; charset=utf-8');
          if (!equal(input.get('password') || '',password)) {
            const failures=(value.blockedUntil ? 0 : value.failures)+1;
            await connectionStore.set('direct-access',{...value,failures,blockedUntil:failures >= 5 ? now()+60000 : 0});
            return reply(401,loginPage(next,'Zugangskennwort stimmt nicht.'),'text/html; charset=utf-8');
          }
          const token=randomBytes(32).toString('hex');
          await connectionStore.set('direct-access',{...value,failures:0,blockedUntil:0,sessions:[...value.sessions.filter(s=>s.expires>now()).slice(-19),{hash:digest(token),expires:now()+TTL}]});
          res.setHeader('Set-Cookie',`${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/local/familie/; Max-Age=${TTL/1000}${expectedOrigin.startsWith('https://') ? '; Secure' : ''}`);
          return redirect(next);
        });
      }
      if (!authenticated(req)) {
        if (url.pathname.includes('/api/')) return reply(401,JSON.stringify({error:'Direktzugriff erneut anmelden.',directLoginRequired:true}),'application/json; charset=utf-8');
        if (!safeMethod(req.method)) return reply(401,'Bitte anmelden.');
        return redirect('/login?next='+encodeURIComponent(nextPath(req.url)));
      }
      if ((!safeMethod(req.method) && !sameOrigin(req, expectedOrigin)) ||
          (safeMethod(req.method) && req.headers.origin !== undefined && req.headers.origin !== expectedOrigin)) return reply(403,'Anfrage aus fremdem Ursprung abgelehnt.');
      return false;
    } catch {return reply(503,'Direktzugriff konnte nicht geprüft werden. App-Speicher prüfen.');}
  };
}
