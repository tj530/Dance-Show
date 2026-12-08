// Site sections and pages for the owner side. The address bar holds the page
// (e.g. #/costumes/measurements) so refresh and the browser Back button work.

export const SECTIONS = [
  {
    id: 'show', label: 'Show Lineup',
    pages: [
      { id: 'routines', label: 'Routines', title: 'Routines', desc: 'Your classes and routines for the show, plus show settings.' },
      { id: 'lineup', label: 'Lineup', title: 'Show Lineup', desc: 'Put routines in show order. Optimize spaces out dancers who are in back-to-back numbers.' },
      { id: 'analytics', label: 'Analytics', title: 'Lineup Analytics', desc: 'How well the current lineup spaces out each dancer.' },
    ],
  },
  {
    id: 'costumes', label: 'Costumes',
    pages: [
      { id: 'overview', label: 'Overview', title: 'Costume Overview', desc: 'Progress and everything still missing before costumes are ready.' },
      { id: 'dancers', label: 'Dancers', title: 'Dancer Lookup', desc: 'Everything about one dancer: measurements, sizes, costumes and bags.' },
      { id: 'setup', label: 'Costumes & Sizes', title: 'Costumes & Sizes', desc: 'Pick a class to see its costume, choose each dancer’s size and track the order.' },
      { id: 'measurements', label: 'Measurements', title: 'Measurements', desc: 'Dancer measurements from parents, in inches.' },
      { id: 'charts', label: 'Size Charts', title: 'Size Charts', desc: 'Vendor size charts used to recommend sizes.' },
      { id: 'orders', label: 'Orders', title: 'Orders', desc: 'What to order from each vendor, and what has arrived.' },
      { id: 'labels', label: 'Labels', title: 'Garment Bag Labels', desc: 'Print one label per dancer per class.' },
      { id: 'pickup', label: 'Pickup', title: 'Pickup', desc: 'Scan or check off garment bags as families pick them up.' },
    ],
  },
  {
    id: 'studio', label: 'Studio',
    pages: [
      { id: 'staff', label: 'Staff Logins', title: 'Staff Logins', desc: 'Give teachers a login and choose which classes they can see.' },
      { id: 'import', label: 'Roster Import', title: 'Roster Import', desc: 'Bring in students and classes from Dance Studio Pro.' },
      { id: 'reset', label: 'Reset Data', title: 'Reset Data', desc: 'Remove data from the app. These actions cannot be undone.' },
    ],
  },
];

const PAGES = Object.fromEntries(SECTIONS.flatMap(s => s.pages.map(p => [p.id, { ...p, section: s.id }])));

export const HOME = { id: 'home', section: 'home', title: 'Home' };

export function pageInfo(id) { return PAGES[id] || HOME; }
export function sectionInfo(id) { return SECTIONS.find(s => s.id === id) || null; }
export function hrefFor(pageId, params) {
  const p = PAGES[pageId];
  const q = params ? `?${new URLSearchParams(params)}` : '';
  return p ? `#/${p.section}/${p.id}${q}` : '#/';
}

/** A value after "?" in the address bar, e.g. #/costumes/dancers?d=Emma → hashParam('d') = 'Emma'. */
export function hashParam(name, hash = window.location.hash) {
  const i = hash.indexOf('?');
  return i === -1 ? null : new URLSearchParams(hash.slice(i + 1)).get(name);
}

/** Change or remove "?…" values without adding a Back-button step. */
export function replaceHashParams(params) {
  const [path] = window.location.hash.split('?');
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== null && v !== undefined && v !== ''));
  const q = Object.keys(clean).length ? `?${new URLSearchParams(clean)}` : '';
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${path}${q}`);
}
/** Address bar → page id. "#/costumes" alone opens that section's first page. */
export function pageFromHash(hash) {
  const [sec, page] = hash.split('?')[0].replace(/^#\/?/, '').split('/');
  if (PAGES[page] && PAGES[page].section === sec) return page;
  const s = sectionInfo(sec);
  return s ? s.pages[0].id : 'home';
}
