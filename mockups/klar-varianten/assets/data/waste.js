import { apiPath } from './api-path.js';
export async function wasteRequest(route='',{token='',value}={}) {
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
    const response=await fetch(apiPath('waste')+route,{method:value===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:{...(token?{'X-Family-Settings-Token':token}:{}),...(value===undefined?{}:{'Content-Type':'application/json'})},...(value===undefined?{}:{body:JSON.stringify(value)}),signal:controller.signal});
    const result=await response.json();
    if(!response.ok){if(response.status===401)window.dispatchEvent(new Event('settings-session-expired'));throw Object.assign(Error(result.error||'Müllabfuhr nicht erreichbar.'),{status:response.status});}
    return result;
  }catch(error){if(error.status)throw error;throw Error('Müllabfuhr derzeit nicht erreichbar. Verbindung zur App prüfen.');}
  finally{clearTimeout(timer);}
}
