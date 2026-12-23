import { mkdir, readFile, writeFile } from 'node:fs/promises';
const target=new URL('../mockups/klar-varianten/assets/vendor/leaflet/',import.meta.url);
await mkdir(target,{recursive:true});
for(const file of ['leaflet.js','leaflet.css'])await writeFile(new URL(file,target),(await readFile(new URL('../node_modules/leaflet/dist/'+file,import.meta.url),'utf8')).replaceAll('\r\n','\n'));
await writeFile(new URL('LICENSE.txt',target),(await readFile(new URL('../node_modules/leaflet/LICENSE',import.meta.url),'utf8')).replaceAll('\r\n','\n'));

const hlsTarget = new URL('../mockups/klar-varianten/assets/vendor/hls/', import.meta.url);
await mkdir(hlsTarget, { recursive: true });
const hls = await readFile(new URL('../node_modules/hls.js/dist/hls.light.min.mjs', import.meta.url), 'utf8');
await writeFile(new URL('hls.js', hlsTarget), hls.replace(/\n\/\/# sourceMappingURL=.*$/, '\n'));
await writeFile(new URL('LICENSE.txt', hlsTarget), await readFile(new URL('../node_modules/hls.js/LICENSE', import.meta.url)));
