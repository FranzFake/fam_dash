export const trafficColors=Object.freeze({NORMAL:'#1967d2',SLOW:'#f29900',TRAFFIC_JAM:'#d93025'});

function validIntervals(path,intervals){
  if(!Array.isArray(path)||path.length<2||!Array.isArray(intervals))return [];
  const sorted=intervals.filter(interval=>interval&&Object.hasOwn(trafficColors,interval.speed)&&Number.isInteger(interval.start)&&Number.isInteger(interval.end)&&interval.start>=0&&interval.end>interval.start&&interval.end<path.length).map(({start,end,speed})=>({start,end,speed})).sort((a,b)=>a.start-b.start||a.end-b.end);
  const result=[];
  for(const interval of sorted)if(!result.length||interval.start>=result.at(-1).end)result.push(interval);
  return result;
}

// Google's omitted proto3 start index means zero. Each interval describes
// edges up to its end index, so the end coordinate is shared with the next one.
export function normalizeGoogleTraffic(path,intervals){
  return validIntervals(path,Array.isArray(intervals)?intervals.map(interval=>interval&&({start:interval.startPolylinePointIndex===undefined?0:interval.startPolylinePointIndex,end:interval.endPolylinePointIndex,speed:interval.speed})):[]);
}

export function routeTraffic(route){
  const intervals=validIntervals(route.path,route.trafficIntervals);
  return {
    segments:intervals.map(interval=>({...interval,path:route.path.slice(interval.start,interval.end+1),color:trafficColors[interval.speed]})),
    complete:intervals.length>0&&intervals.reduce((total,interval)=>total+interval.end-interval.start,0)===route.path.length-1
  };
}
