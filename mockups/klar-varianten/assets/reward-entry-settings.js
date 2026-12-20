import { organizer } from './data/store.js';
import { settingsAccess } from './data/settings-access.js';
import { rewards } from './data/rewards.js';
import { entryKey } from './data/organizer-schema.js';
import { today, label, monthShift, validDate } from './dates.js';
import { esc, toast } from './ui.js';
import { icon } from './icons.js';

const states = new WeakMap(), pageSize = 30;
const options = (values,selected,placeholder = '') => (placeholder ? `<option value="">${placeholder}</option>` : '') + values.map(item=>`<option value="${esc(item.id)}" ${item.id === selected ? 'selected' : ''}>${esc(item.name)}</option>`).join('');
export function rewardEntrySettingsSection() {
  const activities = organizer.data.activities;
  return `<section class="settings-panel reward-entry-settings" id="reward-entry-settings"><div class="settings-panel-title">${icon('trophy')}<h2>Belohnungen · Einträge verwalten</h2></div><p class="hint">Im Dashboard kann nur heute eingetragen oder geändert werden. Hier lassen sich auch vergangene und zukünftige Tage korrigieren. Jeder Eintrag wird einzeln sofort zentral gespeichert.</p><div class="reward-admin-filters"><label class="field">Monat<input type="month" value="${today().slice(0,7)}" data-reward-filter="month"></label><label class="field">Tätigkeit<select data-reward-filter="activity">${options(activities,'','Alle Tätigkeiten')}</select></label><label class="field">Person<select data-reward-filter="person">${options(rewards.people,'','Alle Personen')}</select></label><button type="button" data-reward-admin-action="reload">${icon('refresh')} Liste neu laden</button></div><details class="reward-admin-add"><summary>${icon('plus')} Eintrag hinzufügen</summary><div class="reward-admin-add-fields"><label class="field">Datum<input type="date" value="${today()}" data-reward-new="date"></label><label class="field">Tätigkeit<select data-reward-new="activity">${options(activities,'dishes')}</select></label><label class="field">Person<select data-reward-new="person">${options(rewards.people,'')}</select></label><label class="field">Anzahl<input type="text" inputmode="numeric" value="1" maxlength="2" data-reward-new="count" aria-label="Anzahl für neuen Eintrag"></label><button type="button" class="primary" data-reward-admin-action="add">${icon('plus')} Hinzufügen</button></div></details><p class="reward-admin-status" role="status" aria-live="polite"></p><div class="reward-admin-list"></div><div class="reward-admin-pagination"></div></section>`;
}

function status(section,text,error = false) {
  const target = section.querySelector('.reward-admin-status');
  target.textContent = text;target.classList.toggle('is-error',error);
}
function countValue(input,allowZero) {
  const value = input.value.trim();
  if (!/^\d{1,2}$/.test(value) || Number(value) < (allowZero ? 0 : 1)) throw Error(`Bitte eine ganze Anzahl zwischen ${allowZero ? '0' : '1'} und 99 eingeben.`);
  return Number(value);
}
function renderList(section) {
  const state = states.get(section), data = organizer.data, filtered = data.entries.filter(entry=>entry.count > 0 && entry.date.slice(0,7) === state.month && (!state.activity || entry.activity === state.activity) && (!state.person || entry.person === state.person)).sort((a,b)=>b.date.localeCompare(a.date) || a.activity.localeCompare(b.activity) || a.person.localeCompare(b.person));
  const pages = Math.max(1,Math.ceil(filtered.length/pageSize));state.page = Math.min(state.page,pages-1);
  section.querySelector('.reward-admin-list').innerHTML = filtered.length ? `<div class="reward-admin-table-wrap"><table class="reward-admin-table"><caption>${filtered.length} Einträge · ${label(state.month+'-01',{month:'long',year:'numeric'})}</caption><thead><tr><th scope="col">Datum</th><th scope="col">Tätigkeit</th><th scope="col">Person</th><th scope="col">Anzahl</th><th scope="col">Aktionen</th></tr></thead><tbody>${filtered.slice(state.page*pageSize,(state.page+1)*pageSize).map(entry=>{
    const key = entryKey(entry), draft = state.drafts.get(key), person = rewards.people.find(p=>p.id === entry.person), activity = data.activities.find(a=>a.id === entry.activity);
    return `<tr data-reward-admin-entry="${esc(key)}" data-activity="${esc(entry.activity)}" data-date="${entry.date}" data-person="${esc(entry.person)}" data-count="${draft?.expectedCount ?? entry.count}"><td><time datetime="${entry.date}">${label(entry.date,{day:'2-digit',month:'2-digit',year:'numeric'})}</time>${entry.date === today() ? '<small>Heute</small>' : ''}</td><td>${esc(activity?.name || entry.activity)}</td><td>${esc(person?.name || entry.person)}</td><td><input type="text" inputmode="numeric" maxlength="2" value="${esc(draft?.value ?? entry.count)}" data-reward-admin-count aria-label="Anzahl für ${esc(person?.name || entry.person)}, ${esc(activity?.name || entry.activity)}, ${label(entry.date,{day:'numeric',month:'long'})}"></td><td><div class="reward-admin-row-actions"><button type="button" data-reward-admin-action="save">${icon('check')} Speichern</button><button type="button" data-reward-admin-action="remove" aria-label="Eintrag für ${esc(person?.name || entry.person)} am ${entry.date} entfernen">${icon('trash')} Entfernen</button></div></td></tr>`;
  }).join('')}</tbody></table></div>` : '<p class="reward-admin-empty">Keine Einträge für diese Auswahl.</p>';
  section.querySelector('.reward-admin-pagination').innerHTML = `<div><button type="button" data-reward-admin-action="prev-month" aria-label="Vorheriger Monat">${icon('left')}</button><span>${label(state.month+'-01',{month:'long',year:'numeric'})}</span><button type="button" data-reward-admin-action="next-month" aria-label="Nächster Monat">${icon('right')}</button></div><div><button type="button" data-reward-admin-action="prev-page" ${state.page === 0 ? 'disabled' : ''}>Zurück</button><span>Seite ${state.page+1} / ${pages}</span><button type="button" data-reward-admin-action="next-page" ${state.page+1 >= pages ? 'disabled' : ''}>Weiter</button></div>`;
}

export function attachRewardEntrySettings(form) {
  const section = form.querySelector('.reward-entry-settings');if (!section) return;
  const state = {month:today().slice(0,7),activity:'',person:'',page:0,drafts:new Map(),busy:false};states.set(section,state);renderList(section);
  async function save(entry,expectedCount) {
    if (state.busy) return;state.busy = true;
    section.querySelectorAll('button,input,select').forEach(input=>input.disabled = true);
    status(section,'Wird in der App gespeichert …');
    try {
      await organizer.setReward(entry,expectedCount,settingsAccess.token);
      if (!section.isConnected) return;
      state.drafts.delete(entryKey(entry));
      status(section,entry.count ? 'Eintrag zentral gespeichert · für alle Bildschirme' : 'Eintrag entfernt · für alle Bildschirme');
      renderList(section);
    } catch (error) {
      if (section.isConnected) status(section,error.message + (error.status === 409 ? ' Bitte die Liste neu laden.' : ''),true);
      if (error.status === 401) window.dispatchEvent(new Event('settings-session-expired'));
    } finally {
      state.busy = false;
      if (section.isConnected) {
        section.querySelectorAll('input,select,button:not([data-reward-admin-action="prev-page"]):not([data-reward-admin-action="next-page"])').forEach(input=>input.disabled = false);
        renderList(section);
      }
    }
  }
  section.addEventListener('input',event=>{
    if (!event.target.matches('[data-reward-admin-count]')) return;
    const row = event.target.closest('[data-reward-admin-entry]');
    state.drafts.set(row.dataset.rewardAdminEntry,{value:event.target.value,expectedCount:Number(row.dataset.count)});
  });
  section.addEventListener('change',event=>{
    const filter = event.target.dataset.rewardFilter;if (!filter || state.busy) return;
    if (filter === 'month' && !validDate(event.target.value+'-01')) {event.target.value = state.month;return;}
    state[filter] = event.target.value;state.page = 0;renderList(section);
  });
  section.addEventListener('keydown',event=>{
    if (event.key !== 'Enter' || event.target.tagName !== 'INPUT') return;
    event.preventDefault();
    const row = event.target.closest('[data-reward-admin-entry]');
    if (row) row.querySelector('[data-reward-admin-action="save"]').click();
    else if (event.target.matches('[data-reward-new]')) section.querySelector('[data-reward-admin-action="add"]').click();
  });
  section.addEventListener('click',async event=>{
    const button = event.target.closest('[data-reward-admin-action]');if (!button || state.busy) return;
    const action = button.dataset.rewardAdminAction;
    try {
      if (action === 'reload') {await organizer.refresh();state.drafts.clear();renderList(section);status(section,'Aktuelle Einträge aus der App geladen.');return;}
      if (action.endsWith('month')) {state.month = monthShift(state.month+'-01',action === 'prev-month' ? -1 : 1).slice(0,7);state.page = 0;section.querySelector('[data-reward-filter="month"]').value = state.month;renderList(section);return;}
      if (action.endsWith('page')) {state.page = Math.max(0,state.page + (action === 'prev-page' ? -1 : 1));renderList(section);return;}
      if (action === 'add') {
        const value = key=>section.querySelector(`[data-reward-new="${key}"]`).value;
        if (!validDate(value('date'))) throw Error('Bitte ein gültiges Datum auswählen.');
        const entry = {date:value('date'),activity:value('activity'),person:value('person'),count:countValue(section.querySelector('[data-reward-new="count"]'),false)};
        if (organizer.data.entries.some(e=>entryKey(e) === entryKey(entry) && e.count)) throw Error('Dieser Eintrag besteht bereits. Bitte die Anzahl in der Liste bearbeiten.');
        state.month = entry.date.slice(0,7);state.activity = '';state.person = '';state.page = 0;
        for (const key of ['month','activity','person']) section.querySelector(`[data-reward-filter="${key}"]`).value = state[key];
        await save(entry,0);return;
      }
      const row = button.closest('[data-reward-admin-entry]');if (!row) return;
      await save({activity:row.dataset.activity,date:row.dataset.date,person:row.dataset.person,count:action === 'remove' ? 0 : countValue(row.querySelector('[data-reward-admin-count]'),true)},Number(row.dataset.count));
    } catch (error) {status(section,error.message,true);toast(error.message);}
  });
}

window.addEventListener('family-rewards',()=>{
  const section = document.querySelector('.reward-entry-settings'), state = states.get(section);
  if (!section || !state || state.busy) return;
  if (state.drafts.size) status(section,'App-Daten wurden aktualisiert. Deine ungespeicherten Eingaben bleiben erhalten.');
  else renderList(section);
});
