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
async function servers(directory,{store=memoryStore(),access=password}={}) {
  const ingress=await createHaServer({root:path.join(directory,'dist'),connectionStore:store,supervisorIp:'127.0.0.1',supervisorToken:'',options:{direct_access_password:access},fetchImpl:()=>{throw Error('Unexpected provider');}});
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
