import test from 'node:test';
import assert from 'node:assert/strict';
import { subjectColors, subjectColorStyle, defaultSubjectColor, applySubjectColors } from '../mockups/klar-varianten/assets/data/subject-colors.js';
import { validateAppSettings, mergeAppSettings, applyAppSettings } from '../mockups/klar-varianten/assets/data/app-settings-schema.js';
import { nightPalette } from '../mockups/klar-varianten/assets/data/appearance-preferences.js';

test('subject color overrides share canonical identity across plans, aliases and WebUntis names', () => {
  const colors = subjectColors({Mathe:'#AA2266',GeWi:'#44aa22',Robotik:'#123456'});
  assert.deepEqual(colors,{mathematik:'#aa2266','lernbereich gesellschaftswissenschaften':'#44aa22',robotik:'#123456'});
  assert.equal(subjectColorStyle('Mathe'),subjectColorStyle('Mathematik'));
  assert.equal(subjectColorStyle('GeWi'),subjectColorStyle('Lernbereich Gesellschaftswissenschaften'));
  assert.equal(subjectColorStyle('ITG'),subjectColorStyle('Informationstechnischer Grundkurs (ITG)'));
  assert.equal(defaultSubjectColor('Mathe'),defaultSubjectColor('Mathematik'));
  assert.notEqual(subjectColorStyle('Robotik'),subjectColorStyle('Mathe'));
  assert.match(subjectColorStyle(''),/--subject-bg:var\(--canvas\)/);
});

test('subject palettes reject invalid CSS, excess data and prototype names; free names cannot inject declarations', () => {
  for (const subjectColors of [null,[],{Mathe:'red'},{Mathe:'#fff'},{Mathe:'var(--ink)'},{Mathe:'url(x)'},{'':'#123456'},{'   ':'#123456'},{['x'.repeat(101)]:'#123456'},{'Bad\nName':'#123456'},JSON.parse('{"__proto__":"#123456"}'),{Constructor:'#123456'},{prototype:'#123456'},Object.fromEntries(Array.from({length:501},(_,i)=>['Fach '+i,'#123456']))]) {
    assert.throws(()=>validateAppSettings({subjectColors}));
  }
  assert.deepEqual(subjectColors(null),{});
  assert.deepEqual(subjectColors({Mathe:'#123456',Sport:'url(unsafe)'}),{mathematik:'#123456'});
  const malicious='Fach "; background:url(https://invalid.example); --x:"';
  assert.doesNotMatch(subjectColorStyle(malicious),/https|url|background|["<>]/);
  const settings=validateAppSettings({subjectColors:{Mathe:'#Aa2266'}});
  assert.deepEqual(settings,{subjectColors:{mathematik:'#aa2266'}});
});

const luminance = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);
const contrast = (a,b) => (Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
function root() {
  const values=new Map();
  return {values,style:{setProperty:(key,value)=>values.set(key,value),removeProperty:key=>values.delete(key)}};
}

test('chosen subject colors remain readable in every timetable style and on light or dark night surfaces', () => {
  const target=root();
  for (const color of ['#ffffff','#000000','#ffff00','#00ff00','#0000ff','#ee33aa']) for (const theme of ['day','night']) for (const level of [0,25,50,75,100]) {
    applySubjectColors(target,{subjectColors:{Mathe:color}},theme,nightPalette(50,{nightSurface:'gray',nightGray:level}).panel);
    const part=name=>[...target.values].find(([key])=>key.endsWith('-'+name))[1];
    assert.equal(target.values.size,3);
    assert.ok(contrast(part('ink'),part('bg'))>=4.5,`${color}, ${theme}, ${level}`);
    assert.ok(contrast('#ffffff',part('contrast'))>=4.5,'High-contrast cards retain readable text');
  }
  applySubjectColors(target,{subjectColors:{}},'day');
  assert.equal(target.values.size,0,'Reset removes previous overrides and uses existing theme defaults');
});

test('central clears replace subject overrides, including stale browser state', () => {
  const current={subjectColors:{mathematik:'#ee33aa',robotik:'#123456'}};
  assert.deepEqual(mergeAppSettings(current,{subjectColors:{}}),{subjectColors:{}});
  const data={settings:structuredClone(current),preferences:{},notes:[],timetables:{}};
  applyAppSettings(data,{subjectColors:{}});assert.deepEqual(data.settings.subjectColors,{});
});
