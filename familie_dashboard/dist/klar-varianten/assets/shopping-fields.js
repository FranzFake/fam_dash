import { field } from './ui.js';
import { shoppingNameKey } from './data/organizer-schema.js';

const fields = [
  ['quantity','Anzahl / Menge','z. B. 2 Stück',50],
  ['weight','Gewicht','z. B. 500 g',60],
  ['volume','Volumen','z. B. 1 l',60],
  ['type','Typ / Variante','z. B. AA',60],
  ['brand','Marke','Optional',60],
  ['details','Weitere Eigenschaften','z. B. ohne Duftstoffe',160]
];

export function shoppingFields(item = {}) {
  return `<div class="field-row shopping-attributes">${fields.map(([key,label,placeholder,max]) =>
    field(key,label,key === 'quantity' ? item.quantity : item.attributes?.[key],'text',`maxlength="${max}" placeholder="${placeholder}"`)
  ).join('')}</div>`;
}

export function readShoppingFields(data) {
  const read = key => String(data.get(key) || '').trim();
  return {quantity:read('quantity'),attributes:Object.fromEntries(fields.slice(1).flatMap(([key]) => read(key) ? [[key,read(key)]] : []))};
}

export function shoppingDetailText(item, { includeQuantity = true } = {}) {
  if (!item) return '';
  const attributeValues = fields.slice(1).map(([key]) => item.attributes?.[key]);
  return [includeQuantity ? item.quantity : '',...attributeValues].filter(Boolean).join(' · ');
}

export function shoppingRowText(item) {
  const count = item.quantity?.trim().match(/^(\d+(?:[.,]\d+)?)(?:\s*(?:stück|stk\.?|x|×))?$/iu)?.[1];
  return {
    title: count ? `${count} x ${item.title}` : item.title,
    details: shoppingDetailText(item, { includeQuantity: !count })
  };
}

export function shoppingSuggestion(title, presets) {
  const key = shoppingNameKey(title);
  return key ? presets.find(item => shoppingNameKey(item.title) === key) : undefined;
}

export function fillShoppingFields(form, item, skip = new Set()) {
  for (const [key] of fields) {
    if (!skip.has(key)) form.elements[key].value = (key === 'quantity' ? item?.quantity : item?.attributes?.[key]) || '';
  }
}

export function offerShoppingFields(form, data, name = 'title') {
  const edited = new Set(), title = form.elements[name], summary = form.querySelector('[data-shopping-suggestion]');
  function suggest() {
    const item = shoppingSuggestion(title.value,data().shoppingPresets);
    fillShoppingFields(form,item,edited);
    const details = shoppingDetailText(item);
    summary.textContent = details ? 'Vorschlag vom letzten Einkauf: ' + details : '';
    summary.hidden = !details;
  }
  form.addEventListener('input', event => {
    if (event.target === title) suggest();
    else if (fields.some(([key]) => key === event.target.name)) edited.add(event.target.name);
  });
  suggest();
}
