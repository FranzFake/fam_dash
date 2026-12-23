import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';

const COOKIE = 'family_dashboard_access', TTL = 90 * 86400000;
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

// A separate listener: no forwarded Ingress headers are trusted on the LAN port.
// Browser access is remembered with an opaque HttpOnly cookie; credentials and
// persistent sessions remain in the encrypted add-on data directory.
export function createDirectAccess({password = '',httpsOrigin = '',connectionStore,now = Date.now} = {}) {
  let queue = Promise.resolve();
  const externalHost = httpsOrigin ? new URL(httpsOrigin).host : '';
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
    const browserNavigation = ['GET','HEAD'].includes(req.method) && req.headers['sec-fetch-mode'] === 'navigate' && req.headers['sec-fetch-dest'] === 'document' && !req.url.startsWith('/local/familie/api/');
    if (['cross-site','same-site'].includes(req.headers['sec-fetch-site']) && !browserNavigation) return reply(403,'Bitte das Dashboard direkt öffnen.');
    try {
      const url = new URL(req.url,'http://localhost');
      const external = Boolean(externalHost && req.headers.host?.toLowerCase() === externalHost);
      const expectedOrigin = external ? httpsOrigin : 'http://' + req.headers.host;
      if (url.pathname === '/' && ['GET','HEAD'].includes(req.method)) return redirect('/local/familie/'+url.search);
      if (url.pathname === '/login') {
        if (req.method === 'GET' || req.method === 'HEAD') {
          if (authenticated(req)) return redirect(nextPath(url.searchParams.get('next')));
          return reply(200,loginPage(nextPath(url.searchParams.get('next'))),'text/html; charset=utf-8');
        }
        if (req.method !== 'POST') return reply(405,'Methode nicht erlaubt.');
        if (req.headers.origin !== expectedOrigin || !/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type'] || '')) return reply(403,'Anfrage abgelehnt.');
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
          res.setHeader('Set-Cookie',`${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/local/familie/; Max-Age=${TTL/1000}${external ? '; Secure' : ''}`);
          return redirect(next);
        });
      }
      if (!authenticated(req)) {
        if (url.pathname.includes('/api/')) return reply(401,JSON.stringify({error:'Direktzugriff erneut anmelden.',directLoginRequired:true}),'application/json; charset=utf-8');
        if (!['GET','HEAD'].includes(req.method)) return reply(401,'Bitte anmelden.');
        return redirect('/login?next='+encodeURIComponent(nextPath(req.url)));
      }
      if (!['GET','HEAD'].includes(req.method) && req.headers.origin !== expectedOrigin) return reply(403,'Anfrage aus fremdem Ursprung abgelehnt.');
      return false;
    } catch {return reply(503,'Direktzugriff konnte nicht geprüft werden. App-Speicher prüfen.');}
  };
}
