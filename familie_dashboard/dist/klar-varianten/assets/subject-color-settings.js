import { store } from './data/store.js';
import { subjects, subjectPresentation } from './data/subjects.js';
import { subjectColors, defaultSubjectColor, validSubjectColorKey } from './data/subject-colors.js';
import { usedTimetableSubjects } from './data/timetable-subjects.js';
import { webuntis } from './data/webuntis.js';
import { liveEvents } from './data/school-events.js';
import { today } from './dates.js';
import { esc } from './ui.js';
import { icon } from './icons.js';

const drafts = new WeakMap();
export function subjectColorFields() {
  return `<fieldset class="subject-color-settings"><legend>Fächerfarben</legend><p class="hint">Gleiche Fächer haben in beiden Stundenplänen dieselbe Farbe, auch bei WebUntis. Änderungen mit „Speichern“ für alle Bildschirme übernehmen.</p><details data-subject-colors><summary>${icon('palette')} Farben der Fächer festlegen ${icon('down')}</summary><div class="subject-color-list"></div><p class="hint" data-subject-color-status role="status"></p><div class="subject-color-add"><label class="field">Weiteres Fach<input type="text" data-subject-color-name maxlength="100" placeholder="Fachname wie im Stundenplan" autocomplete="off"></label><button type="button" data-subject-color-add>${icon('plus')} Hinzufügen</button></div><button type="button" class="text-button" data-reset-subject-colors>Alle Standardfarben wiederherstellen</button></details></fieldset>`;
}

function render(form) {
  const draft = drafts.get(form);
  const names = usedTimetableSubjects(store.data.timetables,[...Object.keys(subjects),...(store.data.settings.timetableSubjects || []),...draft.names],Object.keys(draft.colors));
  draft.names = names;
  form.querySelector('.subject-color-list').innerHTML = names.map(name => {
    const {key,label} = subjectPresentation(name), color = draft.colors[key] || defaultSubjectColor(name);
    return `<div class="subject-color-choice"><label><input type="color" value="${color}" data-subject-color="${esc(key)}" aria-label="Farbe für ${esc(label)}"><span><strong>${esc(label)}</strong><output>${color.toUpperCase()}</output></span></label><button type="button" class="icon-button" data-reset-subject-color="${esc(key)}" aria-label="Standardfarbe für ${esc(label)}" title="Standardfarbe" ${Object.hasOwn(draft.colors,key) ? '' : 'disabled'}>${icon('refresh')}</button></div>`;
  }).join('');
}

function preview(form) {
  window.dispatchEvent(new CustomEvent('subject-colors-preview',{detail:readSubjectColors(form)}));
}

export function refreshSubjectColors(form, additions = []) {
  const draft = drafts.get(form);if (!draft) return;
  draft.additions = usedTimetableSubjects({},draft.additions,additions);
  draft.names = usedTimetableSubjects({},draft.names,additions);render(form);
}

export function readSubjectColors(form) { return subjectColors(drafts.get(form)?.colors); }

export function attachSubjectColors(form) {
  drafts.set(form,{colors:subjectColors(store.data.settings.subjectColors),names:[],additions:[]});render(form);
  const section = form.querySelector('[data-subject-colors]'), status = section.querySelector('[data-subject-color-status]');
  let loaded = false;
  section.addEventListener('toggle',async () => {
    if (!section.open || loaded) return;loaded = true;
    status.textContent = 'WebUntis-Fächer werden geprüft …';
    try {
      const result = await webuntis.status();
      const ids = ['oskar','karl'].filter(id=>result.apiVersion === 2 && result.accounts?.[id]?.connected && result.accounts[id].scope === 'student');
      // Only the confirmed personal plans for this week, never a school-wide catalog.
      const plans = await Promise.allSettled(ids.map(id=>webuntis.timetable(id,today())));
      if (!form.isConnected) return;
      const names = plans.flatMap(result=>result.status === 'fulfilled' && result.value.scope === 'student' ? liveEvents(result.value.plan).map(event=>event.title) : []);
      refreshSubjectColors(form,names);
      status.textContent = plans.some(result=>result.status === 'rejected' || result.value.scope !== 'student') ? 'Ein WebUntis-Plan ist nicht verfügbar. Fehlende Fächer können unten ergänzt werden.' : '';
    } catch { if (form.isConnected) status.textContent = 'WebUntis ist nicht erreichbar. Fehlende Fächer können unten ergänzt werden.'; }
  });
  const update = input => {
    const draft = drafts.get(form), key = input.dataset.subjectColor;
    draft.colors[key] = input.value.toLowerCase();
    const row = input.closest('.subject-color-choice');
    row.querySelector('output').textContent = input.value.toUpperCase();
    row.querySelector('[data-reset-subject-color]').disabled = false;preview(form);
  };
  for (const name of ['input','change']) form.addEventListener(name,event=>{if (event.target.matches('[data-subject-color]')) update(event.target);});
  const add = () => {
    const input = form.querySelector('[data-subject-color-name]'), value = input.value.trim();
    input.setCustomValidity('');
    if (!value || !validSubjectColorKey(value)) {input.setCustomValidity('Bitte einen Fachnamen eingeben.');input.reportValidity();return;}
    if (drafts.get(form).names.length >= 500) {input.setCustomValidity('Es sind höchstens 500 Fächer möglich.');input.reportValidity();return;}
    refreshSubjectColors(form,[value]);input.value = '';status.textContent = `Fach „${subjectPresentation(value).label}“ ergänzt. Farbe auswählen und speichern.`;
  };
  form.addEventListener('click',event=>{
    if (event.target.closest('[data-subject-color-add]')) add();
    const reset = event.target.closest('[data-reset-subject-color]');
    if (reset) {delete drafts.get(form).colors[reset.dataset.resetSubjectColor];render(form);preview(form);}
    if (event.target.closest('[data-reset-subject-colors]')) {drafts.get(form).colors = {};render(form);preview(form);}
  });
  form.querySelector('[data-subject-color-name]').addEventListener('keydown',event=>{if (event.key === 'Enter') {event.preventDefault();add();}});
}

export function subjectColorNames(form) {
  const draft = drafts.get(form);if (!draft) return [];
  return usedTimetableSubjects({},draft.additions,draft.names.filter(name=>Object.hasOwn(draft.colors,subjectPresentation(name).key)));
}
