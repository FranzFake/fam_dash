import { validateRecord, validateEntry, defaultActivities, entryKey, validateOrganizer } from './organizer-schema.js';
import { createRewardDemo } from './rewards-model.js';

const normalizeEntries = entries => {
  const result = new Map();
  for (const entry of entries) {
    const value = validateEntry(entry), key = entryKey(value);
    if (result.has(key)) result.get(key).count += value.count;
    else result.set(key,value);
  }
  return [...result.values()];
};
export function legacyOrganizer(data,defaults,hasBrowserData,rewardData) {
  const legacy = {notes:[],tasks:[],activities:defaultActivities(),entries:[]};
  if (hasBrowserData) for (const kind of ['notes','tasks']) for (const record of data[kind]) {
    const value = validateRecord(kind,record), original = defaults[kind].find(r => r.id === value.id);
    if (original) {
      const before = validateRecord(kind,original), after = structuredClone(value);
      // Preserve changed deadlines too, including tasks that retained an example title.
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
    }
    legacy[kind].push(value);
  }
  if (rewardData?.version === 1 && Array.isArray(rewardData.activities) && Array.isArray(rewardData.entries)) {
    const entries = normalizeEntries(rewardData.entries);
    const lastDay = entries.map(e => e.date).sort().at(-1);
    const demo = createRewardDemo(lastDay);
    const canonical = rows => JSON.stringify([...rows].sort((a,b) => entryKey(a).localeCompare(entryKey(b))));
    // An untouched old mockup must not create invented household history.
    const untouched = rewardData.example && lastDay && canonical(entries) === canonical(normalizeEntries(demo.entries));
    legacy.activities = rewardData.activities.map(a => validateRecord('activities',a));
    if (!untouched) legacy.entries = entries;
  }
  return validateOrganizer(legacy);
}
