import { subjectPresentation } from '../mockups/klar-varianten/assets/data/subjects.js';

const clean = value => String(value || '').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,500);
const joined = values => [...new Set(values.map(clean).filter(Boolean))].sort().join(' / ');
const names = values => joined((Array.isArray(values)?values:[]).map(v=>v.longname || v.longName || v.name));
const hhmm = value => {const n=Number(value);return Number.isInteger(n)&&n>=0&&n<2400&&n%100<60?String(n).padStart(4,'0').replace(/(..)(..)/,'$1:$2'):'';};
const signature = r => JSON.stringify([r.start,r.end,r.key,r.room,r.teacher,r.group,r.cancelled,r.changed,r.info]);

// Keep actual lessons, not the display matrix (which repeats double periods).
// Stable IDs help match moves, but do not make duplicate/split records changes.
export function changeSnapshot(raw, date) {
  const map = new Map();
  for (const r of Array.isArray(raw)?raw:[]) {
    if (String(r.date)!==date.replaceAll('-','')) continue;
    const start=hhmm(r.startTime),end=hhmm(r.endTime);if (!start||!end||end<=start) continue;
    const subject=subjectPresentation(names(r.su)||'Unterricht');
    const row={id:Number.isSafeInteger(r.id)?String(r.id):'',start,end,key:subject.key,subject:subject.label,room:names(r.ro),teacher:names(r.te),group:clean(r.sg||r.studentgroup),cancelled:r.code==='cancelled',changed:!!(r.substText||r.substtext||[...(r.ro||[]),...(r.te||[])].some(v=>Number(v.orgid??v.orgId)>0&&Number(v.orgid??v.orgId)!==Number(v.id))),info:joined([r.lstext,r.info,r.substText,r.substtext])};
    const key=signature(row);if (!map.has(key)||row.id<map.get(key).id) map.set(key,row);
  }
  return [...map.values()].sort((a,b)=>signature(a).localeCompare(signature(b)));
}

export function timetableChanges(before, after) {
  const available=Array.isArray(before), unused=new Set(available?before:[]), changes=[];
  const push=(row,details)=>{if(details.length)changes.push({start:row.start,end:row.end,subject:row.subject,details:[...new Set(details)]});};
  // Match unchanged rows first so parallel groups never steal each other's match.
  const matched=new Map();
  for(const row of after){const same=[...unused].find(v=>signature(v)===signature(row));if(same){unused.delete(same);matched.set(row,same);}}
  for(const row of after){
    let old=matched.get(row);
    const unique=predicate=>{const found=[...unused].filter(predicate);return found.length===1?found[0]:null;};
    if(!old) old=(row.id&&unique(v=>v.id===row.id))||unique(v=>v.start===row.start&&v.end===row.end&&v.key===row.key&&v.group===row.group)||unique(v=>v.start===row.start&&v.end===row.end&&v.group===row.group)||unique(v=>v.key===row.key&&v.group===row.group&&after.filter(n=>n.key===row.key&&n.group===row.group).length===1);
    if(old) unused.delete(old);
    const details=[];
    if(row.cancelled) details.push('Fällt aus');
    if(old){
      if(old.cancelled&&!row.cancelled) details.push('Findet wieder statt');
      if(old.key!==row.key) details.push(`Fach: ${old.subject} → ${row.subject}`);
      if(old.start!==row.start||old.end!==row.end) details.push(`Zeit: ${old.start}–${old.end} → ${row.start}–${row.end}`);
      for(const [key,label] of [['room','Raum'],['teacher','Lehrkraft']]) if(old[key]!==row[key]) details.push(`${label}: ${old[key]||'nicht angegeben'} → ${row[key]||'nicht angegeben'}`);
      if(row.info&&row.info!==old.info) details.push(row.info);
    }else if(available&&!row.cancelled) details.push('Zusätzlicher Unterricht',...(row.room?[`Raum: ${row.room}`]:[]),...(row.teacher?[`Lehrkraft: ${row.teacher}`]:[]));
    if(row.changed){
      if(!details.length) details.push('Von WebUntis als geändert gemeldet');
      if(!old&&row.room) details.push(`Raum: ${row.room}`);
      if(!old&&row.teacher) details.push(`Lehrkraft: ${row.teacher}`);
      if(row.info) details.push(row.info);
    }else if(row.cancelled&&row.info) details.push(row.info);
    push(row,details);
  }
  for(const old of unused) push(old,['Nicht mehr im aktuellen WebUntis-Plan enthalten']);
  // Split teaching with identical resulting information is one notice.
  return [...new Map(changes.map(c=>[JSON.stringify(c),c])).values()].sort((a,b)=>a.start.localeCompare(b.start)||a.subject.localeCompare(b.subject));
}
