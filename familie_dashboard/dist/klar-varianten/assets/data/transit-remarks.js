// Bicycle carriage information adds noise to the children's transit directions.
export function visibleTransitRemarks(remarks = []) {
  return remarks.filter(remark => {
    if (!remark.text && !remark.summary) return false;
    const content = [remark.code,remark.text,remark.summary].filter(Boolean).join(' ');
    return !/fahrradmitnahme|fahrradbeförderung|radmitnahme|bicycles?[-\s]+(?:transport|carriage)/iu.test(content);
  });
}
