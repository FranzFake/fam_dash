import { today } from '../dates.js';

export const familyPeople = [{id:'claudia',name:'Claudia',animal:'fox'},{id:'marco',name:'Marco',animal:'bear'},{id:'oskar',name:'Oskar',animal:'cat'},{id:'karl',name:'Karl',animal:'frog'}];
export const rewardPeople = familyPeople;
// A read-only view of confirmed central data; this module never stores entries.
export function createRewardView(read,people = familyPeople) {
  const summarize = entries => {
    const counts = people.map(p => ({...p,count:entries.filter(e => e.person === p.id).reduce((sum,e) => sum + e.count,0)}));
    const total = counts.reduce((sum,p) => sum + p.count,0), max = Math.max(...counts.map(p => p.count));
    return {counts,total,leaders:max ? counts.filter(p => p.count === max) : []};
  };
  return {
    people,
    get data() {return {version:1,example:false,...read()};},
    activity(id) {return this.data.activities.find(a => a.id === id) || this.data.activities[0];},
    entries(activity,month) {return this.data.entries.filter(e => e.activity === activity && e.date.slice(0,7) === month && e.count);},
    summary(activity,month) {return summarize(this.entries(activity,month));},
    yearSummary(activity,year) {return summarize(this.data.entries.filter(e => e.activity === activity && e.date.slice(0,4) === String(year)));},
    dayCounts(activity,date) {return Object.fromEntries(people.map(p => [p.id,this.data.entries.filter(e => e.activity === activity && e.date === date && e.person === p.id).reduce((sum,e) => sum + e.count,0)]));},
    wins(activity) {return [...new Set(this.data.entries.filter(e => e.activity === activity && e.count && e.date.slice(0,7) < today().slice(0,7)).map(e => e.date.slice(0,7)))].sort().reverse().map(month => ({month,...this.summary(activity,month)}));}
  };
}
