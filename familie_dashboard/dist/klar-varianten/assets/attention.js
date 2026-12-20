import { store, organizer } from './data/store.js';
import { $, esc, btn, iconBtn, toast } from './ui.js';
import { icon } from './icons.js';
import { taskState, taskPeople, countdown } from './data/organizer.js';
export const attentionModes = [
  ['none', 'Dezent', 'Nur Farbe und Markierung', 'notes'],
  ['signal', 'Signalleiste', 'Roter Rand und klare Kennzeichnung', 'bell'],
  ['glow', 'Lichtsaum', 'Roter, langsam atmender Lichtschein', 'sun'],
  ['blink', 'Blinksignal', 'Langsam blinkender Rand; Text bleibt ruhig', 'info'],
  ['focus', 'Fokuskarte', 'Groß in der Mitte, Umgebung grau', 'expand']
];
export function noteCard(n) {
  const active = n.important && !n.acknowledgedAt, attention = active ? n.attention || 'signal' : 'none';
  return `<article class="note ${esc(n.color)} ${active ? 'important' : ''} attention-${esc(attention)}"><div class="note-top">${btn('important', active ? '<i class="status-dot"></i>Wichtig' : n.acknowledgedAt ? icon('check') + ' Bestätigt' : 'Notiz', n.id, 'importance', 'Wichtig-Markierung umschalten')}${iconBtn('edit-note', 'edit', 'Notiz bearbeiten', n.id)}</div><h3>${esc(n.title)}</h3><p>${esc(n.text)}</p><div class="note-actions">${btn('notice-present', icon('expand') + ' Groß anzeigen', n.id, 'note-action')}${active ? btn('notice-ack', icon('check'), n.id, 'note-action', 'Hinweis bestätigen') : ''}</div></article>`;
}
export function attentionFields(n) {
  return `<fieldset class="attention-fieldset"><legend>Aufmerksamkeit</legend><div class="attention-picker">${attentionModes.map(([id, title, description, ic]) => `<label title="${description}"><input type="radio" name="attention" value="${id}" ${(n.attention || 'none') === id ? 'checked' : ''}>${icon(ic)}<span>${title}</span></label>`).join('')}</div><div class="attention-sample attention-${esc(n.attention || 'none')}"><strong>So erscheint der Hinweis</strong><small>Bei wichtigen Hinweisen aktiv. Animationen lassen sich über die Systemeinstellung reduzieren.</small></div></fieldset>`;
}
export function focusCard({ title, text, label = 'Wichtiger Hinweis', acknowledge, snooze, preview = false, source }) {
  if (document.documentElement.hasAttribute('data-display-lock')) return;
  let d = $('#notice-focus');
  if (!d) { d = document.createElement('dialog'); d.id = 'notice-focus'; d.className = 'notice-focus'; document.body.append(d); }
  d.setAttribute('aria-label', label);
  d.dataset.kind = source?.kind || '';d.dataset.id = source?.id || '';d.dataset.version = String(source?.version || 0);
  d.innerHTML = `<div class="focus-symbol">${icon('bell')}</div><span class="focus-eyebrow">${esc(label)}</span><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="focus-actions">${snooze ? '<button data-focus="snooze">In 10 Minuten erinnern</button>' : ''}<button class="primary" data-focus="ack">${preview ? 'Vorschau schließen' : 'Verstanden'}</button></div>`;
  d.oncancel = () => {}; // Escape hides the presentation; it does not acknowledge it.
  d.onclick = async e => {
    const button = e.target.closest('[data-focus]'), a = button?.dataset.focus;
    if (!a || button.disabled) return;
    const buttons = [...d.querySelectorAll('button')];buttons.forEach(b => b.disabled = true);
    try {if (a === 'snooze') await snooze?.();else await acknowledge?.();d.close();}
    catch (error) {toast(error.message);}
    finally {buttons.forEach(b => b.disabled = false);}
  };
  if (!d.open) d.showModal();
}
export function presentNote(id, preview = false) {
  const n = store.data.notes.find(n => n.id === id); if (!n) return;
  focusCard({ title: n.title, text: n.text, preview, source:{kind:'notes',id:n.id,version:n._version},acknowledge: preview ? undefined : async () => { await organizer.put('notes',{...n,acknowledgedAt:new Date().toISOString()},n._version);toast('Hinweis bestätigt'); }, snooze: preview ? undefined : () => organizer.put('notes',{...n,snoozedUntil:new Date(Date.now() + 600000).toISOString()},n._version) });
}
export function initAttention() {
  const automatic = new Set(), taskAlerts = new Set();
  const noteKey = n => n.id + ':' + (n.updatedAt || '') + ':' + (n.snoozedUntil || '');
  document.addEventListener('click', async e => {
    const t = e.target.closest('[data-action]'); if (!t) return; const a = t.dataset.action, id = t.dataset.id;
    if (a === 'notice-present') presentNote(id);
    if (a === 'notice-ack' && !t.disabled) {const n = store.data.notes.find(n => n.id === id);if (!n) return;t.disabled = true;try {await organizer.put('notes',{...n,acknowledgedAt:new Date().toISOString()},n._version);} catch (error) {toast(error.message);} finally {t.disabled = false;}}
  });
  document.addEventListener('change', e => { if (e.target.name === 'attention') { const sample = $('.attention-sample'); if (sample) sample.className = 'attention-sample attention-' + e.target.value; } });
  function check() {
    if (document.querySelector('dialog[open]') || document.documentElement.classList.contains('dimming')) return;
    const n = store.data.notes.find(n => n.important && n.attention === 'focus' && !n.acknowledgedAt && !(Date.parse(n.snoozedUntil) > Date.now()) && !automatic.has(noteKey(n)));
    if (n) { automatic.add(noteKey(n)); presentNote(n.id); return; }
    const t = store.data.tasks.find(t => taskState(t) === 'overdue' && t.attention === 'focus' && !t.alertSeenAt && !taskAlerts.has(t.id + ':' + t.dueAt));
    if (t) {
      taskAlerts.add(t.id + ':' + t.dueAt);
      focusCard({ title: t.title, text: taskPeople(t) + '\n' + countdown(t), label: 'Aufgabe ist fällig',source:{kind:'tasks',id:t.id,version:t._version}, acknowledge: () => organizer.put('tasks',{...t,alertSeenAt:new Date().toISOString()},t._version), snooze: () => organizer.put('tasks',{...t,dueAt:new Date(Date.now() + 600000).toISOString(),alertSeenAt:''},t._version) });
    }
  }
  window.addEventListener('family-render', () => setTimeout(check, 50));
  window.addEventListener('family-data', () => {
    const focus = $('#notice-focus');
    if (focus?.open && ['notes','tasks'].includes(focus.dataset.kind)) {
      const record = store.data[focus.dataset.kind].find(r => r.id === focus.dataset.id);
      if (!record || record._version !== Number(focus.dataset.version)) focus.close();
    }
    setTimeout(check,50);
  });
  setInterval(check, 1000);
  setTimeout(check, 200);
}
