import { wasteBins, wasteDay, shiftWasteDay, wasteStaleMs } from '../mockups/klar-varianten/assets/data/waste-schema.js';

// Only publish confirmed dates. Failed providers keep their existing iCloud reminders.
export function wasteCalendarPlan(config,sources,now=Date.now()) {
  const from=wasteDay(new Date(now)),to=shiftWasteDay(from,61),events=new Map(),retainBins=[];
  if(config.enabled&&config.calendar.enabled)for(const bin of wasteBins.filter(bin=>config.bins[bin.id])){
    const manual=bin.id==='paper'&&config.paperMode==='manual';
    const source=sources[bin.id==='paper'?'alba':'bsr'];
    if(!manual&&(!source?.checkedAt||source.error||now-Date.parse(source.checkedAt)>wasteStaleMs)){retainBins.push(bin.id);continue;}
    const values=manual?config.paperDates.map(date=>({bin:'paper',date})):(source.events||[]).filter(event=>event.bin===bin.id);
    for(const pickup of values){
      const startDate=shiftWasteDay(pickup.date,-config.calendar.daysBefore);
      if(startDate<from||startDate>=to)continue;
      const minutes=Number(config.calendar.time.slice(0,2))*60+Number(config.calendar.time.slice(3))+config.calendar.duration;
      const endTime=String(Math.floor(minutes/60)%24).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
      const key=bin.id+'-'+pickup.date;
      events.set(key,{key,bin:bin.id,event:{title:config.calendar.titles[bin.id],allDay:false,startDate,endDate:shiftWasteDay(startDate,Math.floor(minutes/1440)),startTime:config.calendar.time,endTime,location:'',description:'Automatischer Müllabfuhrtermin · Abholung am '+pickup.date+'.\nZeit und Titel unter Einstellungen → Haushalt → Müllabfuhr ändern.'}});
    }
  }
  return {from,to,events:[...events.values()],retainBins};
}
