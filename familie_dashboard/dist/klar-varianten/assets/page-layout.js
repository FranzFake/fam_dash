import { navigation } from './shell.js';
import { esc, themeControls } from './ui.js';
export const viewPicker = (name, options, selected) => `<div class="page-view-switch" role="group" aria-label="${name}">${options.map(([id, title]) => `<button data-action="page-view" data-id="${id}" aria-pressed="${id === selected}">${title}</button>`).join('')}</div>`;
export const pageLayout = (page, title, subtitle, actions, content) => `<div class="app-shell kompakt section-shell">${navigation(page)}<main class="section-main"><header class="section-top"><div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div><div class="section-top-actions">${actions}<span class="control-divider"></span>${themeControls()}</div></header>${content}</main></div>`;
