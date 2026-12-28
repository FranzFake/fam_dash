import { haShopping } from './data/ha-shopping.js';
import { icon } from './icons.js';
import { btn, esc, field, dialog, closeDialog, toast } from './ui.js';
import { store } from './data/store.js';
import { shoppingFields, readShoppingFields, shoppingRowText, shoppingDetailText, shoppingSuggestion, fillShoppingFields, offerShoppingFields } from './shopping-fields.js';

let selected='';
const lastTargets=new WeakMap();
const expanded=new Set(), pendingStatuses=new Map();
const modal=()=>document.getElementById('modal');
const lists=()=>haShopping.value?.lists || [];
const liveList=id=>lists().find(list=>list.id===id);
const statusOf = list => list.sync==='live' ? 'Live synchronisiert' : list.sync==='poll' ? 'Regelmäßige Aktualisierung' : 'Verbindung unterbrochen';
const can=(list,action)=>list?.available && !haShopping.error && list.features[action];
const redraw=()=>window.dispatchEvent(new Event('ha-shopping'));
const hasDate=item=>item.due && /^\d{4}-\d{2}-\d{2}$/.test(item.due);
const targets=(source,item)=>lists().filter(other=>other.id!==source.id && can(other,'add') && (!item.description || other.features.description) &&
  (!item.due || other.features[hasDate(item)?'dueDate':'dueTime']) && (item.status!=='completed' || other.features.update));
const suggestions=()=>[...(haShopping.value?.shoppingPresets || []),...store.data.shoppingPresets];

function itemRow(list,item,completed,busy,mobile) {
  const editable=list.available && !haShopping.error;
  const {title,details}=shoppingRowText({...item,title:item.summary});
  const descriptions=[details,item.description].filter(Boolean);
  const content=`<span><strong>${esc(title)}</strong>${descriptions.map(line=>`<small>${esc(line)}</small>`).join('')}</span>`;
  const circle=`<i${mobile?' class="mobile-check"':''} aria-hidden="true">${completed?icon('check'):''}</i>`;
  const toggle=can(list,'update')
    ? `<button type="button" class="${mobile?'icon-button mobile-check-button':'ha-shop-check'}" data-ha-action="status" data-list="${esc(list.id)}" data-uid="${esc(item.uid)}" aria-label="${esc([title,...descriptions].join(', '))} ${completed?'wieder öffnen':'abhaken'}" aria-pressed="${completed}" ${busy?'disabled':''}>${circle}${mobile?'':content}</button>`
    : mobile ? `<span class="mobile-check-placeholder" aria-hidden="true">${circle}</span>` : `<div class="ha-shop-check">${circle}${content}</div>`;
  return `<li class="ha-shop-item ${completed?'is-done':''}"${busy?' aria-busy="true"':''}>${toggle}${mobile?`<div class="mobile-item-text">${content}</div>`:''}
    ${editable?`<button type="button" class="icon-button" data-ha-action="edit" data-list="${esc(list.id)}" data-uid="${esc(item.uid)}" aria-label="${esc(item.summary)} verwalten" ${busy?'disabled':''}>${icon('edit')}</button>`:''}</li>`;
}

function listCard(list,showDone,mobile) {
  // Only the displayed status changes early. Server snapshots and item versions stay authoritative.
  const changes=pendingStatuses.get(list.id), open=[], done=[];
  for (const item of list.items) ((changes?.get(item.uid) ?? item.status)==='completed' ? done : open).push(item);
  const rows=(items,completed)=>items.map(item=>itemRow(list,item,completed,Boolean(changes?.has(item.uid)),mobile)).join('');
  const id=esc(list.id), color=/^#[0-9a-f]{6}$/i.test(list.color)?list.color:'#315fe9';
  return `<section class="ha-shop-card" style="--ha-list-color:${color}">
    <header><span class="ha-shop-symbol">${icon(list.icon)}</span><div><h2>${esc(list.name)}</h2><p>${open.length} offen${mobile?'':` · <span role="status">${changes?.size?'Wird synchronisiert …':esc(statusOf(list))}</span>`}</p></div>
    ${can(list,'add')?`<button type="button" data-ha-action="add" data-list="${id}" aria-label="Artikel zu ${esc(list.name)} hinzufügen">${icon('plus')} Artikel</button>`:''}</header>
    ${open.length?`<ul>${rows(open,false)}</ul>`:`<p class="ha-shop-empty">${list.available?'Keine offenen Artikel.':'Kein aktueller Stand verfügbar.'}</p>`}
    ${showDone && done.length?`<details data-ha-done="${id}" ${expanded.has(list.id)?'open':''}><summary>Erledigt · ${done.length}</summary><ul>${rows(done,true)}</ul></details>`:''}
    ${can(list,'remove') && done.length?`<button type="button" class="text-button" data-ha-action="clear" data-list="${id}" ${changes?.size?'disabled':''}>Erledigte löschen</button>`:''}</section>`;
}

export function renderHaShopping(root,{mode='lists',showDone=true,mobile=false,onSync}={}) {
  const value=haShopping.value, entries=lists();
  if (!entries.some(list=>list.id===selected)) selected=value?.defaultId || entries[0]?.id || '';
  if (!entries.some(list=>list.id===selected)) selected=entries[0]?.id || '';
  const [state,message]=haShopping.error ? ['warning',haShopping.error] : !value ? ['pending','Verbindung zu den Einkaufslisten wird geprüft …'] :
    !entries.length ? ['idle','Keine Home-Assistant-Liste ist eingeblendet.'] :
    entries.every(list=>list.sync==='live') ? ['live','Home Assistant · Live synchronisiert'] :
    entries.every(list=>list.available) ? ['poll','Home Assistant · Automatische Aktualisierung'] :
    ['warning',entries.some(list=>list.available) ? 'Home Assistant · Einige Listen sind nicht verfügbar' : 'Home Assistant · Verbindung unterbrochen. Letzter geladener Stand.'];
  if (state!=='warning' && pendingStatuses.size) onSync?.('pending','Änderungen werden synchronisiert …');
  else onSync?.(state,message);
  const picker=`<select aria-label="Einkaufsliste" data-ha-picker>${entries.map(list=>`<option value="${esc(list.id)}" ${list.id===selected?'selected':''}>${esc(list.name)}</option>`).join('')}</select>`;
  const markup=`<div class="ha-shop ha-shop-${mode}${mobile?' ha-shop-mobile':''}">${mobile ? (!entries.length && state!=='pending'?`<p class="ha-shop-empty">${esc(message)}</p>`:'') : `<p class="ha-shop-sync" role="status">${esc(message)}</p>`}
    ${entries.length && mode!=='categories'?(mobile?`<div class="ha-shop-picker">${picker}</div>`:`<label class="ha-shop-picker">Einkaufsliste${picker}</label>`):''}
    <div class="ha-shop-lists">${(mode==='categories'?entries:entries.filter(list=>list.id===selected)).map(list=>listCard(list,showDone,mobile)).join('')}</div></div>`;
  const draw=()=>renderHaShopping(root,{mode,showDone,mobile,onSync});
  if (lastTargets.get(root)!==markup) {
    const focus=document.activeElement, focusData=root.contains(focus) ? focus.dataset : null;
    const wasPicker=root.contains(focus) && focus.hasAttribute('data-ha-picker');
    root.innerHTML=markup;lastTargets.set(root,markup);
    if (wasPicker) root.querySelector('[data-ha-picker]')?.focus({preventScroll:true});
    else if (focusData?.haAction) [...root.querySelectorAll('[data-ha-action]')].find(el=>el.dataset.haAction===focusData.haAction &&
      el.dataset.list===focusData.list && el.dataset.uid===focusData.uid)?.focus({preventScroll:true});
  }
  root.onchange=event=>{if (event.target.hasAttribute('data-ha-picker')) {selected=event.target.value;draw();}};
  root.ontoggle=null;
  for (const detail of root.querySelectorAll('[data-ha-done]')) detail.ontoggle=()=>{
    if (detail.open) expanded.add(detail.dataset.haDone);
    else expanded.delete(detail.dataset.haDone);
    // Keep the existing node until the next data update.
  };
  root.onclick=async event=>{
    const button=event.target.closest('[data-ha-action]');
    if (!button || button.disabled) return;
    const list=liveList(button.dataset.list);
    if (!list?.available || haShopping.error) return;
    const item=list.items.find(row=>row.uid===button.dataset.uid);
    const action=button.dataset.haAction;
    const changes=pendingStatuses.get(list.id);
    if (item && changes?.has(item.uid)) return;
    if (action==='status' && item && can(list,'update')) {
      const status=item.status==='completed'?'needs_action':'completed';
      const updates=changes || new Map();
      updates.set(item.uid,status);
      pendingStatuses.set(list.id,updates);
      redraw();
      try {await haShopping.change({operation:'status',entity:list.id,uid:item.uid,expected:item.expected,status});}
      catch (error) {toast(error.message);void haShopping.refresh();}
      finally {
        updates.delete(item.uid);
        if (!updates.size) pendingStatuses.delete(list.id);
        redraw();
      }
    } else if (action==='add' && can(list,'add')) openItem(list,undefined);
    else if (action==='edit' && item) openItem(list,item);
    else if (action==='clear' && can(list,'remove') && !changes?.size) openClear(list);
  };
}

function errorOutput() {return '<p class="ha-shop-error" role="alert" hidden></p>';}
const cancel=()=>btn('close','Abbrechen');
function wireDialog(onSubmit,onClick) {
  const form=modal().querySelector('[data-ha-form]'), error=form.querySelector('.ha-shop-error');
  const handle=async fn=>{
    if (form.dataset.saving) return;
    form.dataset.saving='1';error.hidden=true;
    const buttons=[...form.querySelectorAll('button:not(:disabled)')];
    buttons.forEach(button=>button.disabled=true);
    try {const message=await fn();if (modal().contains(form)) closeDialog();toast(message || 'Home Assistant hat die Änderung übernommen.');}
    catch (failure) {error.textContent=failure.message;error.hidden=false;void haShopping.refresh();}
    finally {buttons.forEach(button=>button.disabled=false);delete form.dataset.saving;}
  };
  form.onsubmit=event=>{event.preventDefault();if (onSubmit) void handle(()=>onSubmit(new FormData(form)));};
  form.onclick=event=>{
    const name=event.target.closest('button[data-ha-dialog]')?.dataset.haDialog;
    if (name && !form.dataset.saving) onClick?.(name,handle,form);
  };
}
function openClear(list) {
  dialog('Erledigte Artikel löschen?',`<form data-ha-form><p>Alle erledigten Artikel in <strong>${esc(list.name)}</strong> werden auch in Home Assistant gelöscht.</p>
    ${errorOutput()}<div class="form-actions">${cancel()}<button type="submit" class="danger">Erledigte löschen</button></div></form>`);
  wireDialog(()=>haShopping.change({operation:'clear',entity:list.id,completed:list.items.filter(item=>item.status==='completed').map(item=>item.uid)}));
}
function openItem(list,item) {
  const editable=item ? can(list,'update') : can(list,'add'), other=item && can(list,'remove') ? targets(list,item) : [];
  const preset=item && !shoppingDetailText(item) ? shoppingSuggestion(item.summary,suggestions()) : null;
  dialog(item?'Artikel verwalten':'Artikel hinzufügen',`<form data-ha-form>
    <p class="hint">Liste: <strong>${esc(list.name)}</strong></p>
    ${editable?field('summary','Artikel',item?.summary || '','text',`required maxlength="250" autofocus placeholder="z. B. 2 Liter Milch"`):`<p>${esc(item?.summary)}</p>`}
    ${editable && list.features.description?`<label class="field">Beschreibung<textarea name="description" maxlength="2000">${esc(item?.description || '')}</textarea></label>`:''}
    <h3 class="ha-shop-attribute-heading">Eigenschaften <small>nur im Familien-Dashboard</small></h3>
    ${!item ? '<p class="hint" data-shopping-suggestion hidden></p>' : ''}
    ${shoppingDetailText(preset) ? `<button type="button" class="ha-shop-preset" data-ha-dialog="use-preset">Letzte Angaben übernehmen</button>` : ''}
    ${shoppingFields(item)}
    ${other.length?`<div class="ha-shop-move"><label class="field">In andere Liste verschieben<select name="target">${other.map(entry=>`<option value="${esc(entry.id)}">${esc(entry.name)}</option>`).join('')}</select></label><button type="button" data-ha-dialog="move">Verschieben</button></div>`:''}
    ${errorOutput()}<div class="form-actions">${item && can(list,'remove')?'<button type="button" class="danger" data-ha-dialog="remove">Löschen</button>':''}${cancel()}
    <button type="submit" class="primary">${item?'Speichern':'Hinzufügen'}</button></div></form>`);
  if (!item) offerShoppingFields(modal().querySelector('[data-ha-form]'),()=>({shoppingPresets:suggestions()}),'summary');
  const record=item?{uid:item.uid,expected:item.expected,expectedProperties:item.expectedProperties}:{};
  const post=(operation,fields={})=>haShopping.change({operation,entity:list.id,...record,...fields});
  wireDialog(values=>{
    const summary=String(values.get('summary') ?? item?.summary ?? '').trim();
    if (!summary) throw Error('Bitte einen Artikelnamen eingeben.');
    const properties=readShoppingFields(values);
    const description=values.has('description') ? String(values.get('description')) : undefined;
    if (!item || editable && (summary!==item.summary || description!==undefined && description!==item.description)) {
      return post(item?'edit':'add',{summary,properties,...(description!==undefined?{description}:{})});
    }
    return post('properties',{properties}).then(()=> 'Eigenschaften gespeichert.');
  },(action,handle,form)=>{
    if (action==='move') {
      const destination=form.elements.target.value;
      const draft=form.elements.summary;
      const properties=readShoppingFields(new FormData(form));
      if (draft && (draft.value.trim()!==item.summary || (form.elements.description?.value ?? item.description)!==item.description) ||
          JSON.stringify([properties.quantity,properties.attributes])!==(item.expectedProperties || '["",{}]')) {
        const output=form.querySelector('.ha-shop-error');output.textContent='Bitte speichere die bearbeiteten Angaben vor dem Verschieben.';output.hidden=false;return;
      }
      void handle(()=>post('move',{target:destination}));
    } else if (action==='remove') {
      dialog('Artikel löschen?',`<form data-ha-form><p><strong>${esc(item.summary)}</strong> wird aus ${esc(list.name)} gelöscht.</p>
        ${errorOutput()}<div class="form-actions">${cancel()}<button type="submit" class="danger">Löschen</button></div></form>`);
      wireDialog(()=>post('remove'));
    } else if (action==='use-preset' && preset) fillShoppingFields(form,preset);
  });
}
