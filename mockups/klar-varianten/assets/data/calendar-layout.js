// All lengths describe the timed area below the sticky date/all-day headers.
// Retain one elapsed hour while expanding the remaining hours to fill the view.
export function dynamicCalendarLayout({from, to, now, viewportHeight, maxHeight = 72, followToday = true}) {
  const span = to - from;
  if (!Number.isFinite(span) || span <= 0 || !Number.isFinite(viewportHeight) || viewportHeight <= 0) return null;
  const maximum = Number.isFinite(maxHeight) ? Math.min(72, Math.max(32, maxHeight)) : 72;
  const firstHour = followToday && Number.isFinite(now) ? Math.max(from, Math.min(to - 1, now - 1)) : from;
  // Round down so fractional grid tracks do not create an initial scrollbar.
  const hourHeight = Math.floor(Math.min(maximum, viewportHeight / (to - firstHour)) * 1000) / 1000;
  const scrollTop = (firstHour - from) * hourHeight;
  // After reaching the cap, leave enough room below the day to retain the 1 h margin.
  const trailingHeight = Math.max(0, viewportHeight + scrollTop - span * hourHeight);
  return {hourHeight, scrollTop, trailingHeight};
}
