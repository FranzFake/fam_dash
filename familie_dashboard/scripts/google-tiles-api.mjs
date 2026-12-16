// Google keys and tile-session tokens stay entirely on the server.
const PREFIX = '/local/familie/api/google/tiles';
class TileError extends Error { constructor(message,status=502){super(message);this.status=status;} }
export function createGoogleTilesApi({apiKey=process.env.FAMILY_GOOGLE_TILES_KEY || process.env.FAMILY_GOOGLE_MAPS_KEY || process.env.FAMILY_GOOGLE_ROUTES_KEY || '',fetchImpl=globalThis.fetch,now=Date.now}={}) {
  let session, pending, active=0;
  const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
  async function upstream(path,params={},options={}) {
    let response;
    try {response=await fetchImpl('https://tile.googleapis.com/'+path+'?'+new URLSearchParams({...params,key:apiKey}),{...options,signal:AbortSignal.timeout(15000),redirect:'error'});}
    catch {throw new TileError('Google-Karte momentan nicht erreichbar.');}
    if(!response.ok&&response.status!==304)throw new TileError(response.status===429?'Google-Kartenlimit erreicht. Bitte später erneut versuchen.':[401,403].includes(response.status)?'Map Tiles API auf dem Server freigeben und Schlüsselbeschränkungen prüfen.':'Google-Kartendaten konnten nicht geladen werden.',response.status===429?429:502);
    return response;
  }
  async function getSession() {
    if(!apiKey)throw new TileError('Map Tiles API ist auf dem Server noch nicht eingerichtet.',503);
    if(session&&session.expiry*1000>now()+60000)return session;
    if(!pending)pending=(async()=>{
      const response=await upstream('v1/createSession',{}, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mapType:'roadmap',language:'de-DE',region:'DE',imageFormat:'png'})});
      const value=await response.json();
      if(typeof value.session!=='string'||!value.session||!Number.isFinite(Number(value.expiry))||Number(value.expiry)*1000<=now()||value.tileWidth!==256||value.tileHeight!==256)throw new TileError('Google hat keine gültige Kartensitzung geliefert.');
      session={session:value.session,expiry:Number(value.expiry)};return session;
    })().finally(()=>{pending=null;});
    return pending;
  }
  return async function handle(req,res,url) {
    if(url.pathname!==PREFIX&&!url.pathname.startsWith(PREFIX+'/'))return false;
    if(!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')||['cross-site','same-site'].includes(req.headers['sec-fetch-site'])||(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)){send(res,403,{error:'Anfrage aus fremdem Ursprung abgelehnt.'});return true;}
    if(req.method!=='GET'){send(res,405,{error:'Nur GET erlaubt.'});return true;}
    try {
      const path=url.pathname.slice(PREFIX.length), tile=path.match(/^\/(\d{1,2})\/(\d{1,8})\/(\d{1,8})$/);
      if(path==='/config'){await getSession();send(res,200,{available:true,tileSize:256,maxZoom:22});return true;}
      let params,endpoint;
      if(tile){
        const [z,x,y]=tile.slice(1).map(Number);
        if(z>22||x>=2**z||y>=2**z)throw new TileError('Ungültige Kartenkoordinaten.',400);
        endpoint=`v1/2dtiles/${z}/${x}/${y}`;params={};
      }else if(path==='/viewport'){
        params=Object.fromEntries(['zoom','north','south','east','west'].map(name=>[name,url.searchParams.get(name)]));
        const n=Object.fromEntries(Object.entries(params).map(([key,value])=>[key,value===null||value.trim()===''?NaN:Number(value)]));
        if(!Number.isInteger(n.zoom)||n.zoom<0||n.zoom>22||!Object.values(n).every(Number.isFinite)||n.north>85.052||n.south< -85.052||n.north<n.south||Math.abs(n.east)>180||Math.abs(n.west)>180)throw new TileError('Ungültiger Kartenausschnitt.',400);
        endpoint='tile/v1/viewport';
      }else {send(res,404,{error:'Kartenendpunkt nicht gefunden.'});return true;}
      const current=await getSession();
      if(active>=64)throw new TileError('Bitte Karte erneut laden.',429);
      active++;
      try {
        const headers={};if(tile&&req.headers['if-none-match'])headers['If-None-Match']=String(req.headers['if-none-match']).slice(0,256);
        const response=await upstream(endpoint,{...params,session:current.session},{headers});
        if(!tile){
          const value=await response.json();
          if(typeof value.copyright!=='string'||!value.copyright.trim())throw new TileError('Google-Kartenhinweise konnten nicht geladen werden.');
          send(res,200,{copyright:value.copyright.slice(0,4000)});return true;
        }
        const cacheHeaders={'Cache-Control':response.headers.get('cache-control') || 'no-store','X-Content-Type-Options':'nosniff'};
        if(response.headers.get('etag'))cacheHeaders.ETag=response.headers.get('etag');
        if(response.status===304){res.writeHead(304,cacheHeaders);res.end();return true;}
        const type=response.headers.get('content-type') || '';
        if(!/^image\/(png|jpeg|webp)(;|$)/i.test(type))throw new TileError('Google hat keine gültige Kartenkachel geliefert.');
        const bytes=Buffer.from(await response.arrayBuffer());
        if(bytes.length>2*1024*1024)throw new TileError('Google-Kartenkachel ist zu groß.');
        res.writeHead(200,{...cacheHeaders,'Content-Type':type});res.end(bytes);
      }finally{active--;}
    }catch(error){send(res,error instanceof TileError?error.status:502,{error:error instanceof TileError?error.message:'Google-Karte momentan nicht verfügbar.'});}
    return true;
  };
}
