import { organizer } from './store.js';
import { createRewardView } from './rewards-model.js';
import { recordId } from './record-id.js';
import { today } from '../dates.js';
export { familyPeople, rewardPeople } from './rewards-model.js';
export const rewards = {
  ...createRewardView(() => organizer.data),
  // Object spread evaluates getters, so keep the data getter live explicitly.
  get data() {return {version:1,example:false,...organizer.data};},
  get available() {return organizer.available;},
  changeEntry(activity,date,person,delta) {
    if (date !== today()) return Promise.reject(Object.assign(Error('Einträge und Änderungen sind hier nur für heute möglich. Andere Tage bitte in den Einstellungen bearbeiten.'),{status:403}));
    return organizer.changeReward(activity,date,person,delta);
  },
  async addActivity(name,goal = 30,id = recordId()) {
    const value = {id,name:String(name).trim(),goal,verb:'erledigt',icon:'check'};
    await organizer.put('activities',value,0);return {...value,saved:true};
  }
};
