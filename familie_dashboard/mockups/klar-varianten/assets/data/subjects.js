// Shared subject names, aliases and colors for manual and WebUntis timetables.
export const subjects = {
  Deutsch: { color: 'coral', short: 'De', icon: 'book' },
  Mathematik: { color: 'blue', short: 'Ma', icon: 'calculator', aliases: ['Mathe'] },
  Sachunterricht: { color: 'green', short: 'SU', icon: 'leaf' },
  Englisch: { color: 'purple', short: 'En', icon: 'book' },
  Spanisch: { color: 'pink', short: 'Es', icon: 'book' },
  Sport: { color: 'orange', short: 'Sp', icon: 'ball' },
  'Sport/Theorie': { label: 'Sport · Th.', color: 'orange', short: 'SpT', icon: 'ball', aliases: ['Sport Theorie', 'Sport · Th.'] },
  Kunst: { color: 'pink', short: 'Ku', icon: 'palette', aliases: ['Bildende Kunst'] },
  Musik: { color: 'yellow', short: 'Mu', icon: 'music' },
  Lesen: { color: 'coral', short: 'Le', icon: 'book' },
  Religion: { color: 'purple', short: 'Re', icon: 'book' },
  Biologie: { color: 'green', short: 'Bio', icon: 'leaf' },
  Chemie: { color: 'yellow', short: 'Ch', icon: 'book' },
  Physik: { color: 'blue', short: 'Ph', icon: 'book' },
  'Lernbereich Gesellschaftswissenschaften': { label: 'GeWi', color: 'green', short: 'GeWi', icon: 'book', aliases: ['GeWi', 'LBGW', 'Gesellschaftswissenschaften'] },
  'Informationstechnischer Grundkurs (ITG)': { label: 'ITG', color: 'blue', short: 'ITG', icon: 'calculator', aliases: ['ITG', 'Informationstechnischer Grundkurs'] },
  'Klassenlehrer- bzw. Tutorenstunde': { label: 'KL / TuT', color: 'purple', short: 'KL', icon: 'users', aliases: ['KL / TuT', 'Klassenlehrerstunde', 'Tutorenstunde'] },
  'Sonderpädagogische Förderung': { label: 'Förderung', color: 'neutral', short: 'Fö', icon: 'book', aliases: ['Förderung'] },
  Werkstattpraktikum: { color: 'green', short: 'Pra', icon: 'book' }
};
const normalizeName = value => String(value || '').normalize('NFKC').toLocaleLowerCase('de-DE').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const aliases = new Map(Object.entries(subjects).flatMap(([name, details]) => [name, ...(details.aliases || [])].map(alias => [normalizeName(alias), name])));

export function subjectPresentation(value) {
  const name = String(value || '').trim(), canonical = aliases.get(normalizeName(name)), details = subjects[canonical];
  return {
    key: normalizeName(canonical || name),
    label: details?.label || canonical || name || 'Frei',
    color: details?.color || 'blue',
    short: details?.short || name.slice(0, 2) || '–',
    icon: details?.icon || 'book'
  };
}
