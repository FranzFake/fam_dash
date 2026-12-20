import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';
import { esc, btn, field } from '../mockups/klar-varianten/assets/ui.js';

const directory = new URL('../mockups/klar-varianten/assets/',import.meta.url);
const editor = (await readFile(new URL('note-editor.js',directory),'utf8')).replace(/^import .*;\r?\n/gm,'').replaceAll('export function','function');
const idSource = (await readFile(new URL('data/record-id.js',directory),'utf8')).replaceAll('export function','function');

// Exercise the shipped submit handler with the crypto surface exposed on local HTTP.
function harness() {
  const listeners = {}, error = {hidden:true,textContent:''};
  const state = {storageWorks:true,stored:null,closed:false,changes:0,html:'',message:'',writes:[]};
  const context = {
    crypto:{getRandomValues:webcrypto.getRandomValues.bind(webcrypto)},
    store:{data:{notes:[]}},
    document:{addEventListener:(name,fn) => { (listeners[name] ||= []).push(fn); }},
    window:{dispatchEvent:() => state.changes++},Event,
    FormData:class { constructor(form) {return new Map(form.values);} },
    esc,btn,field,attentionFields:() => '',attentionModes:[['none'],['signal']],
    dialog:(_title,html) => {state.html = html;state.closed = false;},
    closeDialog:() => {state.closed = true;},toast:message => {state.message = message;}
  };
  context.organizer = {async put(kind,value,version) {
    state.writes.push({kind,value,version});
    if (!state.storageWorks) throw Error('App-Speicher nicht erreichbar.');
    const notes = context.store.data.notes, old = notes.find(n => n.id === value.id);
    if (version !== (old?._version || 0)) throw Object.assign(Error('Eintrag wurde auf anderem Bildschirm geändert.'),{status:409});
    context.store.data.notes = [...notes.filter(n => n.id !== value.id),{...value,_version:version + 1}];
    state.stored = JSON.stringify(context.store.data);state.changes++;
  }};
  vm.createContext(context);
  vm.runInContext(idSource + '\n' + editor + '\ninitNoteEditor();',context);
  const form = {
    dataset:{form:'note',id:'',version:'0'},
    values:[['title','Testnotiz'],['text','Ein erfundener Hinweis.'],['color','yellow'],['attention','none']],
    querySelector:selector => selector === '[type="submit"]' ? {disabled:false} : error
  };
  return {context,state,form,error,
    open:() => vm.runInContext('noteEditor();',context),
    submit:() => Promise.all(listeners.submit.map(fn => fn({target:form,preventDefault(){}})))
  };
}

test('creating and editing notes works over HTTP without crypto.randomUUID and persists one shared record', async () => {
  const h = harness();
  assert.equal(h.context.crypto.randomUUID,undefined);
  h.open();assert.match(h.state.html,/data-note-error hidden/);
  await h.submit();
  assert.equal(h.context.store.data.notes.length,1);
  const id = h.context.store.data.notes[0].id;
  assert.match(id,/^item-[0-9a-f]{32}$/);
  assert.equal(JSON.parse(h.state.stored).notes[0].title,'Testnotiz');
  assert.equal(h.state.closed,true);assert.equal(h.state.changes,1);
  h.form.dataset.id = id;h.form.dataset.version = '1';h.form.values[0][1] = 'Bearbeitete Testnotiz';
  await h.submit();
  const restored = JSON.parse(h.state.stored).notes;
  assert.equal(restored.length,1);assert.equal(restored[0].id,id);
  assert.equal(restored[0].title,'Bearbeitete Testnotiz');
});

test('a server failure keeps the draft open, leaves records unchanged and retries with the same ID', async () => {
  const h = harness();
  h.state.storageWorks = false;
  await h.submit();
  assert.equal(h.context.store.data.notes.length,0);
  assert.equal(h.state.closed,false);assert.equal(h.state.changes,0);
  assert.equal(h.error.hidden,false);assert.match(h.error.textContent,/nicht bestätigt/);
  assert.equal(h.form.values[0][1],'Testnotiz');
  h.state.storageWorks = true;
  const id = h.form.dataset.id;
  await h.submit();
  assert.equal(JSON.parse(h.state.stored).notes.length,1);
  assert.equal(h.state.closed,true);
  assert.equal(h.form.dataset.id,id);
});

test('an open note form retains its captured version and draft when another display edits the note',async () => {
  const h = harness();await h.submit();
  const saved = h.context.store.data.notes[0];
  h.form.dataset.version = '1';
  saved._version = 2;saved.title = 'Andere Fassung';
  h.form.values[0][1] = 'Offener Entwurf';h.state.closed = false;
  await h.submit();
  assert.equal(h.state.closed,false);assert.match(h.error.textContent,/anderem Bildschirm/);
  assert.equal(h.form.values[0][1],'Offener Entwurf');assert.equal(saved.title,'Andere Fassung');
});
