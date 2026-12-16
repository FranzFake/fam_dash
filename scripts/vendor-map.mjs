import { mkdir, readFile, writeFile } from 'node:fs/promises';
const target=new URL('../mockups/klar-varianten/assets/vendor/leaflet/',import.meta.url);
await mkdir(target,{recursive:true});
for(const file of ['leaflet.js','leaflet.css'])await writeFile(new URL(file,target),(await readFile(new URL('../node_modules/leaflet/dist/'+file,import.meta.url),'utf8')).replaceAll('\r\n','\n'));
await writeFile(new URL('LICENSE.txt',target),(await readFile(new URL('../node_modules/leaflet/LICENSE',import.meta.url),'utf8')).replaceAll('\r\n','\n'));
