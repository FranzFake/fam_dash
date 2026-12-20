import { esc } from './ui.js';

export function initTimetableSubjectPicker(getSubjects) {
  let input, menu, active = -1, items = [];
  const selector = '[data-manual-timetable] [data-lesson-field="subject"]';
  function close() {
    input?.setAttribute('aria-expanded', 'false');input?.removeAttribute('aria-activedescendant');
    input?.parentElement.querySelector('[data-action="timetable-subjects"]')?.setAttribute('aria-expanded','false');
    menu?.remove();menu = null;input = null;active = -1;
  }
  function position() {
    if (!input?.isConnected || !input.getClientRects().length) {close();return;}
    const anchor = input.parentElement.getBoundingClientRect(), viewport = window.visualViewport;
    const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0, width = viewport?.width || innerWidth, height = viewport?.height || innerHeight;
    const menuWidth = Math.min(Math.max(anchor.width, 260), width - 16), below = top + height - anchor.bottom - 8, above = anchor.top - top - 8;
    const desired = Math.min(320, menu.scrollHeight), useAbove = below < desired && above > below, available = Math.max(44,useAbove ? above : below);
    Object.assign(menu.style,{width:menuWidth+'px',left:Math.max(left+8,Math.min(anchor.left,left+width-menuWidth-8))+'px',maxHeight:Math.min(320,available)+'px',top:(useAbove ? anchor.top-Math.min(desired,available)-4 : anchor.bottom+4)+'px'});
  }
  function highlight(index) {
    active = index;
    menu.querySelectorAll('[role="option"]').forEach((option, i) => {option.setAttribute('aria-selected',String(i === index));if (i === index) {input.setAttribute('aria-activedescendant',option.id);option.scrollIntoView({block:'nearest'});}});
  }
  function render(filter = '') {
    const query = filter.trim().toLocaleLowerCase('de');
    items = getSubjects(input).filter(name => !query || name.toLocaleLowerCase('de').includes(query));
    menu.innerHTML = items.length ? items.map((name,i)=>`<button type="button" role="option" id="timetable-subject-option-${i}" aria-selected="false" data-subject-index="${i}">${esc(name)}</button>`).join('') : '<p role="status">Noch kein passendes Fach. Neues Fach direkt im Feld eingeben.</p>';
    active = -1;input.removeAttribute('aria-activedescendant');position();
  }
  function open(target, filter = '') {
    close();input = target;
    menu = document.createElement('div');menu.id = 'timetable-subject-options';menu.className = 'timetable-subject-options';menu.setAttribute('role','listbox');menu.setAttribute('aria-label','Bereits verwendete Fächer');
    document.body.append(menu);input.setAttribute('aria-expanded','true');
    input.parentElement.querySelector('[data-action="timetable-subjects"]').setAttribute('aria-expanded','true');render(filter);
  }
  function choose(index) {
    const target = input, value = items[index];
    if (value === undefined) return;
    const focusTarget = document.activeElement === target ? target : target.parentElement.querySelector('[data-action="timetable-subjects"]');
    close();target.value = value;
    target.dispatchEvent(new Event('input',{bubbles:true}));target.dispatchEvent(new Event('change',{bubbles:true}));
    close();focusTarget.focus({preventScroll:true});
  }
  document.addEventListener('click',event=>{
    const button = event.target.closest('[data-action="timetable-subjects"]');
    if (button) {const target = button.parentElement.querySelector(selector);if (input === target) close();else open(target);return;}
    const option = event.target.closest('[data-subject-index]');
    if (option && menu?.contains(option)) {choose(Number(option.dataset.subjectIndex));return;}
    if (event.target.matches(selector)) {open(event.target);return;}
    if (!menu?.contains(event.target)) close();
  });
  // Keep touch selection on the app's list without invoking Android's keyboard.
  document.addEventListener('pointerdown',event=>{const button = event.target.closest('[data-action="timetable-subjects"]');if (button || event.target.closest('.timetable-subject-options [role="option"]')) {event.preventDefault();button?.focus({preventScroll:true});}});
  document.addEventListener('input',event=>{if (event.target.matches(selector)) {if (input === event.target) render(event.target.value);else open(event.target,event.target.value);}});
  document.addEventListener('keydown',event=>{
    if (event.target !== input && !event.target.matches(selector) && !event.target.closest('[data-action="timetable-subjects"],.timetable-subject-options')) return;
    if (['ArrowDown','ArrowUp'].includes(event.key)) {
      event.preventDefault();if (!input) open(event.target.matches(selector) ? event.target : event.target.parentElement.querySelector(selector));
      if (items.length) highlight(active < 0 ? event.key === 'ArrowDown' ? 0 : items.length-1 : (active+(event.key==='ArrowDown'?1:-1)+items.length)%items.length);
    } else if (menu && event.key === 'Enter') {event.preventDefault();if (active >= 0) choose(active);else if (event.target.matches(selector)) close();}
    else if (menu && event.key === 'Escape') {event.preventDefault();event.stopPropagation();close();}
    else if (event.key === 'Tab') close();
  });
  document.addEventListener('focusin',event=>{if (input && event.target !== input && !event.target.closest('.timetable-subject-options,[data-action="timetable-subjects"]')) close();});
  document.addEventListener('scroll',event=>{if (menu && !menu.contains(event.target)) close();},true);
  window.addEventListener('resize',close);
  window.visualViewport?.addEventListener('resize',()=>{if (menu) position();});
  window.addEventListener('family-settings',close);
  new MutationObserver(()=>{if (input && !input.isConnected) close();}).observe(document.getElementById('app'),{childList:true,subtree:true});
}
