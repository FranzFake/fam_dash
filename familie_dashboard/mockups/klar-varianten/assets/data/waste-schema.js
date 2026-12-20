export const wasteBins = [
  {id:'rest',name:'Restmüll',provider:'BSR'},
  {id:'yellow',name:'Gelbe Tonne',provider:'BSR / Entsorger'},
  {id:'paper',name:'Papier',provider:'ALBA'}
];
export const wasteRefreshMs = 24*3600000;
export const wasteStaleMs = 36*3600000;
export const wasteCalendarDefaults = () => ({enabled:true,daysBefore:1,time:'20:00',duration:15,titles:{rest:'Restmülltonne rausstellen',yellow:'Gelbe Tonne rausstellen',paper:'Papiertonne rausstellen'}});
export const wasteDefaults = () => ({enabled:false,address:{street:'',houseNumber:'',postalCode:'',city:'Berlin'},bins:{rest:true,yellow:true,paper:true},reminderDays:1,reminderTime:'18:00',paperMode:'alba',paperDates:[],calendar:wasteCalendarDefaults()});
export const wasteDay = (date = new Date()) => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
export const validWasteDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value+'T12:00:00Z').toISOString().slice(0,10) === value;
export const shiftWasteDay = (day,n) => new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
export const wasteDistance = (day,today) => Math.round((Date.parse(day+'T12:00:00Z')-Date.parse(today+'T12:00:00Z'))/86400000);
export function validateWasteConfig(value) {
  const fail = () => {throw Error('Bitte Adresse, Tonnenarten und Erinnerung prüfen.');};
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.enabled !== 'boolean') fail();
  const text = (s,max) => {if(typeof s!=='string'||s.length>max||/[\x00-\x1f<>]/.test(s))fail();return s.trim();};
  const address={street:text(value.address?.street,120),houseNumber:text(value.address?.houseNumber,16),postalCode:text(value.address?.postalCode,5),city:text(value.address?.city,60)};
  if (value.enabled && (!address.street || !/^[\d\p{L} /.-]{1,16}$/u.test(address.houseNumber) || !/^\d{5}$/.test(address.postalCode) || address.city.toLowerCase()!=='berlin')) fail();
  if (!value.bins || wasteBins.some(b=>typeof value.bins[b.id]!=='boolean') || value.enabled && !wasteBins.some(b=>value.bins[b.id])) fail();
  if (!Number.isInteger(value.reminderDays)||value.reminderDays<0||value.reminderDays>7||typeof value.reminderTime!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(value.reminderTime)) fail();
  if (!['alba','manual'].includes(value.paperMode)||!Array.isArray(value.paperDates)||value.paperDates.length>500||value.paperDates.some(d=>!validWasteDate(d))) fail();
  const calendar=value.calendar===undefined?wasteCalendarDefaults():value.calendar;
  if(!calendar||typeof calendar.enabled!=='boolean'||!Number.isInteger(calendar.daysBefore)||calendar.daysBefore<0||calendar.daysBefore>7||typeof calendar.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(calendar.time)||!Number.isInteger(calendar.duration)||calendar.duration<5||calendar.duration>120)fail();
  const titles=Object.fromEntries(wasteBins.map(bin=>{const title=text(calendar.titles?.[bin.id],120);if(!title)fail();return [bin.id,title];}));
  return {enabled:value.enabled,address,bins:Object.fromEntries(wasteBins.map(b=>[b.id,value.bins[b.id]])),reminderDays:value.reminderDays,reminderTime:value.reminderTime,paperMode:value.paperMode,paperDates:[...new Set(value.paperDates)].sort(),calendar:{enabled:calendar.enabled,daysBefore:calendar.daysBefore,time:calendar.time,duration:calendar.duration,titles}};
}
export function wasteReminder(event,config,today,time) {
  const days=wasteDistance(event.date,today);
  return days===0 || days>0 && (days<config.reminderDays || days===config.reminderDays && time>=config.reminderTime);
}
