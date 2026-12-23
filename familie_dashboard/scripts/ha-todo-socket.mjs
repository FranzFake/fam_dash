// Only the add-on server opens this socket. Browsers never receive the Supervisor token.
export function createHaTodoSocket({token,Socket = globalThis.WebSocket,onItems,onReady,onDisconnect} = {}) {
  let socket, ready = false, nextId = 0, authTimer;
  const pending = new Map(), subscriptions = new Map();
  function close() {
    const current = socket;
    socket = undefined; ready = false;
    clearTimeout(authTimer);
    for (const entry of pending.values()) { clearTimeout(entry.timer);entry.reject(Error('WebSocket getrennt.')); }
    pending.clear();subscriptions.clear();
    try {current?.close();} catch {}
    if (current) onDisconnect?.();
  }
  function command(type, data = {}, onEvent) {
    if (!ready) return Promise.reject(Error('WebSocket nicht verbunden.'));
    const id = ++nextId;
    return new Promise((resolve,reject) => {
      const timer = setTimeout(() => close(),5000);
      timer.unref?.();
      pending.set(id,{resolve,reject,timer});
      // HA can publish the initial event immediately after the result.
      if (onEvent) subscriptions.set(id,onEvent);
      try {socket.send(JSON.stringify({id,type,...data}));} catch {close();}
    });
  }
  function connect() {
    if (!token || !Socket || socket) return;
    try {
      const current = socket = new Socket('ws://supervisor/core/websocket');
      authTimer = setTimeout(close,8000);authTimer.unref?.();
      current.addEventListener('close',() => {if (socket === current) close();});
      current.addEventListener('error',() => {if (socket === current) close();});
      current.addEventListener('message',({data}) => {
        if (socket !== current || typeof data !== 'string') return;
        try {
          const msg = JSON.parse(data);
          if (msg.type === 'auth_required') current.send(JSON.stringify({type:'auth',access_token:token}));
          else if (msg.type === 'auth_invalid') close();
          else if (msg.type === 'auth_ok') {clearTimeout(authTimer);ready = true;onReady?.();}
          else if (msg.type === 'event') subscriptions.get(msg.id)?.(msg.event);
          else if (msg.type === 'result' || msg.type === 'pong') {
            const entry = pending.get(msg.id);
            if (!entry) return;
            pending.delete(msg.id);clearTimeout(entry.timer);
            if (msg.success === false) {subscriptions.delete(msg.id);entry.reject(Error('HA-WebSocket-Befehl nicht verfügbar.'));}
            else entry.resolve({id:msg.id,result:msg.result});
          }
        } catch { close(); }
      });
    } catch {close();}
  }
  return {
    get ready() {return ready;},connect,close,
    ping: () => command('ping'),
    list: id => command('todo/item/list',{entity_id:id}).then(reply => reply.result?.items),
    subscribe: id => command('todo/item/subscribe',{entity_id:id},event => onItems?.(id,event?.items)).then(reply=>reply.id),
    async unsubscribe(id) {subscriptions.delete(id);await command('unsubscribe_events',{subscription:id});}
  };
}
