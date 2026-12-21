import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardPage} from '../mockups/klar-varianten/assets/page-navigation.js';

test('persistent dashboard keeps direct and ingress routes inside its own app directory',()=>{
  for(const root of ['https://home.example:8098/local/familie/','https://home.example/api/hassio_ingress/test-session/local/familie/']) {
    const base=root+'klar-varianten/assets/page-navigation.js';
    for(const page of ['index.html','stundenplaene.html','notizen.html','aufgaben.html','belohnungen.html','einkauf.html','apps.html','einstellungen.html','unterwegs.html','fahrt.html']) assert.equal(dashboardPage('./'+page+'?a=1#section',base)?.href,root+'klar-varianten/'+page+'?a=1#section');
    assert.equal(dashboardPage('./',base)?.href,root+'klar-varianten/index.html');
    for(const target of ['https://foreign.example/notizen.html','//foreign.example/notizen.html','../index.html','/local/familie/secret.html','javascript:alert(1)','./dashboard.html','./missing.html']) assert.equal(dashboardPage(target,base),null,target);
  }
});
