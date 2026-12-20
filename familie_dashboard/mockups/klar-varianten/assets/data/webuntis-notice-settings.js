export const defaultWebUntisNotice = Object.freeze({enabled:true,start:'06:00',end:'10:00',mode:'signal'});
export const webUntisNoticeModes = [['none','Dezent'],['signal','Signalleiste'],['glow','Lichtsaum'],['blink','Blinkender Rand'],['focus','Große Fokuskarte']];
const time = /^([01]\d|2[0-3]):[0-5]\d$/;
export function validateWebUntisNotice(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k=>!['enabled','start','end','mode'].includes(k)) || typeof value.enabled !== 'boolean' || !time.test(value.start) || !time.test(value.end) || value.start >= value.end || !webUntisNoticeModes.some(([id])=>id === value.mode)) throw Error('WebUntis-Hinweis: gültiges Zeitfenster innerhalb eines Tages und Darstellung wählen.');
  return {enabled:value.enabled,start:value.start,end:value.end,mode:value.mode};
}
export const webUntisNoticeSettings = value => {try {return validateWebUntisNotice(value);} catch {return {...defaultWebUntisNotice};}};
const berlin = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function webUntisLocalTime(now = Date.now()) {
  const parts = Object.fromEntries(berlin.formatToParts(new Date(now)).map(p=>[p.type,p.value]));
  return {date:`${parts.year}-${parts.month}-${parts.day}`,time:`${parts.hour}:${parts.minute}`};
}
export function webUntisNoticeWindow(config, now = Date.now()) {
  const {date,time} = webUntisLocalTime(now), day = new Date(date+'T12:00:00Z').getUTCDay();
  return config.enabled && day >= 1 && day <= 5 && time >= config.start && time < config.end;
}
