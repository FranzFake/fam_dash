import { store } from './data/store.js';
import { webUntisNoticeSettings, validateWebUntisNotice, webUntisNoticeModes } from './data/webuntis-notice-settings.js';
import { esc, field } from './ui.js';
import { icon } from './icons.js';

export function webUntisNoticeFields() {
  const s=webUntisNoticeSettings(store.data.settings.webuntisNotice);
  return `<section class="settings-panel untis-notice-settings" id="webuntis-notice-settings"><div class="settings-panel-title">${icon('bell')}<h2>Stundenplanänderungen am Morgen</h2></div><label class="untis-notice-toggle"><input type="checkbox" name="untisNoticeEnabled" ${s.enabled?'checked':''}> Änderungen automatisch prüfen und anzeigen</label><div class="field-row">${field('untisNoticeStart','Anzeigen ab',s.start,'time','required')}${field('untisNoticeEnd','Anzeigen bis',s.end,'time','required')}</div><label class="field">Darstellung<select name="untisNoticeMode">${webUntisNoticeModes.map(([id,title])=>`<option value="${id}" ${s.mode===id?'selected':''}>${esc(title)}</option>`).join('')}</select></label><div class="untis-notice-example attention-${s.mode}" data-untis-example><strong>${icon('school')} Stundenplan heute geändert</strong><span>Mathematik · 08:00–08:45</span><small>Raum: A1 → B2</small></div><button type="button" data-untis-preview>${icon('expand')} Darstellung testen</button><p class="hint">Montag bis Freitag · Zeit in Berlin. Der Server prüft im Zeitfenster alle fünf Minuten und speichert Vergleichspläne auch außerhalb des Zeitfensters. Hinweise nennen Ausfälle, Fach-, Zeit-, Raum- und Lehrkraftänderungen. Beim ersten Abruf werden nur ausdrücklich von WebUntis gemeldete Änderungen angezeigt. „Gesehen“ bestätigt einen Hinweis für alle Displays; neue Änderungen erscheinen erneut.</p><p class="hint" data-untis-check-status role="status">Prüfstatus wird geladen …</p></section>`;
}
export function readWebUntisNotice(form) {
  return validateWebUntisNotice({enabled:form.elements.untisNoticeEnabled.checked,start:form.elements.untisNoticeStart.value,end:form.elements.untisNoticeEnd.value,mode:form.elements.untisNoticeMode.value});
}
export function attachWebUntisNoticeSettings(form) {
  const update=()=>{form.querySelector('[data-untis-example]').className='untis-notice-example attention-'+form.elements.untisNoticeMode.value;};
  form.elements.untisNoticeMode.addEventListener('change',update);
  form.querySelector('[data-untis-preview]').addEventListener('click',()=>{
    const mode=form.elements.untisNoticeMode.value;
    if(mode==='focus'){
      const dialog=document.createElement('dialog');dialog.className='notice-focus untis-preview-dialog';dialog.setAttribute('aria-label','Vorschau des Stundenplanhinweises');
      dialog.innerHTML='<span class="focus-eyebrow">Vorschau · Stundenplan heute geändert</span><h2>Mathematik · 08:00–08:45</h2><p>Raum: A1 → B2</p><button type="button" class="primary">Vorschau schließen</button>';
      dialog.querySelector('button').onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
    }else{const example=form.querySelector('[data-untis-example]');example.scrollIntoView({block:'nearest'});example.animate([{transform:'scale(1)'},{transform:'scale(1.02)'},{transform:'scale(1)'}],{duration:450});}
  });
}
