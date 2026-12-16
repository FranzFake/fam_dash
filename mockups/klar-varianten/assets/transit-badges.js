import { esc } from './ui.js';

const products = {
  suburban:{symbol:'S',label:'S-Bahn',color:'#008d4f'},
  subway:{symbol:'U',label:'U-Bahn',color:'#0067ac'},
  tram:{symbol:'Tram',label:'Straßenbahn',color:'#d71920'},
  bus:{symbol:'BUS',label:'Bus',color:'#92278f'},
  regional:{symbol:'R',label:'Regionalbahn',color:'#c4161c'},
  regionalExp:{symbol:'RE',label:'Regionalexpress',color:'#c4161c'},
  national:{symbol:'DB',label:'Fernbahn',color:'#c4161c'},
  nationalExpress:{symbol:'DB',label:'Fernbahn',color:'#c4161c'},
  ferry:{symbol:'F',label:'Fähre',color:'#0089a8'}
};
const lineColors = {
  U1:'#55a822',U2:'#da421e',U3:'#007a5b',U4:'#f0d722',U5:'#7e5330',U6:'#8c6dab',U7:'#528dba',U8:'#224f86',U9:'#f3791d',
  S1:'#dd6ba4',S2:'#005f27',S25:'#005f27',S26:'#005f27',S3:'#0066ad',S5:'#f07d00',S7:'#816da6',S75:'#816da6',S9:'#992746'
};
const hexColor = value => typeof value === 'string' && /^#?[a-f\d]{6}$/i.test(value) ? '#' + value.replace(/^#/,'') : '';
export function transitProduct(line = {}) {
  line ||= {};
  if (products[line.product]) return line.product;
  const name = String(line.name || '').replace(/\s/g,'').toUpperCase();
  if (/^S\d/.test(name)) return 'suburban';
  if (/^U\d/.test(name)) return 'subway';
  if (/^(RE|RB)\d/.test(name)) return 'regional';
  if (/^(ICE|IC|EC)\d/.test(name)) return 'national';
  if (line.mode === 'bus') return 'bus';
  if (line.mode === 'tram') return 'tram';
  if (line.mode === 'watercraft') return 'ferry';
  return 'other';
}
export function transitBadge(line = {}) {
  line ||= {};
  const product = transitProduct(line), spec = products[product] || {symbol:'Zug',label:'ÖPNV',color:'#526477'};
  const name = String(line.name || spec.label), normalized = name.replace(/\s/g,'').toUpperCase();
  const supplied = hexColor(line.color);
  const color = supplied || lineColors[normalized] || spec.color;
  const suppliedText = hexColor(line.textColor);
  const rgb = color.slice(1).match(/../g).map(hex=>parseInt(hex,16));
  const text = suppliedText || (rgb[0]*.299 + rgb[1]*.587 + rgb[2]*.114 > 165 ? '#17212b' : '#ffffff');
  return `<span class="transit-badge" aria-label="${esc(spec.label + ' ' + name)}"><span class="transit-symbol transit-symbol-${product}" style="--product-color:${spec.color}" aria-hidden="true">${spec.symbol}</span><b class="transit-line-badge" style="--line-color:${color};--line-ink:${text}" aria-hidden="true">${esc(name)}</b></span>`;
}
