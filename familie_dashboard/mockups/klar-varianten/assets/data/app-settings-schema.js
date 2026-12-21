import { validSubjectColorKey, subjectColors } from './subject-colors.js';
import { validateWebUntisNotice } from './webuntis-notice-settings.js';
const invalid = () => Error('Ungültige App-Einstellungen. Bitte Eingaben prüfen.');
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function fields(value, allowed) {
  if (!object(value) || Object.keys(value).some(key => !allowed.includes(key))) throw invalid();
}
function text(value, max, required = false) {
  if (typeof value !== 'string' || value.length > max || /[\u0000-\u001f]/.test(value) || required && !value.trim()) throw invalid();
  return value.trim();
}
function integer(value, max) {
  if (!Number.isInteger(value) || value < 0 || value > max) throw invalid();
  return value;
}
function plan(value) {
  fields(value, ['school', 'className', 'periods', 'lessons', 'manualConfigured']);
  if (!Array.isArray(value.periods) || value.periods.length < 1 || value.periods.length > 30 || !Array.isArray(value.lessons) || value.lessons.length > 12) throw invalid();
  const periods = value.periods.map((period, i) => {
    fields(period, ['label', 'start', 'end', 'break']);
    const time = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!time.test(period.start) || !time.test(period.end) || period.end <= period.start || i > 0 && period.start < value.periods[i - 1].end || period.break !== undefined && typeof period.break !== 'boolean') throw invalid();
    return {label:text(period.label, 30, true),start:period.start,end:period.end,...(period.break ? {break:true} : {})};
  });
  const count = periods.filter(period => !period.break).length;
  if (count < 1 || count > 12 || value.lessons.length < count) throw invalid();
  const lessons = value.lessons.map(row => {
    if (!Array.isArray(row) || row.length !== 5) throw invalid();
    return row.map(lesson => {
      fields(lesson, ['subject','room','teacher']);
      return {subject:text(lesson.subject,100),room:text(lesson.room,40),teacher:text(lesson.teacher,80)};
    });
  });
  return {school:text(value.school,100,true),className:text(value.className,20,true),periods,lessons,manualConfigured:true};
}

export const sharedSettingKeys = ['homeUrl','location','idle','dim','nightDarkness','nightSurface','nightGray','hourHeight','dynamicHourHeightMax','rollingDays','allowCalendarWrites','calendarColors','householdColors','transit','timetableSubjects','subjectColors','webuntisNotice'];
const preferenceChoices = {schoolStyle:['atelier','heft','kontrast'],taskView:['board','people','timeline'],shoppingView:['categories','lists','market']};
function colors(value, ids) {
  fields(value, ids);
  if (ids.some(id => typeof value[id] !== 'string' || !/^#[0-9a-f]{6}$/i.test(value[id]))) throw invalid();
  return Object.fromEntries(ids.map(id => [id,value[id].toLowerCase()]));
}
// Explicit allowlist: credentials and organizer content never enter this endpoint.
export function validateAppSettings(value) {
  fields(value, [...sharedSettingKeys,'timetables','preferences','noteSettings']);
  const result = {};
  if (Object.hasOwn(value,'webuntisNotice')) result.webuntisNotice = validateWebUntisNotice(value.webuntisNotice);
  if (Object.hasOwn(value,'homeUrl')) {
    result.homeUrl = text(value.homeUrl,2000);
    if (result.homeUrl) {
      let url;
      try { url = new URL(result.homeUrl,'https://dashboard.invalid'); } catch { throw invalid(); }
      if (!['http:','https:'].includes(url.protocol) || url.username || url.password) throw invalid();
    }
  }
  for (const [key,max] of [['idle',15],['dim',60],['nightDarkness',100],['nightGray',100],['hourHeight',128],['dynamicHourHeightMax',72],['rollingDays',14]]) {
    if (!Object.hasOwn(value,key)) continue;
    if (key === 'hourHeight' && value[key] === 'dynamic') { result[key] = 'dynamic'; continue; }
    const n = integer(value[key],max);
    if (key === 'idle' && ![0,1,3,5,15].includes(n) || key === 'dim' && (n < 15 || n % 5) || key === 'hourHeight' && n !== 0 && n < 32 || key === 'dynamicHourHeightMax' && n < 32 || key === 'rollingDays' && n < 2) throw invalid();
    result[key] = n;
  }
  if (Object.hasOwn(value,'nightSurface')) {
    if (!['blue','gray'].includes(value.nightSurface)) throw invalid();
    result.nightSurface = value.nightSurface;
  }
  if (Object.hasOwn(value,'timetableSubjects')) {
    if (!Array.isArray(value.timetableSubjects) || value.timetableSubjects.length > 500) throw invalid();
    result.timetableSubjects = [...new Set(value.timetableSubjects.map(name=>text(name,100,true)))];
  }
  if (Object.hasOwn(value,'subjectColors')) {
    if (!object(value.subjectColors) || Object.keys(value.subjectColors).length > 500 || Object.entries(value.subjectColors).some(([key,color]) => !validSubjectColorKey(key) || typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))) throw invalid();
    result.subjectColors = subjectColors(value.subjectColors);
  }
  if (Object.hasOwn(value,'allowCalendarWrites')) {
    if (typeof value.allowCalendarWrites !== 'boolean') throw invalid();
    result.allowCalendarWrites = value.allowCalendarWrites;
  }
  for (const [key,ids] of [['calendarColors',['family','oskar','karl']],['householdColors',['claudia','marco','oskar','karl']]]) if (Object.hasOwn(value,key)) result[key] = colors(value[key],ids);
  if (Object.hasOwn(value,'location')) {
    result.location = text(value.location,80).replace(/\s+/g,' ');
    if (result.location && (result.location.length < 2 || /[<>]/.test(result.location))) throw invalid();
  }
  if (Object.hasOwn(value,'transit')) {
    const t = value.transit;
    fields(t,['origin','arrivalLead','boardingBuffer']); fields(t.arrivalLead,['default','oskar','karl']);
    const hasDefault = Object.hasOwn(t.arrivalLead,'default');
    const childLead = id => hasDefault && t.arrivalLead[id] === null ? null : integer(t.arrivalLead[id],90);
    result.transit = {origin:text(t.origin,200),arrivalLead:{...(hasDefault ? {default:integer(t.arrivalLead.default,90)} : {}),oskar:childLead('oskar'),karl:childLead('karl')},boardingBuffer:integer(t.boardingBuffer,15)};
  }
  if (Object.hasOwn(value,'timetables')) {
    fields(value.timetables,['oskar','karl']);
    result.timetables = Object.fromEntries(Object.entries(value.timetables).map(([id,value]) => [id,plan(value)]));
  }
  if (Object.hasOwn(value,'preferences')) {
    fields(value.preferences,Object.keys(preferenceChoices));
    result.preferences = Object.fromEntries(Object.entries(value.preferences).map(([key,v]) => {
      if (!preferenceChoices[key].includes(v)) throw invalid();
      return [key,v];
    }));
  }
  if (Object.hasOwn(value,'noteSettings')) {
    if (!object(value.noteSettings) || Object.keys(value.noteSettings).length > 500) throw invalid();
    result.noteSettings = Object.fromEntries(Object.entries(value.noteSettings).map(([id,v]) => {
      text(id,100,true);
      if (['__proto__','constructor','prototype'].includes(id)) throw invalid();
      fields(v,['important','attention']);
      if (typeof v.important !== 'boolean' || !['none','signal','glow','blink','focus'].includes(v.attention)) throw invalid();
      return [id,{important:v.important,attention:v.attention}];
    }));
  }
  return result;
}

export function mergeAppSettings(current, patch, onlyMissing = false) {
  const result = structuredClone(current);
  for (const key of sharedSettingKeys) if (Object.hasOwn(patch,key) && (!onlyMissing || !Object.hasOwn(result,key))) result[key] = structuredClone(patch[key]);
  for (const group of ['timetables','preferences','noteSettings']) for (const [id,value] of Object.entries(patch[group] || {})) {
    result[group] ||= {};
    if (!onlyMissing || !Object.hasOwn(result[group],id)) result[group][id] = structuredClone(value);
  }
  return result;
}

export function applyAppSettings(data, values) {
  for (const key of sharedSettingKeys) if (Object.hasOwn(values,key)) data.settings[key] = structuredClone(values[key]);
  for (const [id,plan] of Object.entries(values.timetables || {})) data.timetables[id] = structuredClone(plan);
  Object.assign(data.preferences,values.preferences);
  for (const note of data.notes) {
    const value = values.noteSettings?.[note.id];
    if (!value || note.important === value.important && note.attention === value.attention) continue;
    Object.assign(note,value,{acknowledgedAt:'',updatedAt:new Date().toISOString()});
  }
}

export function collectAppSettings(data, includeNoteSettings = true) {
  return validateAppSettings({
    ...Object.fromEntries(sharedSettingKeys.filter(key => Object.hasOwn(data.settings,key)).map(key => [key,data.settings[key]])),
    preferences:Object.fromEntries(Object.keys(preferenceChoices).map(key => [key,data.preferences[key]])),
    timetables:Object.fromEntries(Object.entries(data.timetables).map(([id,p]) => [id,{school:p.school,className:p.className,periods:p.periods,lessons:p.lessons,manualConfigured:true}])),
    ...(includeNoteSettings ? {noteSettings:Object.fromEntries(data.notes.map(n => [n.id,{important:!!n.important,attention:n.attention || 'none'}]))} : {})
  });
}

// Import configured legacy values only; opening a new browser must not publish examples.
export function legacyAppSettings(data, defaults) {
  const current = collectAppSettings(data), baseline = collectAppSettings(defaults), result = {};
  for (const key of sharedSettingKeys) if (Object.hasOwn(current,key) && JSON.stringify(current[key]) !== JSON.stringify(baseline[key])) result[key] = current[key];
  for (const group of ['timetables','preferences','noteSettings']) {
    const changed = Object.entries(current[group]).filter(([id,v]) => JSON.stringify(v) !== JSON.stringify(baseline[group][id]) || group === 'timetables' && data.timetables[id].manualConfigured);
    if (changed.length) result[group] = Object.fromEntries(changed);
  }
  return result;
}
