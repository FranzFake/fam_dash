import { dynamicCalendarLayout } from './data/calendar-layout.js';

// Keep as much of the remaining day visible as possible below the current time.
// Touch/wheel review temporarily pauses following so earlier appointments remain readable.
let pauseUntil = 0, observer;
const modalOpen = () => !!document.querySelector('dialog[open]');
export function resumeCalendarFollow() { pauseUntil = 0; }
export function sizeDynamicCalendar(scroller = document.querySelector('.calendar-time-layout')) {
  const grid = scroller?.querySelector('.dynamic-hours'), column = grid?.querySelector('.day-column');
  if (!column) return null;
  const header = grid.querySelector('.day-head').getBoundingClientRect().height;
  const allDay = grid.querySelector('.all-day-cell')?.getBoundingClientRect().height || 0;
  const margin = parseFloat(getComputedStyle(column).marginBottom) || 0;
  const now = new Date();
  const layout = dynamicCalendarLayout({from:Number(grid.dataset.from),to:Number(grid.dataset.to),now:now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600,viewportHeight:scroller.clientHeight - header - allDay - margin,maxHeight:Number(grid.dataset.maxHeight),followToday:!!grid.querySelector('.now-line')});
  if (!layout) return null;
  grid.style.setProperty('--hour-height', layout.hourHeight + 'px');
  const rowHeight = (Number(grid.dataset.to) - Number(grid.dataset.from)) * layout.hourHeight + margin;
  grid.style.gridTemplateRows = `${header}px ${grid.classList.contains('has-all-day') ? allDay + 'px ' : ''}${rowHeight}px`;
  grid.style.height = (header + allDay + rowHeight) + 'px';
  scroller.querySelector('.calendar-scroll-tail').style.height = layout.trailingHeight + 'px';
  return layout;
}
export function followCalendarNow(force = false) {
  if (modalOpen() || (!force && Date.now() < pauseUntil)) return;
  const scroller = document.querySelector('.calendar-time-layout');
  const dynamic = sizeDynamicCalendar(scroller);
  const line = scroller?.querySelector('.now-line');
  if (!line) return; // Other dates and the monthly view retain their normal scroll position.
  const viewport = scroller.getBoundingClientRect();
  const header = scroller.querySelector('.day-head')?.getBoundingClientRect().height || 0;
  const allDay = scroller.querySelector('.all-day-cell')?.getBoundingClientRect().height || 0;
  const contentY = line.getBoundingClientRect().top - viewport.top + scroller.scrollTop;
  const target = Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, dynamic ? dynamic.scrollTop : contentY - header - allDay - 26));
  scroller.scrollTop = target;
  const column = line.parentElement.getBoundingClientRect(), axis = scroller.querySelector('.time-head')?.getBoundingClientRect().width || 0;
  if (column.right < viewport.left + axis + 20) scroller.scrollLeft += column.left - viewport.left - axis;
  else if (column.left > viewport.right - 20) scroller.scrollLeft += column.right - viewport.right;
}
export function watchCalendarScroll(force = false) {
  observer?.disconnect();
  if (force) resumeCalendarFollow();
  followCalendarNow(force);
  const scroller = document.querySelector('.calendar-time-layout');
  if (scroller) {
    observer = new ResizeObserver(() => followCalendarNow());
    observer.observe(scroller);
    const dynamic = scroller.querySelector('.dynamic-hours');
    if (dynamic) observer.observe(dynamic);
    for (const element of scroller.querySelectorAll('.day-head,.all-day-cell')) observer.observe(element);
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) followCalendarNow(); });
for (const name of ['wheel','touchstart','pointerdown','keydown']) document.addEventListener(name, event => {
  if (event.target.closest?.('.calendar-time-layout')) pauseUntil = Date.now() + 45000;
}, {capture:true,passive:true});
