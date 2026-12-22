import { calendarSubscriptions } from './data/calendar-subscriptions.js';
import { esc } from './ui.js';
import { icon } from './icons.js';

export function calendarSubscriptionsSection() {
  return `<section class="settings-panel" id="calendar-subscriptions">
    <div class="settings-panel-title">${icon('calendar')}<h2>Kalender-Abos</h2></div>
    <ul class="calendar-subscription-list" data-subscription-list></ul>
    <button type="button" data-subscription-action="berlin" disabled>Schulferien Berlin abonnieren</button>
    <details data-subscription-custom>
      <summary>Weiteren ICS-Kalender abonnieren</summary>
      <label class="field">Kalendername<input data-subscription-name maxlength="80" autocomplete="off"></label>
      <label class="field">ICS-Link<input data-subscription-url maxlength="2048" inputmode="url" autocomplete="off" spellcheck="false"></label>
      <button type="button" data-subscription-action="add" disabled>Kalender abonnieren</button>
    </details>
    <p class="hint" data-subscription-status role="status">Kalender-Abos werden geladen …</p>
  </section>`;
}

export function attachCalendarSubscriptions(form) {
  const panel = form.querySelector('#calendar-subscriptions');
  const list = panel.querySelector('[data-subscription-list]');
  const status = panel.querySelector('[data-subscription-status]');
  const name = panel.querySelector('[data-subscription-name]');
  const url = panel.querySelector('[data-subscription-url]');
  const berlinButton = panel.querySelector('[data-subscription-action="berlin"]');
  const addButton = panel.querySelector('[data-subscription-action="add"]');
  const formattedTime = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short' });
  let busy = false, snapshot;

  function update() {
    const subscriptions = snapshot?.subscriptions || [];
    list.hidden = !subscriptions.length;
    list.innerHTML = subscriptions.map(item => {
      const checked = item.checkedAt ? 'Aktualisiert am ' + formattedTime.format(new Date(item.checkedAt)) : '';
      const feedback = item.error ? item.error + (checked ? ' Letzter Stand bleibt sichtbar.' : '') : checked;
      return `<li><div><strong>${esc(item.name)}</strong><small>${esc(feedback)}</small></div><button type="button" data-subscription-action="remove" data-id="${esc(item.id)}" aria-label="${esc(item.name)} entfernen">Entfernen</button></li>`;
    }).join('');
    berlinButton.hidden = !!snapshot?.hasBerlin;
    berlinButton.disabled = addButton.disabled = !snapshot?.canAdd;
    panel.querySelector('[data-subscription-custom]').hidden = !!snapshot && !snapshot.canAdd;
  }

  async function run(action) {
    if (busy) return;
    busy = true;
    panel.setAttribute('aria-busy', 'true');
    panel.querySelectorAll('button').forEach(button => { button.disabled = true; });
    status.textContent = action?.action === 'remove' ? 'Abo wird entfernt …' : 'Kalender wird geladen …';
    try {
      snapshot = action ? await calendarSubscriptions.change(action) : await calendarSubscriptions.settings();
      if (!panel.isConnected) return;
      if (action?.action === 'add') {
        name.value = url.value = '';
        panel.querySelector('[data-subscription-custom]').open = false;
      }
      status.textContent = action?.action === 'remove' ? 'Abo entfernt.' : action ? 'Kalender abonniert.' : 'Abos gelten auf allen Bildschirmen und werden automatisch aktualisiert.';
    } catch (error) {
      if (!panel.isConnected) return;
      if (error.status === 401) window.dispatchEvent(new Event('settings-session-expired'));
      status.textContent = error.name === 'TimeoutError' ? 'Der Kalender hat nicht rechtzeitig geantwortet.' : error.message;
    } finally {
      busy = false;
      if (panel.isConnected) { panel.setAttribute('aria-busy', 'false'); update(); }
    }
  }

  function addCalendar() {
    if (addButton.disabled) return;
    if (!name.value.trim()) { status.textContent = 'Bitte einen Kalendernamen eingeben.'; name.focus(); return; }
    if (!url.value.trim()) { status.textContent = 'Bitte den ICS-Link eingeben.'; url.focus(); return; }
    void run({ action: 'add', name: name.value, url: url.value });
  }
  panel.addEventListener('click', event => {
    const button = event.target.closest('[data-subscription-action]');
    if (!button) return;
    if (button.dataset.subscriptionAction === 'add') addCalendar();
    if (button.dataset.subscriptionAction === 'berlin') void run({ action: 'berlin' });
    if (button.dataset.subscriptionAction === 'remove') void run({ action: 'remove', id: button.dataset.id });
  });
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || ![name, url].includes(event.target)) return;
    event.preventDefault();
    addCalendar();
  });
  void run();
}
