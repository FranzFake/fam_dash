import test from 'node:test';
import assert from 'node:assert/strict';
import { createGoogleTilesApi } from './google-tiles-api.mjs';

const key='private-key-only-on-server',token='private-session-only-on-server';
const prefix='/local/familie/api/google/tiles';
async function request(api,path,{headers={},method='GET'}={}){
  const req={method,headers:{host:'127.0.0.1:3145',origin:'http://127.0.0.1:3145',...headers}};
  const res={writeHead(status,headers){this.status=status;this.headers=headers;},end(body){this.raw=body;if(this.headers['Content-Type']?.includes('json'))this.value=JSON.parse(body);}};
  assert.equal(await api(req,res,new URL(prefix+path,'http://127.0.0.1:3145')),true);return res;
}
const session=expiry=>Response.json({session:token,expiry:String(expiry),tileWidth:256,tileHeight:256});

test('Tile sessions are shared by simultaneous requests, reused, refreshed and never sent to browsers',async()=>{
  let clock=1000000,calls=0;
  const api=createGoogleTilesApi({apiKey:key,now:()=>clock,fetchImpl:async(url,options)=>{
    calls++;assert.equal(new URL(url).searchParams.get('key'),key);
    assert.equal(options.method,'POST');assert.deepEqual(JSON.parse(options.body),{mapType:'roadmap',language:'de-DE',region:'DE',imageFormat:'png'});
    await Promise.resolve();return session(clock/1000+3600);
  }});
  const results=await Promise.all([request(api,'/config'),request(api,'/config')]);
  assert.equal(calls,1);
  for(const res of results){assert.equal(res.status,200);assert.deepEqual(res.value,{available:true,tileSize:256,maxZoom:22});assert.doesNotMatch(res.raw,new RegExp(key+'|'+token));}
  await request(api,'/config');assert.equal(calls,1);
  clock+=3600*1000;await request(api,'/config');assert.equal(calls,2);
});

test('Tile and viewport proxies preserve image caching and return only sanitized copyright',async()=>{
  const calls=[];
  const api=createGoogleTilesApi({apiKey:key,now:()=>0,fetchImpl:async(url,options)=>{
    calls.push({url:new URL(url),options});
    if(url.includes('createSession'))return session(3600);
    assert.equal(new URL(url).searchParams.get('session'),token);
    if(url.includes('/viewport'))return Response.json({copyright:'Map data ©2026 Google',secret:token,maxZoomRects:[]});
    if(options.headers['If-None-Match'])return new Response(null,{status:304,headers:{etag:'test-etag','cache-control':'private, max-age=300'}});
    return new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/png','Cache-Control':'private, max-age=300',etag:'test-etag'}});
  }});
  const tile=await request(api,'/12/2100/1300');assert.equal(tile.status,200);assert.deepEqual([...tile.raw],[1,2,3]);
  assert.equal(tile.headers['Cache-Control'],'private, max-age=300');assert.equal(tile.headers.ETag,'test-etag');
  assert.equal(calls[1].url.pathname,'/v1/2dtiles/12/2100/1300');
  const cached=await request(api,'/12/2100/1300',{headers:{'if-none-match':'test-etag'}});assert.equal(cached.status,304);
  const viewport=await request(api,'/viewport?zoom=12&north=53&south=52&east=14&west=13');
  assert.deepEqual(viewport.value,{copyright:'Map data ©2026 Google'});assert.equal(calls.at(-1).url.pathname,'/tile/v1/viewport');
  assert.doesNotMatch(JSON.stringify(tile.headers)+viewport.raw,new RegExp(key+'|'+token));
});

test('Invalid tiles, viewports, methods and origins never trigger upstream requests',async()=>{
  let count=0;
  const api=createGoogleTilesApi({apiKey:key,fetchImpl:async()=>{count++;throw Error('should not call');}});
  for(const path of ['/23/0/0','/0/1/0','/12/0/4096','/viewport?zoom=1&north=90&south=0&east=0&west=0','/viewport?zoom=1&north=0&south=1&east=0&west=0','/viewport?zoom=&north=53&south=52&east=14&west=13'])assert.equal((await request(api,path)).status,400);
  for(const headers of [{host:'evil.example'},{origin:'https://foreign.example'},{'sec-fetch-site':'cross-site'},{'sec-fetch-site':'same-site'}])assert.equal((await request(api,'/config',{headers})).status,403);
  assert.equal((await request(api,'/config',{method:'POST'})).status,405);assert.equal((await request(api,'/unknown')).status,404);assert.equal(count,0);
  assert.equal(await api({}, {},new URL('http://localhost/unrelated')),false);
});

test('Missing configuration and malformed upstream responses never expose credentials or tokens',async()=>{
  const missing=createGoogleTilesApi({apiKey:''});assert.equal((await request(missing,'/config')).status,503);
  for(const upstream of [()=>new Response(key+token,{status:403}),()=>Response.json({session:token,expiry:9999999999,tileWidth:512,tileHeight:256}),()=>{throw Error(key+token);}]){
    const result=await request(createGoogleTilesApi({apiKey:key,fetchImpl:upstream}),'/config');
    assert.equal(result.status,502);assert.doesNotMatch(result.raw,new RegExp(key+'|'+token));
  }
  const api=createGoogleTilesApi({apiKey:key,now:()=>0,fetchImpl:async url=>url.includes('createSession')?session(3600):new Response('<script>'+key,{headers:{'content-type':'text/html'}})});
  const result=await request(api,'/1/0/0');assert.equal(result.status,502);assert.doesNotMatch(result.raw,new RegExp(key+'|'+token+'|<script>'));
});
