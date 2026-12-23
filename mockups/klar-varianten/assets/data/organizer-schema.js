// Shared by the browser and the durable app API. No provider credentials belong here.
const invalid = () => Error('Ungültige App-Inhalte.');
const object = v => v && typeof v === 'object' && !Array.isArray(v);
export const recordKey = v => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v) && !['__proto__','constructor','prototype'].includes(v);
const text = (v, max, required = false) => {
  if (typeof v !== 'string' || v.length > max || (required && !v.trim()) || v.includes('\0')) throw invalid();
  return v;
};
const boolean = v => { if (typeof v !== 'boolean') throw invalid(); return v; };
const choice = (v, list) => { if (!list.includes(v)) throw invalid(); return v; };
const dateTime = v => { if (v === '' || v === undefined) return ''; if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(v) || !Number.isFinite(Date.parse(v))) throw invalid(); return new Date(v).toISOString(); };
export const validDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v + 'T12:00:00Z').toISOString().slice(0,10) === v;
export const appToday = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
export const shoppingAttributeKeys = ['weight','volume','type','brand','details'];
export const maxShoppingPresets = 2000;
export const shoppingNameKey = title => title.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('de-DE');
export const validShoppingRetention = hours => Number.isSafeInteger(hours) && hours >= 0 && hours <= 8760;
function shoppingAttributes(value = {}) {
  if (!object(value)) throw invalid();
  return Object.fromEntries(shoppingAttributeKeys.flatMap(key => {
    const field = text(value[key] ?? '',key === 'details' ? 160 : 60).trim();
    return field ? [[key,field]] : [];
  }));
}
function shoppingPreset(v) {
  if (!object(v)) throw invalid();
  return {title:text(v.title,120,true),...validateShoppingDetails(v)};
}
export function validateShoppingDetails(value) {
  if (!object(value)) throw invalid();
  return {quantity:text(value.quantity ?? '',50).trim(),attributes:shoppingAttributes(value.attributes)};
}
export function validateRecord(kind, v) {
  if (!object(v) || !recordKey(v.id)) throw invalid();
  const common = {id:v.id};
  if (kind === 'notes') return {...common,title:text(v.title,100,true),text:text(v.text,2000,true),color:choice(v.color,['yellow','blue','coral','green']),important:boolean(v.important),attention:choice(v.attention || 'none',['none','signal','glow','blink','focus']),updatedAt:dateTime(v.updatedAt),acknowledgedAt:dateTime(v.acknowledgedAt),snoozedUntil:dateTime(v.snoozedUntil)};
  if (kind === 'tasks') {
    const assignees = v.assignees || [v.person || 'family'];
    if (!Array.isArray(assignees) || !assignees.length || assignees.length > 20) throw invalid();
    return {...common,title:text(v.title,120,true),description:text(v.description || '',1500),assignees:[...new Set(assignees.map(p => text(p,120,true)))],dueAt:dateTime(v.dueAt),attention:choice(v.attention || 'glow',['none','glow','focus']),done:boolean(v.done),alertSeenAt:dateTime(v.alertSeenAt)};
  }
  if (kind === 'activities') {
    if (!Number.isInteger(v.goal) || v.goal < 1 || v.goal > 100) throw invalid();
    return {...common,name:text(v.name,60,true),verb:text(v.verb,60,true),icon:choice(v.icon,['dishes','laundry','trash','check']),goal:v.goal};
  }
  if (kind === 'categories') return {...common,name:text(v.name,50,true),color:choice(v.color,['green','blue','orange','purple','pink']),icon:choice(v.icon,['shopping','drop','tools','home'])};
  if (kind === 'shopping') {
    if (!recordKey(v.category)) throw invalid();
    return {...common,...shoppingPreset(v),category:v.category,priority:boolean(v.priority ?? false),done:boolean(v.done),completedAt:v.done ? dateTime(v.completedAt) : ''};
  }
  throw invalid();
}
export function validateEntry(v) {
  if (!object(v) || !recordKey(v.activity) || !recordKey(v.person) || !validDay(v.date) || !Number.isInteger(v.count) || v.count < 0 || v.count > 99) throw invalid();
  return {activity:v.activity,date:v.date,person:v.person,count:v.count};
}
export const entryKey = v => `${v.activity}:${v.date}:${v.person}`;
export const defaultActivities = () => [
  {id:'dishes',name:'Geschirrspüler',verb:'ausgeräumt',icon:'dishes',goal:30},
  {id:'laundry',name:'Wäsche',verb:'gewaschen',icon:'laundry',goal:12},
  {id:'trash',name:'Müll',verb:'rausgebracht',icon:'trash',goal:16}
];
export const defaultCategories = () => [
  {id:'supermarkt',name:'Supermarkt',color:'green',icon:'shopping'},
  {id:'drogerie',name:'Drogerie',color:'blue',icon:'drop'},
  {id:'baumarkt',name:'Baumarkt',color:'orange',icon:'tools'}
];
export const emptyOrganizer = () => ({apiVersion:1,revision:0,data:{notes:[],tasks:[],activities:defaultActivities().map(a => ({...a,_version:1})),entries:[],shopping:[],categories:defaultCategories().map(c => ({...c,_version:1})),shoppingPresets:[],shoppingRetentionHours:0}});
export function validateOrganizer(v, versions = false) {
  if (!object(v)) throw invalid();
  const result = {};
  for (const [kind,max] of [['notes',1000],['tasks',2000],['activities',100],['entries',50000],['shopping',5000],['categories',100]]) {
    // Upgrade existing central storage without importing anything from a device.
    const records = v[kind] === undefined ? (kind === 'shopping' ? [] : kind === 'categories' ? defaultCategories().map(c => ({...c,_version:1})) : undefined) : v[kind];
    if (!Array.isArray(records) || records.length > max) throw invalid();
    const keys = new Set();
    result[kind] = records.map(record => {
      const value = kind === 'entries' ? validateEntry(record) : validateRecord(kind,record), key = kind === 'entries' ? entryKey(value) : value.id;
      if (keys.has(key)) throw invalid(); keys.add(key);
      if (versions && kind !== 'entries') {
        if (!Number.isSafeInteger(record._version) || record._version < 1) throw invalid();
        value._version = record._version;
      }
      return value;
    });
  }
  if (!result.activities.length || result.entries.some(e => !result.activities.some(a => a.id === e.activity))) throw invalid();
  if (!result.categories.length || result.shopping.some(i => !result.categories.some(c => c.id === i.category))) throw invalid();
  const hours = v.shoppingRetentionHours ?? 0, presets = v.shoppingPresets ?? [];
  if (!validShoppingRetention(hours) || !Array.isArray(presets) || presets.length > maxShoppingPresets) throw invalid();
  result.shoppingRetentionHours = hours;
  result.shoppingPresets = presets.map(shoppingPreset);
  if (new Set(result.shoppingPresets.map(preset => shoppingNameKey(preset.title))).size !== result.shoppingPresets.length) throw invalid();
  return result;
}
export function organizerSnapshot(v) {
  if (v?.apiVersion !== 1 || !Number.isSafeInteger(v.revision) || v.revision < 0) throw invalid();
  return {apiVersion:1,revision:v.revision,data:validateOrganizer(v.data,true)};
}
