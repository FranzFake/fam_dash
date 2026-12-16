export function createRecoveryState() {
  let previous = null, offline = false, changed = false;
  return {
    failed() { offline = true; return 'offline'; },
    received(value) {
      if (!value || typeof value.instance !== 'string' || typeof value.build !== 'string') throw Error('Ungültiger Serverstatus.');
      if (offline || previous && (previous.instance !== value.instance || previous.build !== value.build)) changed = true;
      previous = value; offline = false;
      return changed ? 'reload' : 'online';
    }
  };
}
