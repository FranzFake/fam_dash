import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeApps,nativeApp,androidAppIntent,launchNativeApp,fullyBridge} from '../mockups/klar-varianten/assets/data/native-apps.js';

test('App launching uses only the fixed catalog, explicit Android launcher intent and no web navigation fallback',()=>{
  assert.equal(nativeApps.length,1);
  assert.equal(nativeApp('cookidoo').packageName,'com.vorwerk.cookidoo');
  const intent=androidAppIntent('cookidoo');
  assert.equal(intent,'intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=com.vorwerk.cookidoo;end');
  assert.deepEqual(launchNativeApp('cookidoo',{android:true}),{method:'intent',url:intent});
  assert.deepEqual(launchNativeApp('cookidoo'),{method:'unsupported'});
  for(const id of ['other','com.other.app','intent:#Intent;package=other;end','__proto__']) {
    assert.throws(()=>launchNativeApp(id,{android:true}));assert.throws(()=>androidAppIntent(id));
  }
});

test('Fully bridge preserves its native receiver and dispatches exactly one package launch; errors cannot masquerade as success',()=>{
  const calls=[],bridge={startApplication(packageName){assert.equal(this,bridge);calls.push(packageName);}};
  assert.deepEqual(launchNativeApp('cookidoo',{bridge,android:true}),{method:'fully'});
  assert.deepEqual(calls,['com.vorwerk.cookidoo']);
  for(const startApplication of [()=>false,()=>{throw Error('Raw device error');}]) {
    assert.throws(()=>launchNativeApp('cookidoo',{bridge:{startApplication},android:true}),error=>error.message.includes('Cookidoo konnte nicht gestartet werden')&&!error.message.includes('Raw device error'));
  }
});

test('App page finds the native bridge in same-origin dashboard hosts and tolerates blocked cross-origin parents',()=>{
  const bridge={startApplication(){}};
  assert.equal(fullyBridge({fully:bridge}),bridge);
  assert.equal(fullyBridge({parent:{fully:bridge}}),bridge);
  const parent={};Object.defineProperty(parent,'fully',{get(){throw Error('Cross origin');}});
  assert.equal(fullyBridge({parent,top:{fully:bridge}}),bridge);
  assert.equal(fullyBridge({parent}),null);
});
