import { haShopping } from './data/ha-shopping.js';
import { createSettingsAccess,settingsAccess } from './data/settings-access.js';
import { esc,dialog,closeDialog,field,btn,toast } from './ui.js';

const modal=()=>document.getElementById('modal');
const iconChoices=[['shopping','Einkauf'],['drop','Drogerie'],['tools','Werkzeug'],['home','Haushalt'],['heart','Gesundheit'],['notes','Liste']];
const errorField='<p class="ha-shop-error" role="alert" hidden></p>';
const optionsLabel = '<p class="hint">Gewählte Listen werden aus Home Assistant geladen. Die vorhandenen lokalen Listen bleiben erhalten und werden wieder angezeigt, wenn keine HA-Liste eingebunden ist.</p>';

export function haShoppingSettingsButton() {
  return `${optionsLabel}${btn('ha-shopping-settings','Home-Assistant-Listen verwalten')}`;
}
function showError(form,error) {
  const node=form.querySelector('[role="alert"]');node.textContent=error.message;node.hidden=false;
}
function lockOnClose(access) {
  modal().addEventListener('close',()=>{void access.lock().catch(()=>{});},{once:true});
}
function load(token,access) {
  const form=modal().querySelector('[data-ha-config-loading], [data-ha-config-pin]');
  return haShopping.config(token).then(value=>{
    if (!modal().open || !modal().contains(form)) {if (access) void access.lock().catch(()=>{});return;}
    showConfig(value,token);
  }).catch(error=>{
    if (form?.matches('[data-ha-config-pin]')) showError(form,error);
    else if (modal().contains(form)) dialog('Home-Assistant-Listen',`<p class="ha-shop-error" role="alert">${esc(error.message)}</p><div class="form-actions">${btn('close','Schließen')}</div>`);
  });
}
function row(entry,saved,defaultId) {
  const id=entry.id, active=Boolean(saved);
  return `<li class="ha-config-row" data-id="${esc(id)}"><label class="ha-config-include"><input type="checkbox" data-include ${active?'checked':''}><span><strong>${esc(entry.name)}</strong><small>${esc(id)}${entry.available?'':' · derzeit nicht verfügbar'}</small></span></label>
    <div class="ha-config-fields" ${active?'':'hidden'}>
      ${field('name','Anzeigename',saved?.name || '','text','maxlength="100"')}
      <div class="field-row"><label class="field">Farbe<input type="color" name="color" value="${esc(saved?.color || '#315fe9')}"></label>
      <label class="field">Symbol<select name="icon">${iconChoices.map(([value,label])=>`<option value="${value}" ${saved?.icon===value?'selected':''}>${label}</option>`).join('')}</select></label></div>
      <div class="ha-config-controls"><label><input type="checkbox" name="visible" ${saved?.visible===false?'':'checked'}> Anzeigen</label><label><input type="radio" name="default" value="${esc(id)}" ${id===defaultId?'checked':''}> Standard</label>
      <span><button type="button" data-order="-1" aria-label="${esc(entry.name)} nach oben">↑</button><button type="button" data-order="1" aria-label="${esc(entry.name)} nach unten">↓</button></span></div>
    </div></li>`;
}
function showConfig({config,catalog},token) {
  const lookup=new Map(catalog.map(entity=>[entity.id,entity]));
  const ordered=config.lists.map(entry=>lookup.get(entry.id) || {id:entry.id,name:entry.name || entry.id,available:false});
  const saved=new Map(config.lists.map(entry=>[entry.id,entry]));
  ordered.push(...catalog.filter(entry=>!saved.has(entry.id)).sort((a,b)=>a.name.localeCompare(b.name,'de')));
  dialog('Home-Assistant-Listen',`<form data-ha-config>
    ${optionsLabel}${ordered.length? `<ol class="ha-config-list">${ordered.map(entry=>row(entry,saved.get(entry.id),config.defaultId)).join('')}</ol>`:
      '<p>In Home Assistant wurden noch keine To-do-Entitäten gefunden. Richte „Alexa Devices“ ein und öffne diese Einstellung anschließend erneut.</p>'}
    ${errorField}<div class="form-actions">${btn('close','Abbrechen')}<button type="submit" class="primary">Listen speichern</button></div></form>`,true);
  const form=modal().querySelector('[data-ha-config]'), list=form.querySelector('ol');
  const included=()=>[...form.querySelectorAll('.ha-config-row')].filter(row=>row.querySelector('[data-include]').checked);
  const update=()=>{
    const ordered=included();
    for (const row of form.querySelectorAll('.ha-config-row')) {
      const index=ordered.indexOf(row), standard=row.querySelector('[name="default"]');
      row.querySelector('.ha-config-fields').hidden=index<0;
      standard.disabled=index<0 || !row.querySelector('[name="visible"]').checked;
      if (standard.disabled) standard.checked=false;
      row.querySelector('[data-order="-1"]').disabled=index<=0;
      row.querySelector('[data-order="1"]').disabled=index<0 || index===ordered.length-1;
    }
  };
  form.onchange=update;update();
  form.onclick=event=>{
    const button=event.target.closest('[data-order]');
    if (!button || button.disabled || form.dataset.saving) return;
    const row=button.closest('.ha-config-row'), ordered=included(), dir=Number(button.dataset.order);
    const other=ordered[ordered.indexOf(row)+dir];
    if (!other) return;
    list.insertBefore(row,dir===-1?other:other.nextSibling);update();
    (button.disabled ? row.querySelector('[data-order]:not(:disabled)') : button)?.focus({preventScroll:true});
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if (form.dataset.saving) return;
    const submit=form.querySelector('[type="submit"]');
    form.dataset.saving='1';submit.disabled=true;
    const lists=included().map(row=>({
      id:row.dataset.id,name:row.querySelector('[name="name"]').value,color:row.querySelector('[name="color"]').value,
      icon:row.querySelector('[name="icon"]').value,visible:row.querySelector('[name="visible"]').checked
    }));
    try {
      await haShopping.saveConfig({revision:config.revision,lists,defaultId:form.querySelector('[name="default"]:checked')?.value || ''},token);
      if (modal().contains(form)) closeDialog();
      toast('Home-Assistant-Listen gespeichert');
      void haShopping.refresh();
    } catch (error) {showError(form,error);}
    finally {delete form.dataset.saving;submit.disabled=false;}
  };
}

export function initHaShoppingSettings({desktop=false}={}) {
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-action="ha-shopping-settings"]');
    if (!button || button.disabled) return;
    if (desktop && settingsAccess.token) {
      dialog('Home-Assistant-Listen','<div data-ha-config-loading><p>To-do-Entitäten werden gesucht …</p></div>',true);
      void load(settingsAccess.token);return;
    }
    const access=createSettingsAccess();
    dialog('Home-Assistant-Listen',`<form data-ha-config-pin><p>Zum Verwalten der Listen bitte die Einstellungs-PIN eingeben.</p>
      ${field('pin','Einstellungs-PIN','','password','required pattern="[0-9]{4}" maxlength="4" inputmode="numeric" autocomplete="off"')}
      ${errorField}<div class="form-actions">${btn('close','Abbrechen')}<button type="submit" class="primary">Weiter</button></div></form>`);
    const form=modal().querySelector('[data-ha-config-pin]');
    lockOnClose(access);
    form.onsubmit=async event=>{
      event.preventDefault();
      if (form.dataset.saving) return;
      form.dataset.saving='1';
      const submit=form.querySelector('[type="submit"]');submit.disabled=true;
      try {
        await access.unlock(form.elements.pin.value);
        if (modal().open && modal().contains(form)) await load(access.token,access);
        else void access.lock().catch(()=>{});
      } catch (error) {showError(form,error);}
      finally {submit.disabled=false;delete form.dataset.saving;form.elements.pin.value='';}
    };
  });
}
