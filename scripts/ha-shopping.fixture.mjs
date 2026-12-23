// Synthetic Core implementation for local API and browser previews.
export function mockHaShopping(seed = []) {
  const states=new Map(seed.map(({id,name,bits,state,items})=>[id,{id,name,bits,state:state || '0',items:structuredClone(items || [])}]));
  const sockets=new Set(), calls=[];
  let online=true, counter=0, socketEnabled=true, strategy=()=>{};
  class Socket extends EventTarget {
    constructor(url) {
      super();this.url=url;this.subs=new Map();sockets.add(this);
      queueMicrotask(()=>{if (online && socketEnabled) this.push({type:'auth_required'});else this.close();});
    }
    push(value) {if (sockets.has(this)) this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(value)}));}
    send(raw) {
      const msg=JSON.parse(raw);
      queueMicrotask(()=>{
        if (msg.type==='auth') {this.push({type:'auth_ok'});return;}
        calls.push({socket:msg.type,entity:msg.entity_id});
        if (msg.type==='ping') {this.push({type:'pong',id:msg.id});return;}
        const state=states.get(msg.entity_id);
        if (msg.type==='unsubscribe_events') this.subs.delete(msg.subscription);
        else if (msg.type==='todo/item/subscribe' && state) this.subs.set(msg.id,state.id);
        this.push({id:msg.id,type:'result',success:Boolean(state || msg.type==='unsubscribe_events'),result:state?{items:state.items}:null});
        if (msg.type==='todo/item/subscribe' && state) this.push({id:msg.id,type:'event',event:{items:state.items}});
      });
    }
    close() {if (sockets.delete(this)) this.dispatchEvent(new Event('close'));}
  }
  const publish=id=>{
    const state=states.get(id);
    for (const socket of sockets) for (const [sid,entity] of socket.subs) {
      if (entity===id && state) socket.push({id:sid,type:'event',event:{items:state.items}});
    }
  };
  return {
    Socket,calls,states,publish,
    setOnline(value) {online=value;if (!value) for (const socket of sockets) socket.close();},
    setSocket(value) {socketEnabled=value;if (!value) for (const socket of sockets) socket.close();},
    onCall(fn) {strategy=fn;},
    addExternal(id,name) {states.get(id).items.push({uid:'event-'+(++counter),summary:name,status:'needs_action'});publish(id);},
    async fetch(url,options) {
      if (!online) throw Error('Offline');
      const address=new URL(url), route=address.pathname.split('/').at(-1);
      if (route==='states') return Response.json([...states.values()].map(list=>({entity_id:list.id,state:list.state,attributes:{friendly_name:list.name,supported_features:list.bits}})));
      const payload=JSON.parse(options.body), list=states.get(payload.entity_id);
      calls.push({route,payload});
      if (!list) return new Response(null,{status:404});
      const override=await strategy(route,payload,list);
      if (override) return override;
      if (route==='get_items') return Response.json({changed_states:[],service_response:{[list.id]:{items:list.items}}});
      if (route==='add_item') list.items.push({uid:'service-'+(++counter),summary:payload.item,status:'needs_action',...(payload.description?{description:payload.description}:{}),...(payload.due_date || payload.due_datetime?{due:payload.due_date || payload.due_datetime}:{})});
      else if (route==='remove_completed_items') list.items=list.items.filter(row=>row.status!=='completed');
      else if (route==='remove_item') list.items=list.items.filter(row=>row.uid!==payload.item);
      else if (route==='update_item') {
        const item=list.items.find(row=>row.uid===payload.item);
        if (!item) return new Response(null,{status:400});
        if (payload.rename) item.summary=payload.rename;
        if (payload.status) item.status=payload.status;
        if (Object.hasOwn(payload,'description')) item.description=payload.description;
      } else return new Response(null,{status:404});
      publish(list.id);
      return Response.json([]);
    }
  };
}
