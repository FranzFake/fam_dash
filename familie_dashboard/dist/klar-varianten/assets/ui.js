import { icon } from './icons.js';
export const $ = selector => document.querySelector(selector);
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const people = [{ id: 'family', name: 'Familie' }, { id: 'oskar', name: 'Oskar' }, { id: 'karl', name: 'Karl' }];
export const person = id => people.find(p => p.id === id) || people[0];
export const btn = (action, content, id = '', classes = '', title = '') => `<button type="button" data-action="${action}" data-id="${esc(id)}" class="${classes}"${title ? ` title="${esc(title)}" aria-label="${esc(title)}"` : ''}>${content}</button>`;
export const iconBtn = (action, name, title, id = '', classes = '') => btn(action, icon(name), id, 'icon-button ' + classes, title);
export const field = (name, text, value = '', type = 'text', attributes = '') => `<label class="field">${text}<input name="${name}" type="${type}" value="${esc(value)}" ${attributes}></label>`;
export const closeDialog = () => $('#modal').close();
export function dialog(title, content, wide = false) { const d = $('#modal'); d.classList.toggle('wide', wide); d.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>${iconBtn('close', 'close', 'Schließen')}</div>${content}`; if (!d.open) d.showModal(); }
let timer;
export function toast(text) { $('#toast').textContent = text; $('#toast').classList.add('visible'); clearTimeout(timer); timer = setTimeout(() => $('#toast').classList.remove('visible'), 3500); }
export function initDialogs() {
  document.addEventListener('click', event => { if (event.target.closest('[data-action="close"]')) closeDialog(); });
  $('#modal').addEventListener('click', event => { if (event.target === $('#modal')) { const r = $('#modal').getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) closeDialog(); } });
}
export function safeUrl(value) { try { const u = new URL(value, location.origin); return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u.href : ''; } catch { return ''; } }
export const themeControls = () => `${iconBtn('dim', 'dim', 'Langsames Abdunkeln vorführen')}${iconBtn('theme', 'moon', 'Zum Nachtmodus wechseln')}${iconBtn('shell-deactivate', 'power', 'Deaktivieren: Display ausschalten und mit PIN sperren')}`;
