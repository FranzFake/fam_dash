// All lengths describe the timed area below the sticky date/all-day headers.
// Retain one elapsed hour where possible without scrolling past the end of the day.
export function dynamicCalendarLayout({from, to, now, viewportHeight, maxHeight = 72, followToday = true}) {
  const span = to - from;
  if (!Number.isFinite(span) || span <= 0 || !Number.isFinite(viewportHeight) || viewportHeight <= 0) return null;
  const maximum = Number.isFinite(maxHeight) ? Math.min(72, Math.max(32, maxHeight)) : 72;
  const firstHour = followToday && Number.isFinite(now) ? Math.max(from, Math.min(to - 1, now - 1)) : from;
  // Round down so fractional grid tracks do not create an initial scrollbar.
  const hourHeight = Math.floor(Math.min(maximum, viewportHeight / (to - firstHour)) * 1000) / 1000;
  const preferredScrollTop = (firstHour - from) * hourHeight;
  const maxScrollTop = Math.max(0, span * hourHeight - viewportHeight);
  return {hourHeight, scrollTop: Math.min(preferredScrollTop, maxScrollTop)};
}
