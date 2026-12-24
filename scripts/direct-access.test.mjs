import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,realpath} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHaServer,addonOptions} from './ha-server.mjs';
import {createDirectAccess} from './direct-access.mjs';
import {openConnectionStore} from './connection-store.mjs';
import http from 'node:http';

const parent=fileURLToPath(new URL('../.local/',import.meta.url)),password='test-device-access';
const ingressHeaders={'x-forwarded-prefix':'/api/hassio_ingress/direct-test','x-forwarded-host':'ha.example','x-forwarded-proto':'http'};
function memoryStore() {const values=new Map();return {get:key=>structuredClone(values.get(key)||null),async set(key,value){values.set(key,structuredClone(value));}};}
const close=async server=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));};
async function fixture(callback) {
  await mkdir(parent,{recursive:true});const directory=await mkdtemp(path.join(parent,'direct-test-'));
  try {await mkdir(path.join(directory,'dist'));await writeFile(path.join(directory,'dist/index.html'),'<title>Testdashboard</title>');await callback(directory);}
  finally {const checked=await realpath(directory);assert.equal(path.dirname(checked),await realpath(parent));assert.ok(path.basename(checked).startsWith('direct-test-'));await rm(checked,{recursive:true});}
}
async function servers(directory,{store=memoryStore(),access=password,options={}}={}) {
  const ingress=await createHaServer({root:path.join(directory,'dist'),connectionStore:store,supervisorIp:'127.0.0.1',supervisorToken:'',options:{direct_access_password:access,...options},fetchImpl:()=>{throw Error('Unexpected provider');}});
  const direct=ingress.createDirectServer();
  await new Promise(resolve=>ingress.listen(0,'127.0.0.1',resolve));await new Promise(resolve=>direct.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+direct.address().port,haOrigin='http://127.0.0.1:'+ingress.address().port;
  let cookie='';
  const request=(route,init={})=>fetch(origin+route,{redirect:'manual',...init,headers:{...(cookie?{cookie}:{}),...init.headers}});
  return {request,origin,haOrigin,setCookie(value){cookie=value;},async login(value=password,next='/local/familie/') {
    const result=await request('/login',{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({password:value,next})});
    if(result.headers.get('set-cookie')) cookie=result.headers.get('set-cookie').split(';')[0];
    return result;
  },get cookie(){return cookie;},async close(){await close(direct);await close(ingress);}};
}

function browserRequest(h, route, { headers = {}, method = 'GET', body } = {}) {
  return new Promise((resolve,reject)=>{
    const request=http.request(h.origin+route,{method,headers:{...headers,...(body===undefined?{}:{'content-length':Buffer.byteLength(body)})}},response=>{
      const chunks=[];response.on('data',chunk=>chunks.push(chunk));
      response.on('end',()=>resolve({status:response.statusCode,headers:response.headers,body:Buffer.concat(chunks).toString('utf8')}));
      response.on('error',reject);
    });
    request.on('error',reject);request.end(body);
  });
}

test('direct listener requires its own login, ignores forged ingress headers and shares app state with authenticated ingress',()=>fixture(async directory=>{
  const h=await servers(directory);
  try {
    assert.equal((await h.request('/local/familie/',{headers:ingressHeaders})).status,303);
    // fetch() replaces sec-fetch-mode with "cors"; use a raw browser request.
    const linked=await new Promise((resolve,reject)=>{http.get(h.origin+'/',{headers:{'sec-fetch-site':'same-site','sec-fetch-mode':'navigate','sec-fetch-dest':'document'}},response=>{response.resume();resolve(response.statusCode);}).on('error',reject);});
    assert.equal(linked,303,'A link from Home Assistant can open the direct login page');
    assert.equal((await h.request('/local/familie/api/settings')).status,401);
    const page=await h.request('/login');assert.equal(page.status,200);assert.ok(!(await page.text()).includes(password));
    assert.equal((await h.login('wrong')).status,401);
    const login=await h.login();assert.equal(login.status,303);assert.match(login.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);assert.match(login.headers.get('set-cookie'),/Max-Age=7776000/);
    assert.match(login.headers.get('set-cookie'),/Path=\/local\/familie\/;/);
    assert.equal((await h.request('/local/familie/')).status,200);
    assert.equal((await h.request('/local/familie/api/settings',{method:'POST',headers:{origin:h.origin,'content-type':'application/json'},body:JSON.stringify({revision:0,values:{hourHeight:101}})})).status,200);
    const values=await (await fetch(h.haOrigin+'/local/familie/api/settings',{headers:ingressHeaders})).json();assert.equal(values.values.hourHeight,101);
    const foreign=await h.request('/local/familie/api/settings',{method:'POST',headers:{origin:'http://other.example','content-type':'application/json'},body:'{}'});assert.equal(foreign.status,403);
    assert.equal((await h.request('/local/familie/',{headers:{'sec-fetch-site':'same-site'}})).status,403);
    assert.equal((await h.request('/local/familie/.env')).status,404);
    assert.equal((await fetch(h.haOrigin+'/local/familie/',{headers:{cookie:h.cookie}})).status,403,'A direct cookie cannot bypass ingress authentication');
    const safe=await h.login(password,'//other.example/');assert.equal(safe.headers.get('location'),'/local/familie/');
  } finally {await h.close();}
}));

test('direct device sessions survive an encrypted store reopen and changing the access password revokes them',()=>fixture(async directory=>{
  const storage=path.join(directory,'connections');let h;
  try {
    h=await servers(directory,{store:await openConnectionStore(storage)});await h.login();const cookie=h.cookie;await h.close();h=null;
    h=await servers(directory,{store:await openConnectionStore(storage)});h.setCookie(cookie);assert.equal((await h.request('/local/familie/api/display/status')).status,200);await h.close();h=null;
    h=await servers(directory,{store:await openConnectionStore(storage),access:'different-test-password'});h.setCookie(cookie);assert.equal((await h.request('/local/familie/api/display/status')).status,401);
  } finally {if(h)await h.close();}
}));

const publicOrigin = 'https://family.example.test', publicHost = 'family.example.test';
const lanHost = '192.0.2.10:8098', lanOrigin = 'http://' + lanHost;
const externalOptions = { direct_access_https_origin: publicOrigin };
const rewrittenHostOptions = { ...externalOptions, direct_access_trusted_proxy_ip: '::ffff:127.0.0.1', direct_access_proxy_host: lanHost };
const cfHeaders = { 'x-forwarded-proto': 'https' };
const loginBody = new URLSearchParams({password,next:'/local/familie/?tab=shopping'}).toString();
const form = { 'content-type':'application/x-www-form-urlencoded' };
const browserPost = (h,headers) => browserRequest(h,'/login',{method:'POST',headers:{...form,...headers},body:loginBody});

test('the login form opens without an HTTPS origin configured, but explains why the HTTPS POST is refused',()=>fixture(async directory=>{
  const h=await servers(directory);
  try {
    assert.equal((await browserRequest(h,'/login',{headers:{host:publicHost}})).status,200);
    const result=await browserPost(h,{host:publicHost,origin:publicOrigin,...cfHeaders,'x-forwarded-host':publicHost});
    assert.equal(result.status,403);
    assert.equal(result.headers['set-cookie'],undefined);
    assert.match(result.body,/Anfrage abgelehnt\./);
    assert.match(result.body,/<form/);
  } finally {await h.close();}
}));

test('the same add-on accepts LAN and Cloudflare login, writes and persistent cookies on both hosts',()=>fixture(async directory=>{
  const storage=path.join(directory,'connections'), cases=[
    { host:lanHost, origin:lanOrigin, forwarding:{}, secure:false },
    { host:publicHost, origin:publicOrigin, forwarding:cfHeaders, secure:true },
    { host:lanHost, origin:publicOrigin, forwarding:cfHeaders, secure:true },
    { host:lanHost, origin:publicOrigin, forwarding:{...cfHeaders,'x-forwarded-host':publicHost}, secure:true }
  ];
  const cookies=[];
  let h=await servers(directory,{options:rewrittenHostOptions,store:await openConnectionStore(storage)});
  try {
    for (const {host,origin,forwarding,secure} of cases) {
      const headers={host,...forwarding};
      const login=await browserPost(h,{...headers,origin,referer:origin+'/login','sec-fetch-site':'same-origin'});
      assert.equal(login.status,303);
      assert.equal(login.headers.location,'/local/familie/?tab=shopping');
      const setCookie=login.headers['set-cookie'][0];
      assert.match(setCookie,/HttpOnly; SameSite=Strict; Path=\/local\/familie\/; Max-Age=7776000/);
      assert.equal(/; Secure(?:;|$)/.test(setCookie),secure);
      assert.doesNotMatch(setCookie,/;\s*Domain=/i);
      const cookie=setCookie.split(';')[0];
      cookies.push({ ...headers,cookie });
      const settings=await browserRequest(h,'/local/familie/api/settings',{headers:{...headers,cookie}});
      assert.equal(settings.status,200);
      const write=await browserRequest(h,'/local/familie/api/settings',{
        method:'POST',headers:{...headers,cookie,origin,referer:origin+'/local/familie/','content-type':'application/json'},
        body:JSON.stringify({revision:JSON.parse(settings.body).revision,values:{hourHeight:101}})
      });
      assert.equal(write.status,200);
    }
    await h.close();h=null;
    h=await servers(directory,{options:rewrittenHostOptions,store:await openConnectionStore(storage)});
    for (const headers of cookies) {
      assert.equal((await browserRequest(h,'/local/familie/',{headers})).status,200);
      assert.equal(JSON.parse((await browserRequest(h,'/local/familie/api/settings',{headers})).body).values.hourHeight,101);
    }
    const authenticatedExternal=cookies[1];
    for (const headers of [{origin:publicOrigin,referer:'https://other.example.test/'},{origin:'http://'+publicHost},{referer:publicOrigin+'/'}]) {
      const result=await browserRequest(h,'/local/familie/api/settings',{method:'POST',
        headers:{...authenticatedExternal,'content-type':'application/json',...headers},body:'{}'});
      assert.equal(result.status,403);
    }
  } finally {if(h)await h.close();}
}));

test('rewritten Host accepts only the configured proxy peer, upstream Host, HTTPS and external origin',()=>fixture(async directory=>{
  for (const trusted of [true,false]) {
    const h=await servers(directory,{options:{...rewrittenHostOptions,...(!trusted?{direct_access_trusted_proxy_ip:'192.0.2.77'}:{})}});
    try {
      const baseline={host:lanHost,origin:publicOrigin,...cfHeaders,'x-forwarded-host':publicHost};
      assert.equal((await browserPost(h,baseline)).status,trusted?303:403);
      for (const change of [
        {host:'upstream.example.test:8098'}, {host:lanHost+', other.example.test'},
        {'x-forwarded-proto':'https, http'}, {'x-forwarded-proto':'http'}, {'x-forwarded-proto':undefined},
        {'x-forwarded-host':'other.example.test'}, {'x-forwarded-host':publicHost+', other.example.test'},
        {origin:'https://other.example.test'}, {origin:'null'}, {origin:undefined,referer:publicOrigin+'/login'},
        {referer:'https://other.example.test/login'}, {'sec-fetch-site':'cross-site'}, {'content-type':'application/json'}
      ]) {
        const headers=Object.fromEntries(Object.entries({...baseline,...change}).filter(([,value])=>value!==undefined));
        // Finish merging here so a missing Origin or protocol stays missing.
        const result=await browserPost(h,headers);
        assert.equal(result.status,403);
        assert.equal(result.headers['set-cookie'],undefined);
      }
      const direct=await browserPost(h,{host:lanHost,origin:lanOrigin});
      assert.equal(direct.status,303);
      assert.doesNotMatch(direct.headers['set-cookie'][0],/; Secure/);
    } finally {await h.close();}
  }
}));

test('HTTPS origin and proxy options reject credentials, paths, ranges and incomplete proxy configuration',()=>{
  assert.equal(addonOptions({direct_access_https_origin:'https://Family.example.test:443/'}).direct_access_https_origin,publicOrigin);
  for (const value of [null,7,'http://family.example.test','https://family.example.test/path','https://user@family.example.test','https://family.example.test?x','https://family.example.test#','https://family.example.test\n']) {
    assert.throws(()=>addonOptions({direct_access_https_origin:value}),/HTTPS-Ursprung/);
  }
  for (const extra of [{direct_access_trusted_proxy_ip:'127.0.0.1'},{direct_access_proxy_host:lanHost},
    {direct_access_trusted_proxy_ip:'127.0.0.0/8',direct_access_proxy_host:lanHost},
    {direct_access_trusted_proxy_ip:'127.0.0.1',direct_access_proxy_host:'http://upstream.example.test'}]) {
    assert.throws(()=>addonOptions({...externalOptions,...extra}),/Host-Override/);
  }
});

test('direct login is rate limited across server recreation; session expiry and missing access config fail closed',async()=>{
  const store=memoryStore();let time=100000,server;
  async function start(){const gate=createDirectAccess({password,connectionStore:store,now:()=>time});server=http.createServer(async(req,res)=>{if(await gate(req,res))return;res.end('ok');});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));return 'http://127.0.0.1:'+server.address().port;}
  try {
    let origin=await start();
    const login=value=>fetch(origin+'/login',{redirect:'manual',method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({password:value})});
    for(let i=0;i<5;i++)assert.equal((await login('incorrect')).status,401);
    await close(server);origin=await start();assert.equal((await login(password)).status,429);time+=60001;
    const result=await login(password);assert.equal(result.status,303);const cookie=result.headers.get('set-cookie').split(';')[0];
    time+=91*86400000;assert.equal((await fetch(origin+'/local/familie/api/settings',{headers:{cookie}})).status,401);
    assert.equal((await fetch(origin+'/login',{method:'POST',headers:{origin:'https://foreign.example','content-type':'application/x-www-form-urlencoded'},body:'password=x'})).status,403);
  } finally {if(server?.listening)await close(server);}
  await fixture(async directory=>{const h=await servers(directory,{access:''});try{assert.equal((await h.request('/')).status,503);}finally{await h.close();}});
  assert.throws(()=>addonOptions({direct_access_password:4}));assert.throws(()=>addonOptions({direct_access_password:'x\ny'}));
});
