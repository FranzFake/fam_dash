// Google Static Maps and the selectable SVG routes use the same Mercator viewport.
const WIDTH = 640, HEIGHT = 360, PADDING = 48;
export function decodeGooglePolyline(encoded) {
  if (typeof encoded !== 'string' || !encoded || encoded.length > 100000) return [];
  let offset = 0, latitude = 0, longitude = 0;
  const points = [];
  function component() {
    let value = 0, shift = 0, byte;
    do {
      byte = encoded.charCodeAt(offset++) - 63;
      if (!Number.isInteger(byte) || byte < 0 || byte > 63 || shift > 25) throw Error('Invalid polyline');
      value |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    return value & 1 ? ~(value >> 1) : value >> 1;
  }
  try {
    while (offset < encoded.length) {
      latitude += component(); longitude += component();
      if (Math.abs(latitude) > 9000000 || Math.abs(longitude) > 18000000) return [];
      points.push([latitude / 1e5, longitude / 1e5]);
    }
  } catch { return []; }
  return points.length > 1 ? points : [];
}
function project([latitude,longitude]) {
  const sin = Math.sin(Math.max(-85.05112878,Math.min(85.05112878,latitude)) * Math.PI / 180);
  return [(longitude+180)/360*256,(0.5-Math.log((1+sin)/(1-sin))/(4*Math.PI))*256];
}
const longitude = x => ((x / 256 * 360) % 360 + 360) % 360 - 180;
const latitude = y => Math.atan(Math.sinh(Math.PI * (1-2*y/256))) * 180 / Math.PI;
const round = n => Math.round(n * 100) / 100;
export function googleRouteGeometry(polylines) {
  const paths = polylines.map(encoded=>decodeGooglePolyline(encoded).map(project));
  const points = paths.flat();
  if (!points.length) return null;
  // Unwrap around the first route so routes crossing the date line fit locally.
  const anchor = points[0][0];
  for (const point of points) point[0] += Math.round((anchor-point[0])/256)*256;
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const [x,y] of points) { left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y); }
  const zoom = Math.max(0,Math.min(18,Math.floor(Math.log2(Math.min((WIDTH-2*PADDING)/Math.max(right-left,1e-9),(HEIGHT-2*PADDING)/Math.max(bottom-top,1e-9))))));
  const center = [latitude((top+bottom)/2),longitude((left+right)/2)];
  const factor = 2**zoom, cx = (left+right)/2, cy = (top+bottom)/2;
  return {width:WIDTH,height:HEIGHT,center,zoom,paths:paths.map(path=>path.map(([x,y])=>[round((x-cx)*factor+WIDTH/2),round((y-cy)*factor+HEIGHT/2)]))};
}
