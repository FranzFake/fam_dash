import { esc } from './ui.js';
import { routeTraffic } from './data/google-route-traffic.js';
import { placeRouteLabels } from './google-route-label-layout.js';
import { apiPath } from './data/api-path.js';

const api=apiPath('google/tiles');
let vendor;
function loadLeaflet(){
  if(window.L)return Promise.resolve(window.L);
  if(!vendor)vendor=new Promise((resolve,reject)=>{
    const style=document.createElement('link');style.rel='stylesheet';style.href=new URL('./vendor/leaflet/leaflet.css',import.meta.url).href;
    const script=document.createElement('script');script.src=new URL('./vendor/leaflet/leaflet.js',import.meta.url).href;
    const loaded=[new Promise((yes,no)=>{style.onload=yes;style.onerror=no;}),new Promise((yes,no)=>{script.onload=yes;script.onerror=no;})];
    document.head.append(style,script);
    Promise.all(loaded).then(()=>resolve(window.L),()=>{style.remove();script.remove();vendor=null;reject(Error('Kartenansicht konnte nicht geladen werden.'));});
  });
  return vendor;
}
async function json(url,signal){
  const response=await fetch(url,{signal,credentials:'same-origin',cache:'no-store'});
  let value;try{value=await response.json();}catch{throw Error('Google-Kartenbrücke nicht erreichbar.');}
  if(!response.ok)throw Error(value.error || 'Google-Karte nicht verfügbar.');
  return value;
}
const validPath=value=>Array.isArray(value)&&value.length>1&&value.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180);
const lineColor=step=>/^#[0-9a-f]{6}$/i.test(step.transit?.line?.color || '')?step.transit.line.color:'#1967d2';

// The map and sidebar use exactly the same route indices. No provider keys or
// session tokens enter this module; all tiles pass through the local bridge.
export function createGoogleRouteMap(element,result,{signal,onSelect=()=>{}}={}){
  const life=new AbortController();
  let map,observer,viewportRequest,timer,labelFrame,selected=0,dead=false,attribution,notice,trafficLegend;
  const routes=[],labels=[],leaders=[];
  function positionLabels(){
    if(dead||!map||labels.length!==result.routes.length)return;
    const rect=element.getBoundingClientRect(),size=map.getSize();
    const obstacles=[...element.querySelectorAll('.leaflet-control,.google-map-endpoint')].filter(control=>!control.hidden).map(control=>control.getBoundingClientRect()).filter(box=>box.width&&box.height).map(box=>({left:box.left-rect.left,right:box.right-rect.left,top:box.top-rect.top,bottom:box.bottom-rect.top}));
    const placements=placeRouteLabels({paths:result.routes.map(route=>route.path.map(point=>map.latLngToContainerPoint(point))),sizes:labels.map(label=>label.getElement().querySelector('button').getBoundingClientRect()),width:size.x,height:size.y,obstacles,selected});
    placements.forEach((placement,i)=>{
      const box=labels[i].getElement();box.style.visibility=placement?'visible':'hidden';
      if(!placement){leaders[i].setLatLngs([]);return;}
      labels[i].setLatLng(map.containerPointToLatLng([placement.x,placement.y]));
      leaders[i].setLatLngs([map.containerPointToLatLng(placement.anchor),map.containerPointToLatLng(placement.edge)]).bringToBack();
    });
    element.dataset.labelsReady='true';
  }
  function scheduleLabels(){if(dead)return;element.dataset.labelsReady='false';cancelAnimationFrame(labelFrame);labelFrame=requestAnimationFrame(positionLabels);}
  function select(index){
    if(dead||!Number.isInteger(index)||!result.routes[index])return;
    selected=index;element.dataset.selectedRoute=String(index);
    routes.forEach((layers,i)=>{
      const chosen=i===index;
      layers.base.setStyle({color:chosen?'#fff':'#667583',weight:chosen?10:7,opacity:chosen?1:.7});
      layers.main.setStyle({color:chosen?(result.mode==='driving'?'#7b8794':'#1967d2'):'#a7afb8',weight:chosen?6:4,opacity:1});
      layers.hit.getElement()?.setAttribute('aria-label',`Route ${i+1}${chosen?', ausgewählt':''}`);
      layers.segments.forEach(part=>{if(chosen)part.addTo(map);else part.remove();});
      if(!chosen){layers.base.bringToBack();layers.main.bringToBack();}
    });
    const current=routes[index];
    if(current){current.base.bringToFront();current.main.bringToFront();current.segments.forEach(part=>part.bringToFront());current.hit.bringToFront();}
    if(trafficLegend&&current){
      const data=current.traffic;
      trafficLegend.innerHTML=data.segments.length?`<strong>Verkehr auf gewählter Route</strong><div><span><i class="traffic-normal"></i>Flüssig</span><span><i class="traffic-slow"></i>Zäh</span><span><i class="traffic-jam"></i>Stau</span></div>${data.complete?'':'<small>Grau: keine Verkehrsdaten</small>'}`:'<span>Keine Verkehrsfarben für diese Route verfügbar.</span>';
      trafficLegend.dataset.trafficAvailable=String(data.segments.length>0);
    }
    labels.forEach((label,i)=>{
      label.setZIndexOffset(i===index?1000:0);
      const button=label.getElement()?.querySelector('button');
      button?.setAttribute('aria-pressed',String(i===index));
    });
    if(labels.length)scheduleLabels();
  }
  function destroy(){
    if(dead)return;dead=true;life.abort();signal?.removeEventListener('abort',destroy);
    clearTimeout(timer);cancelAnimationFrame(labelFrame);viewportRequest?.abort();observer?.disconnect();map?.remove();
  }
  signal?.addEventListener('abort',destroy,{once:true});
  if(signal?.aborted)destroy();
  const ready=(async()=>{
    const [L]=await Promise.all([loadLeaflet(),json(api+'/config',life.signal)]);
    if(dead)return;
    if(result.routes.some(route=>!validPath(route.path)))throw Error('Die Routenbrücke liefert noch keine vollständigen Kartenpfade.');
    element.replaceChildren();element.classList.add('google-route-interactive');
    map=L.map(element,{zoomControl:false,attributionControl:false,scrollWheelZoom:false,minZoom:3,maxZoom:22,zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false});
    const tileLayer=L.tileLayer(api+'/{z}/{x}/{y}',{maxZoom:22,noWrap:true,keepBuffer:1,updateWhenIdle:true}).addTo(map);
    L.control.zoom({position:'topright',zoomInTitle:'Vergrößern',zoomOutTitle:'Verkleinern'}).addTo(map);
    const branding=L.control({position:'bottomleft'});
    branding.onAdd=()=>{const box=L.DomUtil.create('div','google-map-brand');box.innerHTML=`<a href="https://maps.google.com/" target="_blank" rel="noopener noreferrer" aria-label="Google Maps"><img src="${new URL('./vendor/google-maps-logo.svg',import.meta.url).href}" alt="Google Maps" height="18"></a>`;L.DomEvent.disableClickPropagation(box);return box;};branding.addTo(map);
    if(result.mode==='driving'){
      const legend=L.control({position:'bottomleft'});
      legend.onAdd=()=>{trafficLegend=L.DomUtil.create('div','google-traffic-legend');trafficLegend.setAttribute('role','status');trafficLegend.setAttribute('aria-live','polite');L.DomEvent.disableClickPropagation(trafficLegend);return trafficLegend;};legend.addTo(map);
    }
    attribution=L.control.attribution({position:'bottomright',prefix:false}).addTo(map);
    let copyright='Kartendaten © Google';attribution.addAttribution(copyright);
    const status=L.control({position:'bottomright'});
    status.onAdd=()=>{notice=L.DomUtil.create('div','google-map-notice');notice.setAttribute('role','status');notice.hidden=true;return notice;};status.addTo(map);
    tileLayer.on('tileerror',()=>{notice.textContent='Einige Kartenkacheln konnten nicht geladen werden.';notice.hidden=false;});
    const fit=()=>map.fitBounds(result.routes.flatMap(route=>route.path),{padding:[60,60],maxZoom:16,animate:false});
    const fitControl=L.control({position:'topright'});
    fitControl.onAdd=()=>{const box=L.DomUtil.create('div','leaflet-bar google-map-fit');const button=document.createElement('button');button.type='button';button.title='Alle Routen anzeigen';button.setAttribute('aria-label','Alle Routen anzeigen');button.textContent='⤢';button.onclick=fit;box.append(button);L.DomEvent.disableClickPropagation(box);return box;};fitControl.addTo(map);
    // Leaflet attaches SVG elements only after its initial viewport is set.
    fit();
    result.routes.forEach((route,i)=>{
      const base=L.polyline(route.path,{interactive:false,lineCap:'round'}).addTo(map);
      const main=L.polyline(route.path,{interactive:false,lineCap:'round'}).addTo(map);
      const hit=L.polyline(route.path,{color:'#000',opacity:0,weight:22,bubblingMouseEvents:false}).addTo(map);
      hit.getElement().dataset.mapRoute=String(i);hit.on('click',()=>onSelect(i));
      const traffic=routeTraffic(route);
      const segments=result.mode==='transit'?(route.steps || []).filter(step=>validPath(step.path)).map(step=>L.polyline(step.path,{color:step.mode==='WALK'?'#596773':lineColor(step),weight:step.mode==='WALK'?4:6,dashArray:step.mode==='WALK'?'2 8':null,lineCap:'round',interactive:false})):traffic.segments.map(segment=>{
        const part=L.polyline(segment.path,{color:segment.color,weight:6,lineCap:'round',interactive:false});
        part.on('add',()=>{part.getElement().dataset.trafficSpeed=segment.speed;part.getElement().dataset.trafficRoute=String(i);});return part;
      });
      routes.push({base,main,hit,segments,traffic});
      // Position the buttons in clear space after all route lines are known.
      const point=route.path[Math.min(route.path.length-1,Math.floor(route.path.length*(.3+i*.17)))];
      const label=L.marker(point,{keyboard:false,icon:L.divIcon({className:'google-map-label',html:`<button type="button" data-map-route="${i}" aria-label="Route ${i+1}: ${Math.ceil(route.durationSeconds/60)} Minuten auswählen" aria-pressed="false"><span>${i+1}</span> ${Math.ceil(route.durationSeconds/60)} Min.</button>`,iconSize:null})}).addTo(map);
      const button=label.getElement().querySelector('button');
      L.DomEvent.disableClickPropagation(button);button.addEventListener('click',()=>onSelect(i));labels.push(label);
      label.getElement().style.visibility='hidden';
      leaders.push(L.polyline([],{color:'#667583',weight:1.5,opacity:.8,interactive:false,className:'google-map-label-leader'}).addTo(map));
    });
    const endpoints=[result.routes[0].path[0],result.routes[0].path.at(-1)];
    endpoints.forEach((point,i)=>L.marker(point,{keyboard:false,interactive:false,icon:L.divIcon({className:'google-map-endpoint',html:`<span aria-label="${i?'Ziel':'Start'}">${i?'B':'A'}</span>`,iconSize:[28,28],iconAnchor:[14,14]})}).addTo(map));
    async function updateCopyright(){
      if(dead)return;viewportRequest?.abort();const request=viewportRequest=new AbortController();
      const bounds=map.getBounds(),lat=n=>Math.max(-85.051128,Math.min(85.051128,n)),lng=n=>Math.max(-180,Math.min(180,n));
      const query=new URLSearchParams({zoom:Math.round(map.getZoom()),north:lat(bounds.getNorth()),south:lat(bounds.getSouth()),east:lng(bounds.getEast()),west:lng(bounds.getWest())});
      try{
        const value=await json(api+'/viewport?'+query,request.signal);
        if(!dead&&!request.signal.aborted){attribution.removeAttribution(copyright);copyright=esc(value.copyright);attribution.addAttribution(copyright);}
      }catch{if(!dead&&!request.signal.aborted){notice.textContent='Kartenhinweise momentan nicht erreichbar.';notice.hidden=false;}}
    }
    map.on('movestart',()=>{cancelAnimationFrame(labelFrame);element.dataset.labelsReady='false';labels.forEach(label=>{label.getElement().style.visibility='hidden';});leaders.forEach(line=>line.setLatLngs([]));});
    map.on('moveend',()=>{clearTimeout(timer);timer=setTimeout(updateCopyright,200);scheduleLabels();});
    select(selected);positionLabels();void updateCopyright();
    observer=new ResizeObserver(()=>{if(!dead){map.invalidateSize({pan:false});scheduleLabels();}});observer.observe(element);
    element.dataset.mapReady='true';
  })();
  return {ready,select,destroy};
}

export function googleMapFallback(element,url,message){
  element.classList.remove('google-route-interactive');delete element.dataset.mapReady;delete element.dataset.selectedRoute;delete element.dataset.labelsReady;
  element.innerHTML=`<iframe title="Google Maps · Ersatzansicht" src="${esc(url)}" referrerpolicy="no-referrer" allowfullscreen></iframe><p class="google-map-fallback" role="status">${esc(message)} Karte ohne gekoppelte Routenauswahl.</p>`;
}
