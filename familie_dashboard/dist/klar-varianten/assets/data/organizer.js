export const categoriesDemo = () => [
  { id: 'supermarkt', name: 'Supermarkt', color: 'green', icon: 'shopping' },
  { id: 'drogerie', name: 'Drogerie', color: 'blue', icon: 'drop' },
  { id: 'baumarkt', name: 'Baumarkt', color: 'orange', icon: 'tools' }
];
export function upgradeOrganizer(d) {
  d.categories ||= categoriesDemo();
  d.shopping.forEach(item => { item.category ||= 'supermarkt'; item.quantity ||= ''; });
  d.tasks.forEach(task => { task.assignees ||= [task.person || 'family']; task.dueAt ||= ''; task.attention ||= 'glow'; });
  d.notes.forEach(note => { note.attention ||= note.animate ? 'glow' : note.important ? 'signal' : 'none'; if (note.attention === 'pulse') note.attention = 'glow'; });
  d.preferences ||= { schoolStyle: 'atelier', shoppingView: 'categories', taskView: 'board' };
  if (!d.organizerVersion) {
    d.shopping.push({ id: 'demo-drogerie', title: 'Sonnencreme', quantity: '1 Tube', category: 'drogerie', done: false }, { id: 'demo-drogerie2', title: 'Zahnpasta', quantity: '2 Stück', category: 'drogerie', done: false }, { id: 'demo-baumarkt', title: 'Blumenerde', quantity: '20 Liter', category: 'baumarkt', done: false });
    const unfinished = d.tasks.filter(t => !t.done);
    if (unfinished[0] && !unfinished[0].dueAt) unfinished[0].dueAt = new Date(Date.now() + 45 * 60000).toISOString();
    if (unfinished[1] && !unfinished[1].dueAt) unfinished[1].dueAt = new Date(Date.now() - 12 * 60000).toISOString();
    d.organizerVersion = 1;
  }
  return d;
}
export const assigneeLabel = id => ({ family: 'Familie', oskar: 'Oskar', karl: 'Karl' }[id] || id);
export const taskPeople = task => (task.assignees || [task.person || 'family']).map(assigneeLabel).join(', ');
export function taskState(task, now = Date.now()) { if (task.done) return 'done'; const due = Date.parse(task.dueAt); return !Number.isFinite(due) ? 'open' : due <= now ? 'overdue' : due - now <= 3600000 ? 'soon' : 'open'; }
export function countdown(task) {
  if (task.done) return 'Erledigt'; const due = Date.parse(task.dueAt); if (!Number.isFinite(due)) return 'Ohne Frist';
  const delta = due - Date.now(), amount = Math.max(1, Math.ceil(Math.abs(delta) / 60000));
  const value = Math.abs(delta) < 60000 ? Math.max(1, Math.ceil(Math.abs(delta) / 1000)) + ' Sek.' : amount >= 1440 ? Math.floor(amount / 1440) + (amount < 2880 ? ' Tag' : ' Tagen') : amount >= 60 ? Math.floor(amount / 60) + ' Std. ' + amount % 60 + ' Min.' : amount + ' Min.';
  return delta <= 0 ? 'Seit ' + value + ' überfällig' : 'Noch ' + value;
}
export function localInput(iso) {
  if (!iso) return ''; const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)); return parts.replace(' ', 'T');
}
export function inputToISO(value) {
  if (!value) return ''; const naive = Date.parse(value + 'Z'); if (!Number.isFinite(naive)) return '';
  let result = naive;
  for (let i = 0; i < 3; i++) {
    const offsetName = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Berlin', timeZoneName: 'shortOffset' }).formatToParts(new Date(result)).find(p => p.type === 'timeZoneName').value;
    const offset = /GMT([+-])(\d+)(?::(\d+))?/.exec(offsetName); const minutes = offset ? (Number(offset[2]) * 60 + Number(offset[3] || 0)) * (offset[1] === '+' ? 1 : -1) : 0;
    result = naive - minutes * 60000;
  }
  return localInput(new Date(result).toISOString()) === value ? new Date(result).toISOString() : '';
}
