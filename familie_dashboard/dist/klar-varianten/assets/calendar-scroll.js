// Keep as much of the remaining day visible as possible below the current time.
// Touch/wheel review temporarily pauses following so earlier appointments remain readable.
let pauseUntil = 0, observer;
const modalOpen = () => !!document.querySelector('dialog[open]');
export function resumeCalendarFollow() { pauseUntil = 0; }
export function followCalendarNow(force = false) {
  if (modalOpen() || (!force && Date.now() < pauseUntil)) return;
  const scroller = document.querySelector('.calendar-time-layout');
  const line = scroller?.querySelector('.now-line');
  if (!line) return; // Other dates and the monthly view retain their normal scroll position.
  const viewport = scroller.getBoundingClientRect();
  const header = scroller.querySelector('.day-head')?.getBoundingClientRect().height || 0;
  const allDay = scroller.querySelector('.all-day-cell')?.getBoundingClientRect().height || 0;
  const contentY = line.getBoundingClientRect().top - viewport.top + scroller.scrollTop;
  const target = Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, contentY - header - allDay - 26));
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
  }
}
for (const name of ['wheel','touchstart','pointerdown','keydown']) document.addEventListener(name, event => {
  if (event.target.closest?.('.calendar-time-layout')) pauseUntil = Date.now() + 45000;
}, {capture:true,passive:true});
