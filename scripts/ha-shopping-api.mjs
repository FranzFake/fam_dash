import { randomUUID } from 'node:crypto';
import { createHaTodoSocket } from './ha-todo-socket.mjs';
import { maxShoppingPresets, shoppingNameKey, validateShoppingDetails } from '../mockups/klar-varianten/assets/data/organizer-schema.js';

const prefix = '/local/familie/api/ha-shopping';
const key = 'ha-shopping';
const propertiesKey = 'ha-shopping-properties';
const entityId = /^todo\.[a-z0-9_]{1,240}$/;
const icons = new Set(['shopping','drop','tools','home','heart','notes']);
const flags = {add:1,remove:2,update:4,dueDate:16,dueTime:32,description:64};
const validStatuses = new Set(['needs_action','completed']);
const fail = (message,status = 400) => Object.assign(Error(message),{status});
const offline = () => fail('Home Assistant ist nicht erreichbar. Die letzte geladene Liste bleibt sichtbar.',502);
const changed = () => fail('Der Artikel wurde inzwischen geändert oder gelöscht. Die Liste wird neu geladen.',409);
const missing = () => fail('Diese Liste ist in Home Assistant nicht verfügbar.',409);
const own = (obj,name) => Object.hasOwn(obj,name);
const features = bitmask => Object.fromEntries(Object.entries(flags).map(([name,bit]) => [name,Boolean(bitmask & bit)]));
const text = (value,max) => typeof value === 'string' && value.length <= max && !value.includes('\0');
const expectedOf = item => JSON.stringify([item.uid,item.summary,item.status,item.description,item.due]);
const emptyDetails = () => ({quantity:'',attributes:{}});
const itemKey = (entity,uid) => JSON.stringify([entity,uid]);
const hasDetails = details => Boolean(details.quantity || Object.keys(details.attributes).length);
const detailVersion = details => JSON.stringify([details.quantity,details.attributes]);
const json = (res,status,value) => {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(value));
};
async function body(req) {
  const chunks = [];let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 512000) throw fail('Anfrage zu groß.',413);
    chunks.push(chunk);
  }
  try {const data = JSON.parse(Buffer.concat(chunks));if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error();return data;}
  catch {throw fail('Ungültige Anfrage.');}
}
function getConfig(connectionStore) {
  return connectionStore?.get(key) || {revision:0,lists:[],defaultId:''};
}
function normalizeConfig(value,catalog,current) {
  if (value.revision !== current.revision) throw fail('Die Einkaufseinstellungen wurden inzwischen geändert. Bitte neu öffnen.',409);
  if (!Array.isArray(value.lists) || value.lists.length > catalog.size + current.lists.length || !text(value.defaultId,245)) throw fail('Bitte die Listenauswahl prüfen.');
  const seen = new Set(), configured = new Set(current.lists.map(list=>list.id));
  const lists = value.lists.map(list => {
    if (!list || !entityId.test(list.id) || seen.has(list.id) || !catalog.has(list.id) && !configured.has(list.id) ||
        !text(list.name,100) || !/^#[0-9a-f]{6}$/i.test(list.color) || !icons.has(list.icon) || typeof list.visible !== 'boolean') throw fail('Bitte Anzeigename, Farbe und Liste prüfen.');
    seen.add(list.id);
    return {id:list.id,name:list.name.trim(),color:list.color.toLowerCase(),icon:list.icon,visible:list.visible};
  });
  if (value.defaultId && !lists.some(list=>list.id===value.defaultId && list.visible)) throw fail('Die Standardliste muss eingeblendet sein.');
  return {revision:current.revision+1,lists,defaultId:value.defaultId || lists.find(list=>list.visible)?.id || ''};
}
function normalizeItems(items) {
  if (!Array.isArray(items)) throw offline();
  const seen = new Set();
  return items.flatMap(item => {
    if (!item || !text(item.uid,2048) || !item.uid || !text(item.summary,10000) || !validStatuses.has(item.status) || seen.has(item.uid)) return [];
    seen.add(item.uid);
    const data = {uid:item.uid,summary:item.summary,status:item.status,description:typeof item.description === 'string' ? item.description : '',due:typeof item.due === 'string' ? item.due : ''};
    return [{...data,expected:expectedOf(data)}];
  });
}

export function createHaShoppingApi({connectionStore,authorizeSettings,isLocked=()=>false,fetchImpl=globalThis.fetch,supervisorToken='',Socket,waitMs=10000} = {}) {
  let catalog = new Map(), catalogAvailable = false, catalogJob, refreshJob, queue = Promise.resolve();
  const instance = randomUUID(), cache = new Map(), receipts = new Map(), subscriptions = new Map(), listeners = new Set();
  let revision = 0, syncCycle = 0, closed = false;
  const config = () => getConfig(connectionStore);
  const properties = () => connectionStore?.get(propertiesKey) || {entries:[],presets:[]};
  const assertUnlocked=mobile=>{if (!mobile && isLocked()) throw fail('Dashboard ist deaktiviert. Bitte mit der Display-PIN freigeben.',423);};
  const serial = fn => {const task=queue.then(fn);queue=task.catch(()=>{});return task;};
  function signal() {revision++; for (const wake of listeners) wake();}
  const visible = () => config().lists.filter(list=>list.visible);
  const setCache = (id,items,available,mode) => {
    if (closed || !visible().some(list=>list.id===id)) return;
    const old = cache.get(id);
    const next = {items:items ?? old?.items ?? [],available,mode};
    if (!old || JSON.stringify(next)!==JSON.stringify(old)) {cache.set(id,next);signal();}
  };
  const socket = createHaTodoSocket({token:supervisorToken,Socket,onItems(id,items) {
    try {if (catalog.get(id)?.available) setCache(id,normalizeItems(items),true,'live');} catch {}
  },onReady:()=>{subscriptions.clear();void subscribe();},onDisconnect:()=>{subscriptions.clear();signal();}});
  const snapshot = () => {
    const saved = config(), metadata = saved.lists.length ? properties() : {entries:[],presets:[]};
    const index = new Map(metadata.entries.map(row=>[itemKey(row.entity,row.uid),row.details]));
    const lists = saved.lists.filter(list=>list.visible).map(list=>{
      const entity = catalog.get(list.id), cached = cache.get(list.id);
      const items = (cached?.items || []).map(item=>{
        const details=index.get(itemKey(list.id,item.uid)) || emptyDetails();
        return {...item,...details,expectedProperties:detailVersion(details)};
      });
      return {...list,name:list.name || entity?.name || list.id,features:entity?.features || features(0),
        available:Boolean(catalogAvailable && entity?.available && cached?.available),items,
        sync:cached?.available && catalogAvailable && entity?.available ? socket.ready && Number.isInteger(subscriptions.get(list.id)) ? 'live' : 'poll' : 'offline'};
    });
    return {cursor:instance+':'+revision,active:saved.lists.length>0,defaultId:saved.defaultId,lists,connected:catalogAvailable,shoppingPresets:metadata.presets};
  };
  async function storeProperties(state,mobile) {
    assertUnlocked(mobile);
    if (state.entries.length>10000) throw fail('Der Speicher für Artikelangaben ist voll.',507);
    try {await connectionStore.set(propertiesKey,state);}
    catch {throw fail('Die Angaben konnten im Familien-Dashboard nicht gespeichert werden.',503);}
    signal();
  }
  async function saveProperties(mobile,entity,uid,details,title='') {
    const state=properties();
    const matches=row=>row.entity===entity && row.uid===uid;
    const current=state.entries.find(matches)?.details || emptyDetails();
    if (!hasDetails(current) && !hasDetails(details)) return;
    state.entries=state.entries.filter(row=>!matches(row));
    if (hasDetails(details)) state.entries.push({entity,uid,details});
    if (title && title.length<=250) {
      const normalized=shoppingNameKey(title);
      state.presets=[...state.presets.filter(preset=>shoppingNameKey(preset.title)!==normalized),{title,...details}].slice(-maxShoppingPresets);
    }
    await storeProperties(state,mobile);
  }
  async function forgetProperties(mobile,entity,uids) {
    const state=properties(), gone=new Set(uids);
    const entries=state.entries.filter(row=>row.entity!==entity || !gone.has(row.uid));
    if (entries.length!==state.entries.length) await storeProperties({...state,entries},mobile);
  }
  async function request(route,payload,write = false) {
    if (!supervisorToken) throw fail('Home Assistant ist nur über das Add-on verbunden.',503);
    try {
      const res = await fetchImpl('http://supervisor/core/api/'+route,{method:payload===undefined?'GET':'POST',redirect:'error',
        headers:{Authorization:'Bearer '+supervisorToken,...(payload===undefined?{}:{'Content-Type':'application/json'})},
        ...(payload===undefined?{}:{body:JSON.stringify(payload)}),signal:AbortSignal.timeout(7000)});
      if (!res.ok) {
        if (write && res.status < 500) throw fail('Home Assistant hat die Änderung abgelehnt. Die Liste wird aktualisiert.',409);
        throw Error();
      }
      return await res.json();
    } catch (error) {
      if (error.status) throw error;
      if (write) throw fail('Speicherung nicht bestätigt. Prüfe die aktualisierte Liste, bevor du es erneut versuchst.',502);
      throw offline();
    }
  }
  function discover() {
    if (catalogJob) return catalogJob;
    catalogJob = (async () => {
      try {
        const states = await request('states');
        if (!Array.isArray(states)) throw offline();
        const found = new Map(states.filter(state=>entityId.test(state?.entity_id)).map(state=>[state.entity_id,{
          id:state.entity_id,name:String(state.attributes?.friendly_name || state.entity_id).slice(0,200),
          available:!['unavailable','unknown'].includes(state.state),features:features(Number(state.attributes?.supported_features) || 0)
        }]));
        if (!catalogAvailable || JSON.stringify([...catalog])!==JSON.stringify([...found])) {catalog=found;catalogAvailable=true;signal();}
      } catch (error) {
        if (catalogAvailable) {catalogAvailable=false;signal();}
        throw error;
      }
      return catalog;
    })().finally(()=>{catalogJob=undefined;});
    return catalogJob;
  }
  async function readList(id,{live=false}={}) {
    const before = cache.get(id);
    let mode = 'poll', data;
    if (live && socket.ready) {
      try {data = normalizeItems(await socket.list(id));mode = Number.isInteger(subscriptions.get(id)) ? 'live' : 'poll';} catch {}
    }
    if (!data) {
      const response = await request('services/todo/get_items?return_response',{entity_id:id});
      data = normalizeItems(response?.service_response?.[id]?.items);
    }
    if (cache.get(id)===before) setCache(id,data,true,mode);
    return data;
  }
  async function subscribe() {
    if (!socket.ready || closed) return;
    const wanted = new Set(visible().filter(list=>catalog.get(list.id)?.available).map(list=>list.id));
    for (const [id,sub] of subscriptions) if (!wanted.has(id)) {
      subscriptions.delete(id);
      if (typeof sub==='number') void socket.unsubscribe(sub).catch(()=>{});
    }
    await Promise.all([...wanted].map(async id=>{
      if (subscriptions.has(id)) return;
      const pending = Symbol(id);subscriptions.set(id,pending);
      try {
        const sub = await socket.subscribe(id);
        if (subscriptions.get(id)!==pending) {await socket.unsubscribe(sub).catch(()=>{});return;}
        subscriptions.set(id,sub);signal();
      } catch {if (subscriptions.get(id)===pending) subscriptions.delete(id);}
    }));
  }
  function reconnect() {
    if (refreshJob || closed || !supervisorToken) return refreshJob || Promise.resolve();
    if (!visible().length) {
      if (socket.ready || subscriptions.size) {socket.close();subscriptions.clear();signal();}
      return Promise.resolve();
    }
    refreshJob = (async () => {
      try {await discover();} catch {return;}
      if (!socket.ready) {subscriptions.clear();socket.connect();}
      else {
        try {await socket.ping();} catch {subscriptions.clear();signal();}
      }
      await subscribe();
      const forceRead = !socket.ready || syncCycle++ % 4 === 0;
      const wanted = visible().map(list=>list.id);
      for (let index=0;index<wanted.length;index+=8) await Promise.all(wanted.slice(index,index+8).map(async id=>{
        if (!catalog.get(id)?.available) {setCache(id,null,false,'offline');return;}
        if (!forceRead && socket.ready && Number.isInteger(subscriptions.get(id)) && cache.get(id)?.available) return;
        try {await readList(id,{live:true});} catch {setCache(id,null,false,'offline');}
      }));
    })().catch(()=>{}).finally(()=>{refreshJob=undefined;});
    return refreshJob;
  }
  function authorizedList(id) {
    if (!entityId.test(id) || !visible().some(list=>list.id===id)) throw fail('Diese Einkaufsliste ist nicht eingebunden.',403);
    const entity = catalog.get(id);
    if (!entity?.available) throw missing();
    return entity.features;
  }
  async function action(input,mobile) {
    const {operation,entity,uid,summary,status,target,description,expected} = input;
    if (!['add','edit','status','remove','clear','move','properties'].includes(operation)) throw fail('Unbekannte Einkaufsaktion.');
    // Restrict the Supervisor credential to user-selected To-do entities and fixed actions.
    if (!entityId.test(entity) || !visible().some(list=>list.id===entity)) throw fail('Diese Einkaufsliste ist nicht eingebunden.',403);
    await discover();
    const allowed = authorizedList(entity);
    let details;
    if (own(input,'properties')) {
      try {details=validateShoppingDetails(input.properties);}
      catch {throw fail('Bitte Anzahl und weitere Eigenschaften prüfen.');}
    }
    const requireFeature = (value,feature) => {if (!value[feature]) throw fail('Diese Aktion wird von der Liste nicht unterstützt.',409);};
    const call = (service,id,fields) => {assertUnlocked(mobile);return request('services/todo/'+service,{entity_id:id,...fields},true);};
    const read = async id => {
      try {return await readList(id);} catch (error) {setCache(id,null,false,'offline');throw error;}
    };
    const find = (list,id,version) => {
      const item = list.find(entry=>entry.uid===id);
      if (!item || item.expected!==version) throw changed();
      // HA accepts either a name or UID. Avoid its name fallback if someone used a UID as a name.
      if (list.some(entry=>entry.uid!==id && entry.summary===id)) throw fail('Die Artikelkennung ist in dieser Liste nicht eindeutig.',409);
      return item;
    };
    const title = () => {if (!text(summary,250) || !summary.trim()) throw fail('Bitte einen Artikelnamen eingeben.');return summary.trim();};
    const descriptionField = capability => {
      if (!own(input,'description')) return {};
      requireFeature(capability,'description');
      if (!text(description,2000)) throw fail('Bitte die Beschreibung prüfen.');
      return {description:description || null};
    };
    async function confirmed(id,message) {
      try {return await read(id);} catch {throw fail(message,502);}
    }
    if (operation==='add') {
      requireFeature(allowed,'add');
      const before = await read(entity), name = title(), attrs = descriptionField(allowed);
      await call('add_item',entity,{item:name,...attrs});
      const after = await confirmed(entity,'Artikel an Home Assistant gesendet, aber die Liste konnte nicht neu gelesen werden. Bitte nicht erneut hinzufügen, bevor du die Liste geprüft hast.');
      const existingIds=new Set(before.map(item=>item.uid));
      const added=after.filter(item=>item.summary===name && !existingIds.has(item.uid));
      if (!added.length) {
        throw fail('Home Assistant hat den neuen Artikel noch nicht in der Liste bestätigt. Bitte prüfe die Liste vor einem erneuten Versuch.',409);
      }
      if (details && hasDetails(details)) {
        if (added.length!==1) throw fail('Artikel wurde hinzugefügt. Die Eigenschaften konnten keinem eindeutigen Eintrag zugeordnet werden. Bitte öffne den Artikel in der Liste.',409);
        try {await saveProperties(mobile,entity,added[0].uid,details,name);}
        catch {throw fail('Artikel wurde hinzugefügt, die Eigenschaften wurden nicht gespeichert. Bitte öffne den Artikel in der Liste.',503);}
      }
      return;
    }
    const before = await read(entity);
    if (operation === 'clear') {
      requireFeature(allowed,'remove');
      const completed = before.filter(item=>item.status==='completed').map(item=>item.uid).sort();
      if (!Array.isArray(input.completed) || JSON.stringify(completed)!==JSON.stringify([...input.completed].sort())) throw changed();
      if (completed.length) await call('remove_completed_items',entity,{});
      const after = await confirmed(entity,'Löschen wurde gesendet, aber noch nicht bestätigt. Bitte prüfe die Liste.');
      if (after.some(item=>completed.includes(item.uid))) throw changed();
      await forgetProperties(mobile,entity,completed).catch(()=>{});
      return;
    }
    if (!text(uid,2048) || !uid || !text(expected,30000)) throw fail('Artikelkennung fehlt.');
    const item = find(before,uid,expected);
    const currentDetails=properties().entries.find(row=>row.entity===entity && row.uid===uid)?.details || emptyDetails();
    if ((details || own(input,'expectedProperties') && operation==='move') && input.expectedProperties!==detailVersion(currentDetails)) throw changed();
    if (operation === 'properties') {
      if (!details) throw fail('Die Artikeleigenschaften fehlen.');
      if (detailVersion(details)!==detailVersion(currentDetails)) await saveProperties(mobile,entity,uid,details,item.summary);
    } else if (operation === 'edit') {
      requireFeature(allowed,'update');
      const name = title(), attrs = descriptionField(allowed);
      const remoteChanged=name!==item.summary || own(attrs,'description') && (attrs.description || '')!==item.description;
      if (remoteChanged) {
        await call('update_item',entity,{item:uid,rename:name,...attrs});
        const after = await confirmed(entity,'Änderung wurde gesendet, aber noch nicht bestätigt. Bitte prüfe die Liste.');
        if (!after.some(row=>row.uid===uid && row.summary===name && (!own(attrs,'description') || row.description===(attrs.description || '')))) throw changed();
      }
      if (details && detailVersion(details)!==detailVersion(currentDetails) || name!==item.summary && hasDetails(currentDetails)) {
        try {await saveProperties(mobile,entity,uid,details || currentDetails,name);}
        catch (error) {if (remoteChanged) throw fail('Die Änderung in Home Assistant wurde übernommen, die Eigenschaften wurden nicht gespeichert. Bitte öffne den Artikel erneut.',503);throw error;}
      }
    } else if (operation==='status') {
      requireFeature(allowed,'update');
      if (!validStatuses.has(status)) throw fail('Ungültiger Artikelstatus.');
      await call('update_item',entity,{item:uid,status});
      const after = await confirmed(entity,'Status wurde gesendet, aber noch nicht bestätigt. Bitte prüfe die Liste.');
      if (!after.some(row=>row.uid===uid && row.status===status)) throw changed();
    } else if (operation==='remove') {
      requireFeature(allowed,'remove');
      await call('remove_item',entity,{item:uid});
      const after = await confirmed(entity,'Löschen wurde gesendet, aber noch nicht bestätigt. Bitte prüfe die Liste.');
      if (after.some(row=>row.uid===uid)) throw changed();
      await forgetProperties(mobile,entity,[uid]).catch(()=>{});
    } else {
      requireFeature(allowed,'remove');
      if (target===entity) throw fail('Bitte eine andere Zielliste auswählen.');
      const targetFeatures = authorizedList(target);
      requireFeature(targetFeatures,'add');
      const fields = {};
      if (item.description) {requireFeature(targetFeatures,'description');fields.description=item.description;}
      if (item.due) {
        const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(item.due);
        requireFeature(targetFeatures,dateOnly?'dueDate':'dueTime');
        fields[dateOnly?'due_date':'due_datetime']=item.due;
      }
      if (item.status==='completed') requireFeature(targetFeatures,'update');
      const targetBefore = new Set((await read(target)).map(row=>row.uid));
      await call('add_item',target,{item:item.summary,...fields});
      const partial = 'Der Artikel könnte in der Zielliste stehen. Das Original wurde nicht gelöscht. Bitte prüfe beide Listen, bevor du es erneut versuchst.';
      const targetAfter = await confirmed(target,partial);
      const added = targetAfter.filter(row=>!targetBefore.has(row.uid) && row.summary===item.summary);
      if (added.length!==1 || added[0].description!==item.description || added[0].due!==item.due) throw fail(partial,409);
      try {
        if (item.status==='completed') {
          find(targetAfter,added[0].uid,added[0].expected);
          await call('update_item',target,{item:added[0].uid,status:'completed'});
        }
        const dest = (await read(target)).find(row=>row.uid===added[0].uid);
        if (!dest || dest.summary!==item.summary || dest.status!==item.status || dest.description!==item.description || dest.due!==item.due) throw changed();
        find(await read(entity),uid,expected);
        if (hasDetails(currentDetails)) await saveProperties(mobile,target,dest.uid,currentDetails);
      } catch {throw fail(partial,409);}
      try {
        await call('remove_item',entity,{item:uid});
        if ((await read(entity)).some(row=>row.uid===uid)) throw changed();
      } catch {throw fail('Der Artikel wurde in der Zielliste angelegt. Das Löschen in der ursprünglichen Liste ist nicht bestätigt. Bitte prüfe beide Listen.',409);}
      await forgetProperties(mobile,entity,[uid]).catch(()=>{});
    }
  }
  async function waitForChange(req,res,since) {
    if (since!==instance+':'+revision || !visible().length || listeners.size>=64) return;
    await new Promise(resolve=>{
      const done=()=>{clearTimeout(timer);listeners.delete(done);res.off('close',done);resolve();};
      const timer=setTimeout(done,waitMs);timer.unref?.();
      listeners.add(done);res.once('close',done);
    });
  }
  async function handle(req,res,url,{mobile = false} = {}) {
    if (url.pathname!==prefix && ![prefix+'/config',prefix+'/change'].includes(url.pathname)) return false;
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '') || ['cross-site','same-site'].includes(req.headers['sec-fetch-site'])) {json(res,403,{error:'Nur über das Dashboard verfügbar.'});return true;}
    const path=url.pathname.slice(prefix.length), method=req.method;
    if (!(method==='GET' && path!=='/change' || method==='POST' && path)) {json(res,405,{error:'Methode nicht erlaubt.'});return true;}
    if (method==='POST' && (req.headers.origin!=='http://'+req.headers.host || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))) {json(res,403,{error:'Anfrage abgelehnt.'});return true;}
    try {
      assertUnlocked(mobile);
      if (!path) {
        const since=url.searchParams.get('since');
        if (since) await waitForChange(req,res,since);
        assertUnlocked(mobile);
        if (!res.destroyed) json(res,200,snapshot());
      } else if (path==='/config') {
        authorizeSettings(req,{mobile});
        if (!connectionStore || !supervisorToken) throw fail('Home Assistant ist nur über das Add-on verbunden.',503);
        if (method==='GET') {await discover();json(res,200,{config:config(),catalog:[...catalog.values()]});}
        else {
          const input=await body(req);
          await serial(async ()=>{
            assertUnlocked(mobile);
            authorizeSettings(req,{mobile});
            const next=normalizeConfig(input,await discover(),config());
            await connectionStore.set(key,next);
            const ids=new Set(next.lists.filter(list=>list.visible).map(list=>list.id));
            for (const id of cache.keys()) if (!ids.has(id)) cache.delete(id);
            signal();
          });
          void reconnect();json(res,200,{config:config(),catalog:[...catalog.values()]});
        }
      } else {
        const input=await body(req);
        if (!/^[a-zA-Z0-9_-]{8,100}$/.test(input.operationId || '')) throw fail('Kennung der Änderung fehlt.');
        const payload=JSON.stringify(input);
        await serial(async ()=>{
          assertUnlocked(mobile);
          const saved=receipts.get(input.operationId);
          if (saved) {
            if (saved.payload!==payload) throw fail('Kennung bereits verwendet.',409);
            if (saved.error) throw saved.error;
            return;
          }
          try {await action(input,mobile);receipts.set(input.operationId,{payload});}
          catch (error) {receipts.set(input.operationId,{payload,error});throw error;}
          finally {
            if (receipts.size>128) receipts.delete(receipts.keys().next().value);
            void reconnect();
          }
        });
        json(res,200,snapshot());
      }
    } catch (error) {if (!res.destroyed) json(res,error.status || 503,{error:error.status ? error.message : 'Einkaufslisten konnten nicht gespeichert oder geladen werden.'});}
    return true;
  }
  handle.reconnect=reconnect;
  handle.close=()=>{closed=true;socket.close();signal();};
  return handle;
}
