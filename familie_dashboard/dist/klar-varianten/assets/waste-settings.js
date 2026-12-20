import { wasteRequest } from './data/waste.js';
import { settingsAccess } from './data/settings-access.js';
import { wasteBins, validateWasteConfig } from './data/waste-schema.js';
import { esc, field, toast } from './ui.js';
import { icon } from './icons.js';

export function wasteSettingsSection(){
  return `<section class="settings-panel waste-settings" id="waste-settings"><div class="settings-panel-title">${icon('trash')}<h2>Müllabfuhr</h2></div><p class="hint">Restmüll und Gelbe Tonne: BSR-Abfuhrkalender. Papier: öffentlicher Abfuhrkalender von ALBA Berlin. Adresse und Termine werden zentral auf dem App-Server gespeichert; die Abfrage übermittelt die Adresse an den jeweiligen Entsorger.</p><div data-waste-settings-fields><p class="hint">Konfiguration wird geladen …</p></div><div class="waste-settings-actions"><button type="button" class="primary" data-waste-save disabled>Speichern & abrufen</button><button type="button" data-waste-refresh disabled>${icon('refresh')} Termine prüfen</button><button type="button" data-waste-reload>Neu laden</button></div><p class="hint" role="status" data-waste-settings-status>Eigener Speicherbutton · gilt für alle Bildschirme</p><div data-waste-provider-status></div></section>`;
}
function calendarFields(config){
  const value=config.calendar;
  return `<fieldset class="waste-calendar-settings"><legend>Termine zum Rausstellen · iCloud</legend><label class="waste-toggle"><input type="checkbox" name="wasteCalendarEnabled" ${value.enabled?'checked':''}> Automatisch im Kalender Familie eintragen</label><div class="field-row"><label class="field">Termin vor der Abholung<select name="wasteCalendarDays">${Array.from({length:8},(_,n)=>`<option value="${n}" ${value.daysBefore===n?'selected':''}>${n===0?'Am Abholtag':n===1?'Am Vortag':n+' Tage vorher'}</option>`).join('')}</select></label>${field('wasteCalendarTime','Beginn',value.time,'time')}${field('wasteCalendarDuration','Dauer in Minuten',value.duration,'number','min="5" max="120" step="1" inputmode="numeric"')}</div>${wasteBins.map(bin=>field('wasteCalendarTitle-'+bin.id,'Termintitel · '+bin.name,value.titles[bin.id],'text','maxlength="120"')).join('')}<p class="hint">Gilt für alle Bildschirme und erscheint auch auf euren Handys. Die App verwaltet bestätigte Abholungen für die nächsten 60 Tage. Änderungen ersetzen die eigenen zukünftigen Mülltermine; Abschalten entfernt sie. Vergangene und selbst angelegte Termine bleiben erhalten. Bei einem Anbieterausfall werden vorhandene Mülltermine beibehalten.</p><p class="hint">Diese automatische Funktion ist unabhängig vom Lesemodus für das manuelle Bearbeiten. iCloud muss verbunden und der Kalender Familie beschreibbar sein.</p><p class="waste-calendar-sync" data-waste-calendar-status role="status"></p></fieldset>`;
}
function fields(config){
  return `<label class="waste-toggle"><input type="checkbox" name="wasteEnabled" ${config.enabled?'checked':''}> Müllabfuhr im Dashboard anzeigen</label><div class="field-row">${field('wasteStreet','Straße',config.address.street,'text','maxlength="120" autocomplete="off"')}${field('wasteHouseNumber','Hausnummer',config.address.houseNumber,'text','maxlength="16" autocomplete="off"')}</div><div class="field-row">${field('wastePostalCode','Postleitzahl',config.address.postalCode,'text','maxlength="5" inputmode="numeric" autocomplete="off"')}${field('wasteCity','Ort',config.address.city,'text','readonly')}</div><div class="waste-bin-toggles">${wasteBins.map(bin=>`<label><input type="checkbox" name="wasteBin-${bin.id}" ${config.bins[bin.id]?'checked':''}><i class="waste-color waste-color-${bin.id}"></i>${esc(bin.name)}</label>`).join('')}</div><div class="field-row"><label class="field">Erinnern ab<select name="wasteReminderDays">${Array.from({length:8},(_,n)=>`<option value="${n}" ${config.reminderDays===n?'selected':''}>${n===0?'Am Abholtag':n===1?'Am Vortag':n+' Tage vorher'}</option>`).join('')}</select></label>${field('wasteReminderTime','Uhrzeit der Erinnerung',config.reminderTime,'time')}</div><p class="hint">Die jeweilige Abholung wird ab diesem Zeitpunkt hervorgehoben; am Abholtag den ganzen Tag.</p>${calendarFields(config)}<label class="field">Papiertermine<select name="wastePaperMode"><option value="alba" ${config.paperMode==='alba'?'selected':''}>Automatisch von ALBA Berlin</option><option value="manual" ${config.paperMode==='manual'?'selected':''}>Bestätigte Termine selbst hinterlegen</option></select></label><label class="field" data-waste-manual ${config.paperMode==='manual'?'':'hidden'}>Bestätigte Papiertermine · ein Datum je Zeile (JJJJ-MM-TT)<textarea name="wastePaperDates" rows="5" placeholder="JJJJ-MM-TT">${esc(config.paperDates.join('\n'))}</textarea></label><p class="hint">Automatischer Abruf einmal täglich (alle 24 Stunden), bei Fehlern neuer Versuch nach 15 Minuten. Änderungen werden automatisch in die Mülltermine im Kalender Familie übernommen. Feiertagsverschiebungen übernimmt die App aus den Anbieterterminen. Bei Ausfall bleiben frühere Abfragen sichtbar und werden als ungeprüft gekennzeichnet. Keine errechneten Ersatztermine.</p><p class="waste-save-note">Diese Einstellungen separat mit „Speichern & abrufen“ übernehmen.</p>`;
}
export function attachWasteSettings(form){
  const root=form.querySelector('#waste-settings');if(!root)return;
  const host=root.querySelector('[data-waste-settings-fields]'),status=root.querySelector('[data-waste-settings-status]'),save=root.querySelector('[data-waste-save]'),refresh=root.querySelector('[data-waste-refresh]');
  let revision=null,busy=false;
  function showProviders(snapshot){
    root.querySelector('[data-waste-provider-status]').innerHTML=(snapshot.statuses||[]).map(s=>`<div class="waste-provider-line"><strong>${esc(wasteBins.find(b=>b.id===s.bin)?.name)}</strong><span>${s.state==='ok'?'Verbunden':s.state==='manual'?'Eigene Termine':s.state==='pending'?'Wird geprüft …':s.state==='empty'?'Termine ausstehend':'Prüfen'}</span>${s.message?`<small>${esc(s.message)}</small>`:''}</div>`).join('');
    const status=root.querySelector('[data-waste-calendar-status]'),sync=snapshot.calendarSync;
    if(status&&sync){status.classList.toggle('is-error',sync.state==='error');status.textContent=sync.state==='error'?'iCloud: '+sync.message:sync.state==='syncing'?'iCloud-Termine werden abgeglichen …':sync.state==='ok'?'iCloud-Abgleich: '+new Intl.DateTimeFormat('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'}).format(new Date(sync.checkedAt)):sync.enabled?'iCloud-Abgleich steht aus.':'Automatische iCloud-Termine sind ausgeschaltet.';}
  }
  async function load(){
    if(busy)return;busy=true;save.disabled=refresh.disabled=true;
    try{const value=await wasteRequest('/settings',{token:settingsAccess.token});if(!root.isConnected)return;revision=value.revision;host.innerHTML=fields(value.config);showProviders(value.status);status.textContent='Zentral gespeichert · separater Speicherbutton für Müllabfuhr';}
    catch(error){if(root.isConnected)status.textContent=error.message;}
    finally{busy=false;if(root.isConnected)save.disabled=refresh.disabled=revision===null;}
  }
  const read=()=>validateWasteConfig({enabled:form.elements.wasteEnabled.checked,address:{street:form.elements.wasteStreet.value,houseNumber:form.elements.wasteHouseNumber.value,postalCode:form.elements.wastePostalCode.value,city:form.elements.wasteCity.value},bins:Object.fromEntries(wasteBins.map(b=>[b.id,form.elements['wasteBin-'+b.id].checked])),reminderDays:Number(form.elements.wasteReminderDays.value),reminderTime:form.elements.wasteReminderTime.value,paperMode:form.elements.wastePaperMode.value,paperDates:form.elements.wastePaperDates.value.split(/[\s,;]+/).filter(Boolean),calendar:{enabled:form.elements.wasteCalendarEnabled.checked,daysBefore:Number(form.elements.wasteCalendarDays.value),time:form.elements.wasteCalendarTime.value,duration:Number(form.elements.wasteCalendarDuration.value),titles:Object.fromEntries(wasteBins.map(bin=>[bin.id,form.elements['wasteCalendarTitle-'+bin.id].value]))}});
  root.addEventListener('change',event=>{if(event.target.name==='wastePaperMode')root.querySelector('[data-waste-manual]').hidden=event.target.value!=='manual';});
  root.addEventListener('click',async event=>{
    const button=event.target.closest('[data-waste-save],[data-waste-refresh],[data-waste-reload]');if(!button||busy)return;
    if(button.hasAttribute('data-waste-reload')){void load();return;}
    let value;
    try{value=button===save?{revision,config:read()}:{};}catch(error){status.textContent=error.message;toast(error.message);return;}
    busy=true;save.disabled=refresh.disabled=true;status.textContent=button===save?'Wird zentral gespeichert …':'Anbieter werden geprüft …';
    try{
      const result=await wasteRequest(button===save?'/settings':'/refresh',{token:settingsAccess.token,value});
      if(!root.isConnected)return;if(button===save)revision=result.revision;
      showProviders(result.status||result);status.textContent=button===save?'Für alle Bildschirme gespeichert · Anbieterabruf läuft.':'Abruf angefordert · höchstens einmal pro Minute.';
      toast(button===save?'Müllabfuhr gespeichert':'Abholtermine werden geprüft');
    }catch(error){if(root.isConnected)status.textContent=error.message;}
    finally{busy=false;if(root.isConnected)save.disabled=refresh.disabled=false;}
  });
  const timer=setInterval(async()=>{if(!root.isConnected){clearInterval(timer);return;}if(busy||document.visibilityState==='hidden'||root.closest('[hidden]'))return;try{showProviders(await wasteRequest());}catch{}},5000);
  void load();
}
