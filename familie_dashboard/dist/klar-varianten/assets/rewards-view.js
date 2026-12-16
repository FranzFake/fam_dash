import { rewards } from './data/rewards.js';
import { today, label } from './dates.js';
import { esc } from './ui.js';
import { icon } from './icons.js';

export const monthLabel = month => label(month+'-01',{month:'long',year:'numeric'});
export function personCircle(person,classes='') {
  return `<span class="reward-person-circle ${classes}" data-reward-person="${esc(person.id)}" aria-hidden="true">${esc(person.name[0])}</span>`;
}
export function tallyMarks(count) {
  const strokes=['M6 4 5 24','M14 3 13 25','M22 4 21 24','M30 3 29 25','M2 23 34 6'];
  return `<span class="reward-tally-marks" aria-hidden="true">${count?Array.from({length:Math.ceil(count/5)},(_,i)=>`<svg class="reward-tally-group" data-count="${Math.min(5,count-i*5)}" viewBox="0 0 36 28" fill="none">${strokes.slice(0,Math.min(5,count-i*5)).map(d=>`<path d="${d}"/>`).join('')}</svg>`).join(''):'<span class="reward-tally-zero">–</span>'}</span>`;
}
export function tallyScore(summary) {
  return `<div class="reward-tally-score">${summary.counts.map(p=>`<div class="reward-tally-row" data-reward-person="${p.id}">${personCircle(p)}<div><span>${esc(p.name)}</span>${tallyMarks(p.count)}</div><strong aria-label="${p.count} Einsätze">${p.count}</strong></div>`).join('')}</div>`;
}
export function winnerChips(activity) {
  const source=rewards,history=source.wins(activity);
  return `<div class="reward-win-chips" title="Nur abgeschlossene Monate. Bei Gleichstand gewinnen alle mit dem Höchstwert.">${icon('trophy')}<span>Monatssiege</span>${source.people.map(p=>`<b class="${p.id}" data-reward-person="${p.id}">${p.name} ${history.filter(h=>h.leaders.some(l=>l.id===p.id)).length}</b>`).join('')}</div>`;
}
export function rewardCard() {
  const a=rewards.activity('dishes'),month=today().slice(0,7),href='./belohnungen.html';
  return `<section class="rewards-card reward-concept-duell" aria-label="Belohnungen · Monatsduell"><div class="reward-card-heading"><span>${icon('trophy')} Belohnungen</span><small>Monatswertung</small></div><a class="reward-card-body" href="${href}" aria-label="Belohnungen: Monatskalender öffnen"><div class="reward-activity-title">${icon(a.icon)}<div><h3>${esc(a.name)}</h3><span>${monthLabel(month)} · ${esc(a.verb)}</span></div>${icon('right')}</div>${tallyScore(rewards.summary(a.id,month))}</a><div class="reward-card-footer"><a href="${href}?tag=${today()}&eintragen=1">${icon('plus')} Heute eintragen</a><a href="${href}">Monatskalender ${icon('right')}</a></div></section>`;
}
