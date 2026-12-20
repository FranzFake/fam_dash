import { validWasteDate, shiftWasteDay } from '../mockups/klar-varianten/assets/data/waste-schema.js';

const BSR='https://umnewforms.bsr.de/p/de.bsr.adressen.app/';
export const ALBA_PAGE='https://berlin.alba.info/service/abfallkalender/abfuhrtermine/';
const failure = message => Object.assign(Error(message),{providerSafe:true});
const normalized = text => String(text).toLowerCase().normalize('NFKC').replace(/straße|strasse|str\./g,'str').replace(/[^\p{L}\d]/gu,'');
async function readResponse(response) {
  if(!response.ok)throw failure('Der Anbieter ist derzeit nicht erreichbar.');
  const chunks=[];let size=0;
  for await(const chunk of response.body){size+=chunk.length;if(size>4000000)throw failure('Die Anbieterantwort ist zu groß.');chunks.push(chunk);}
  return Buffer.concat(chunks).toString('utf8');
}
const distinct = events => [...new Map(events.map(e=>[e.bin+e.date,e])).values()].sort((a,b)=>a.date.localeCompare(b.date)||a.bin.localeCompare(b.bin));
export function parseBsrEvents(data) {
  if(!data || !data.dates || typeof data.dates!=='object' || Array.isArray(data.dates))throw failure('BSR liefert derzeit keinen lesbaren Abfuhrkalender.');
  const result=[];
  for(const group of Object.values(data.dates)){
    if(!Array.isArray(group))throw failure('BSR liefert derzeit keinen lesbaren Abfuhrkalender.');
    for(const event of group){
      const bin=['HM','BM'].includes(event.category)?'rest':['WS','WT','WG'].includes(event.category)?'yellow':null;
      if(!bin)continue;
      const match=String(event.serviceDate_actual||'').match(/^(\d{2})\.(\d{2})\.(\d{4})$/),date=match?`${match[3]}-${match[2]}-${match[1]}`:'';
      if(!validWasteDate(date))throw failure('BSR liefert einen ungültigen Abholtermin.');
      result.push({bin,date,shifted:Boolean(event.serviceDate_regular&&event.serviceDate_actual!==event.serviceDate_regular)});
    }
  }
  if(result.length>2000)throw failure('BSR liefert zu viele Abholtermine.');
  return distinct(result);
}
export async function loadBsr({address,reference,from,fetchImpl=fetch}) {
  const get=async(route,params)=>{
    const url=new URL(route,BSR);for(const[k,v]of Object.entries(params))url.searchParams.set(k,v);
    return JSON.parse(await readResponse(await fetchImpl(url,{redirect:'error',signal:AbortSignal.timeout(20000)})));
  };
  if(!reference?.id){
    const streets=await get('streetNames',{searchQuery:address.street.replace(/(?:straße|strasse|str\.)$/i,'').slice(0,60)});
    const matches=Array.isArray(streets)?streets.filter(s=>normalized(s.value)===normalized(address.street)):[];
    if(matches.length!==1)throw failure('BSR: Straße nicht eindeutig gefunden. Bitte Schreibweise prüfen.');
    const addresses=await get('plzSet/plzSet',{searchQuery:matches[0].value+':::'+address.houseNumber});
    const selected=Array.isArray(addresses)?addresses.filter(a=>String(a.label).includes(address.postalCode)):[];
    if(selected.length!==1||typeof selected[0].value!=='string'||!/^[\w-]{1,160}$/.test(selected[0].value))throw failure('BSR: Hausnummer und Postleitzahl nicht eindeutig gefunden.');
    reference={id:selected[0].value};
  }
  const filter=`AddrKey eq '${reference.id}' and DateFrom eq datetime'${from.slice(0,7)}-01T00:00:00' and DateTo eq datetime'${shiftWasteDay(from,400)}T00:00:00'`;
  return {reference,events:parseBsrEvents(await get('abfuhrEvents',{filter}))};
}
export function parseAlbaEvents(appointments,paperId) {
  if(!Array.isArray(appointments)||appointments.length>2000)throw failure('ALBA liefert derzeit keinen lesbaren Abfuhrkalender.');
  const events=[];
  for(const event of appointments){
    if(String(event.wasteType?.id)!==String(paperId)||!/papier|pappy|altpapier/i.test(event.wasteType?.name||''))continue;
    if(!validWasteDate(event.date))throw failure('ALBA liefert einen ungültigen Abholtermin.');
    events.push({bin:'paper',date:event.date,shifted:false});
  }
  return distinct(events);
}
export async function loadAlba({address,reference,from,fetchImpl=fetch}) {
  const request=async(url,init={})=>readResponse(await fetchImpl(url,{...init,redirect:'error',signal:AbortSignal.timeout(20000)}));
  const page=await request(ALBA_PAGE),widget=page.match(/<abfallplus-publisher\b[^>]*\bkey="([a-f\d]{20,64})"/i)?.[1];
  if(!widget)throw failure('ALBA: Der öffentliche Abfuhrkalender ist derzeit nicht verfügbar.');
  // Discover the widget server-side. Credentials and address identifiers never
  // enter browser storage, public status responses, or source defaults.
  const init=new URL('https://api.abfall.io/');init.searchParams.set('key',widget);
  const config=JSON.parse(await request(init));
  if(typeof config.apiKey!=='string'||config.apiKey.length>4000)throw failure('ALBA: Kalenderzugang konnte nicht geladen werden.');
  const gql=async(query,variables)=>{
    const value=JSON.parse(await request('https://widgets.abfall.io/graphql',{method:'POST',headers:{'Content-Type':'application/json','x-abfallplus-api-key':config.apiKey,Origin:'https://berlin.alba.info',Referer:ALBA_PAGE},body:JSON.stringify({query,variables})}));
    if(value.errors||!value.data)throw failure('ALBA: Die Kalenderabfrage konnte nicht verarbeitet werden.');
    return value.data;
  };
  if(!reference?.houseId||!reference?.paperId){
    const {cities}=await gql('query Cities($query: String) { cities(query: $query) { id name } }',{query:address.city});
    const city=Array.isArray(cities)?cities.filter(c=>normalized(c.name)===normalized(address.city)):[];
    if(city.length!==1)throw failure('ALBA: Ort nicht eindeutig gefunden.');
    const result=await gql('query Streets($id: ID!, $query: String) { city(id: $id) { streets(query: $query) { id name postcodes } } }',{id:String(city[0].id),query:address.street});
    const streets=(result.city?.streets||[]).filter(s=>normalized(s.name)===normalized(address.street)&&(!s.postcodes?.length||s.postcodes.map(String).includes(address.postalCode)));
    let houseId;
    for(const street of streets.slice(0,8)){
      const result=await gql('query HouseNumbers($id: ID!, $query: String) { street(id: $id) { houseNumbers(query: $query) { id name } } }',{id:String(street.id),query:address.houseNumber});
      const houses=(result.street?.houseNumbers||[]).filter(h=>normalized(h.name)===normalized(address.houseNumber));
      if(houses.length===1){if(houseId)throw failure('ALBA: Hausnummer nicht eindeutig gefunden.');houseId=String(houses[0].id);}
    }
    if(!houseId)throw failure('ALBA: Straße oder Hausnummer nicht eindeutig gefunden.');
    const resultTypes=await gql('query WasteTypes($id: ID!) { houseNumber(id: $id) { wasteTypes { id name } } }',{id:houseId});
    const paper=(resultTypes.houseNumber?.wasteTypes||[]).filter(t=>/papier|pappy|altpapier/i.test(t.name));
    if(paper.length!==1)throw failure('ALBA bietet für diese Adresse keine eindeutige Papiertonne an.');
    reference={houseId,paperId:String(paper[0].id)};
  }
  const {appointments}=await gql('query Appointments($idHouseNumber: ID!, $wasteTypes: [ID], $dateMin: Date, $dateMax: Date, $showInactive: Boolean) { appointments(idHouseNumber: $idHouseNumber, wasteTypes: $wasteTypes, dateMin: $dateMin, dateMax: $dateMax, showInactive: $showInactive) { date wasteType { id name } } }',
    {idHouseNumber:reference.houseId,wasteTypes:[reference.paperId],dateMin:from,dateMax:shiftWasteDay(from,400),showInactive:false});
  const publication=page.match(/Abfuhrtermine für (\d{4})[^<]*/)?.[0]||'',year=publication.match(/\d{4}/)?.[0];
  const notice=year&&/noch nicht abrufbar/i.test(publication)?`ALBA meldet: Termine für ${year} sind noch nicht vollständig veröffentlicht.`:'';
  return {reference,events:parseAlbaEvents(appointments,reference.paperId),notice};
}
