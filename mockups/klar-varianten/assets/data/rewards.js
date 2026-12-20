import { organizer } from './store.js';
import { familyPeople } from './rewards-model.js';
import { recordId } from './record-id.js';
import { today } from '../dates.js';
export { familyPeople, rewardPeople, createRewardStore, createRewardDemo } from './rewards-model.js';
let shared = organizer.data;
window.addEventListener('family-rewards',() => {shared = organizer.data;});
const summarize = entries => {
  const counts = familyPeople.map(p => ({...p,count:entries.filter(e => e.person === p.id).reduce((sum,e) => sum + e.count,0)}));
  const total = counts.reduce((sum,p) => sum + p.count,0), max = Math.max(...counts.map(p => p.count));
  return {counts,total,leaders:max ? counts.filter(p => p.count === max) : []};
};
export const rewards = {
  people:familyPeople,
  get data() {return {version:1,example:false,...shared};},
  get available() {return organizer.available;},
  activity(id) {return this.data.activities.find(a => a.id === id) || this.data.activities[0];},
  entries(activity,month) {return this.data.entries.filter(e => e.activity === activity && e.date.slice(0,7) === month && e.count);},
  summary(activity,month) {return summarize(this.entries(activity,month));},
  yearSummary(activity,year) {return summarize(this.data.entries.filter(e => e.activity === activity && e.date.slice(0,4) === String(year)));},
  dayCounts(activity,date) {return Object.fromEntries(familyPeople.map(p => [p.id,this.data.entries.filter(e => e.activity === activity && e.date === date && e.person === p.id).reduce((sum,e) => sum + e.count,0)]));},
  wins(activity) {return [...new Set(this.data.entries.filter(e => e.activity === activity && e.count && e.date.slice(0,7) < today().slice(0,7)).map(e => e.date.slice(0,7)))].sort().reverse().map(month => ({month,...this.summary(activity,month)}));},
  changeEntry(activity,date,person,delta) {return organizer.changeReward(activity,date,person,delta);},
  async addActivity(name,goal = 30,id = recordId()) {
    const value = {id,name:String(name).trim(),goal,verb:'erledigt',icon:'check'};
    await organizer.put('activities',value,0);return {...value,saved:true};
  }
};
