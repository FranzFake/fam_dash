import { lookup } from 'node:dns';
import { get } from 'node:https';
import { isIP, BlockList } from 'node:net';

const maxBytes = 512 * 1024;
const blocked = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]
]) blocked.addSubnet(network, prefix);

export function subscriptionUrl(value) {
  let url;
  try {
    if (typeof value !== 'string' || value.length > 2048) throw Error();
    url = new URL(value.trim().replace(/^webcal:\/\//i, 'https://'));
    const host = url.hostname.replace(/\.$/, '');
    if (url.protocol !== 'https:' || url.port || url.username || url.password ||
        url.hash || isIP(host.replace(/^\[|\]$/g, '')) || !host.includes('.') ||
        /(?:^|\.)(?:local|localhost|internal|home\.arpa)$/i.test(host)) throw Error();
  } catch {
    throw Object.assign(Error('Bitte einen öffentlichen HTTPS-Link zu einem ICS-Kalender eingeben.'), { status: 400 });
  }
  return url;
}

// The address handed to TLS is the same address checked here. Every redirect
// opens a new connection and goes through the same check.
function publicLookup(host, options, callback) {
  lookup(host, { all: true, family: 4 }, (error, addresses) => {
    if (error) return callback(error);
    const address = addresses.find(entry => !blocked.check(entry.address));
    if (!address) return callback(Error('Kein öffentlicher Kalender-Host.'));
    if (options.all) callback(null, [address]);
    else callback(null, address.address, address.family);
  });
}

export async function downloadCalendar(value) {
  let url = subscriptionUrl(value);
  const signal = AbortSignal.timeout(8000);
  for (let redirects = 0; redirects <= 4; redirects++) {
    const response = await new Promise((resolve, reject) => {
      get(url, {
        agent: false, lookup: publicLookup, signal,
        headers: { Accept: 'text/calendar, application/octet-stream;q=0.9, */*;q=0.1' }
      }, resolve).on('error', reject);
    });
    if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
      response.destroy();
      if (!response.headers.location || redirects === 4) break;
      url = subscriptionUrl(new URL(response.headers.location, url).href);
      continue;
    }
    if (response.statusCode !== 200 || Number(response.headers['content-length']) > maxBytes) {
      response.destroy();
      break;
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response) {
      size += chunk.length;
      if (size > maxBytes) throw Error('Kalenderdatei ist zu groß.');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '');
  }
  throw Error('Der Anbieter hat keine lesbare Kalenderdatei geliefert.');
}
