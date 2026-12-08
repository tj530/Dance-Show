import Papa from 'papaparse';
import { tightsText } from './costumeText';

// ── Measurement fields ──────────────────────────────────────────
// Every measurement is stored in inches. Size charts pick which of these they use.
export const MEASUREMENT_FIELDS = [
  { key: 'girth',  label: 'Girth' },
  { key: 'chest',  label: 'Chest' },
  { key: 'waist',  label: 'Waist' },
  { key: 'hips',   label: 'Hips' },
  { key: 'height', label: 'Height' },
  { key: 'inseam', label: 'Inseam' },
];
export const FIELD_LABEL = Object.fromEntries(MEASUREMENT_FIELDS.map(f => [f.key, f.label]));

// Header aliases used when reading parent measurement files and pasted vendor charts
const FIELD_ALIASES = {
  girth:  ['girth', 'torso'],
  chest:  ['chest', 'bust'],
  waist:  ['waist'],
  hips:   ['hip', 'hips', 'seat'],
  height: ['height', 'tall'],
  inseam: ['inseam'],
};

export function matchFieldHeader(header) {
  const h = String(header).toLowerCase();
  for (const [key, aliases] of Object.entries(FIELD_ALIASES)) {
    if (aliases.some(a => h.includes(a))) return key;
  }
  return null;
}

// ── Number parsing ──────────────────────────────────────────────

const UNICODE_FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 };

/**
 * Parse a measurement in inches. Accepts:
 *   "24", "24.5", "24 1/2", "24½", "24 in", "4'2\"", "4 ft 2 in", "4' 2"
 * Returns a number or null if nothing usable was found.
 */
export function parseInches(value) {
  if (value === null || value === undefined) return null;
  let s = String(value).trim().toLowerCase();
  if (!s) return null;
  for (const [ch, n] of Object.entries(UNICODE_FRACTIONS)) s = s.replace(ch, ` ${n}`);

  // Feet + inches: 4'2", 4 ft 2 in, 4' 2
  const feet = s.match(/^(\d+(?:\.\d+)?)\s*(?:'|ft|feet|foot)\s*(.*)$/);
  if (feet) {
    const rest = parseInches(feet[2].replace(/"|in(ches)?/g, '').trim());
    return Number(feet[1]) * 12 + (rest || 0);
  }

  s = s.replace(/"|inches|inch|in\b/g, '').trim();
  // "24 1/2" or "1/2"
  const frac = s.match(/^(?:(\d+(?:\.\d+)?)\s+)?(\d+)\s*\/\s*(\d+)$/);
  if (frac) {
    const whole = frac[1] ? Number(frac[1]) : 0;
    return whole + Number(frac[2]) / Number(frac[3]);
  }
  // "24 0.5" (from a unicode fraction replacement)
  const parts = s.split(/\s+/).map(Number);
  if (parts.length > 0 && parts.every(n => !isNaN(n))) return parts.reduce((a, b) => a + b, 0);
  return null;
}

/**
 * Parse a size-chart cell into { min, max }.
 *   "22-23.5" → { min: 22, max: 23.5 }   "23 1/2 - 25" → { 23.5, 25 }   "24" → { 24, 24 }
 */
export function parseRange(cell) {
  if (cell === null || cell === undefined || String(cell).trim() === '') return null;
  const pieces = String(cell).split(/\s*(?:-|–|—|\bto\b)\s*/i).filter(Boolean);
  const nums = pieces.map(parseInches).filter(n => n !== null);
  if (nums.length === 0) return null;
  return { min: Math.min(...nums), max: Math.max(...nums) };
}

export function formatInches(n) {
  if (n === null || n === undefined) return '';
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

// ── Size recommendation ─────────────────────────────────────────
//
// How vendors say to size (Weissman, Kellé, Layla's, The Line Up, A Wish Come True):
//  • Use the vendor's own chart for that garment — charts differ between brands.
//  • One-piece costumes (leotards, unitards, dresses): GIRTH is the key measurement.
//    A costume that's tight through the girth can't be worn; one that's loose in the
//    chest can be taken in. So girth always counts, and decides when it's the biggest.
//  • Tops are sized by chest/bust; bottoms by waist/hips (and inseam for pants).
//  • Between sizes → size UP.
//  • Ordering months ahead for growing kids → add 1.5–2" to girth (Weissman).
// The rule below: for each measurement that matters for this kind of costume, find the
// smallest size whose upper limit fits; recommend the LARGEST of those.

/** Kinds of costume — decides which measurements count. */
export const FIT_TYPES = {
  'one-piece': { label: 'One-piece (leotard, unitard, dress)', fields: ['girth', 'chest', 'waist', 'hips', 'height'] },
  top:         { label: 'Top only', fields: ['chest'] },
  bottom:      { label: 'Bottom only (shorts, pants, skirt)', fields: ['waist', 'hips', 'inseam'] },
  set:         { label: 'Two-piece set, one size', fields: ['chest', 'waist', 'hips', 'girth', 'inseam', 'height'] },
};

/** Default kind for a chart: one-piece if it lists girth, else a set. */
export function defaultFitType(chart) {
  return chart?.fields?.includes('girth') ? 'one-piece' : 'set';
}

/** Used when measured, but not worth a "missing" warning (shorts/skirts don't need inseam, etc.). */
const OPTIONAL_FIELDS = new Set(['inseam', 'height']);

/** Within this many inches of a size's upper limit counts as "snug". */
export const SNUG_INCHES = 0.5;

/**
 * Recommend a size for one dancer.
 *   opts.fitType — key of FIT_TYPES (default from the chart)
 *   opts.growth  — inches added to girth for growing dancers (0 = none)
 *
 * Returns { size, index, drivenBy, over, snug, mixed, missing, perField, notes }
 *   perField — [{ field, value, used, size, index, over }] what each measurement points to
 *   over     — a measurement is bigger than the largest size on the chart
 *   snug     — the deciding measurement is within SNUG_INCHES of the size's limit
 *   mixed    — measurements point 2+ sizes apart (often a measuring mistake)
 * or { size: null, reason, missing } when there's nothing to go on.
 */
export function recommendSize(chart, measurements, opts = {}) {
  if (!chart || !chart.rows || chart.rows.length === 0) return { size: null, reason: 'No size chart', missing: [] };
  const m = measurements || {};
  const fitType = FIT_TYPES[opts.fitType] ? opts.fitType : defaultFitType(chart);
  const growth = Number(opts.growth) || 0;
  const wanted = FIT_TYPES[fitType].fields.filter(f => chart.fields.includes(f));
  // If the chart has none of the measurements this kind of costume uses, fall back to all of them
  const fields = wanted.length ? wanted : chart.fields;
  const missing = [];
  const perField = [];

  for (const f of fields) {
    const raw = parseInches(m[f]);
    if (raw === null) { if (!OPTIONAL_FIELDS.has(f)) missing.push(f); continue; }
    const used = f === 'girth' ? raw + growth : raw;
    let index = chart.rows.findIndex(row => {
      const r = parseRange(row[f]);
      return r && used <= r.max;
    });
    let over = false;
    if (index === -1) { index = chart.rows.length - 1; over = true; }
    const limit = parseRange(chart.rows[index][f])?.max;
    perField.push({ field: f, value: raw, used, size: chart.rows[index].size, index, over, limit });
  }

  if (perField.length === 0) return { size: null, reason: 'No measurements', missing };

  // Largest size wins; on a tie, girth is named as the reason (it's the key measurement)
  const best = perField.reduce((a, b) => (b.index > a.index || (b.index === a.index && b.field === 'girth') ? b : a));
  const minIdx = Math.min(...perField.map(p => p.index));
  const over = perField.some(p => p.over);
  const snug = !over && best.limit !== undefined && best.limit - best.used <= SNUG_INCHES && best.index < chart.rows.length - 1;
  const mixed = best.index - minIdx >= 2;

  const notes = [];
  if (over) notes.push(`${perField.filter(p => p.over).map(p => FIELD_LABEL[p.field]).join(', ')} is bigger than the largest size — ask the vendor about a larger size.`);
  if (snug) notes.push(`At the top of ${best.size} for ${FIELD_LABEL[best.field].toLowerCase()} (${formatInches(best.used)}" of ${formatInches(best.limit)}") — consider ${chart.rows[best.index + 1].size} if still growing.`);
  if (mixed) notes.push('Measurements point to sizes far apart — double-check they were measured correctly.');
  if (growth && perField.some(p => p.field === 'girth')) notes.push(`Includes ${formatInches(growth)}" growth room on girth.`);
  if (missing.length) notes.push(`Missing ${missing.map(f => FIELD_LABEL[f].toLowerCase()).join(', ')} — size may be too small.`);

  return { size: best.size, index: best.index, drivenBy: best.field, over, snug, mixed, missing, perField, notes, fitType };
}

/** Position of a size on a chart (for "sized up 1" comparisons), or -1. */
export function sizeIndex(chart, size) {
  return chart ? chart.rows.findIndex(r => r.size === size) : -1;
}

/**
 * Parse a block of text copied from a spreadsheet or a vendor's web page into a size chart.
 * First row = headers ("Size", "Girth", "Chest", …). Columns are split on tabs, or on
 * 2+ spaces / commas if there are no tabs.
 */
export function parsePastedChart(text) {
  const lines = String(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) throw new Error('Paste a header row plus at least one size row.');
  const splitter = lines[0].includes('\t') ? /\t/ : (lines[0].includes(',') ? /,/ : /\s{2,}/);
  const header = lines[0].split(splitter).map(s => s.trim());

  const sizeCol = header.findIndex(h => /size/i.test(h));
  const sCol = sizeCol === -1 ? 0 : sizeCol;
  const colFields = header.map((h, i) => (i === sCol ? null : matchFieldHeader(h)));
  const fields = [...new Set(colFields.filter(Boolean))];
  if (fields.length === 0) throw new Error('No measurement columns recognised. Use headers like Girth, Chest, Waist, Hips, Height.');

  const rows = lines.slice(1).map(line => {
    const cells = line.split(splitter).map(s => s.trim());
    const row = { size: cells[sCol] || '' };
    colFields.forEach((f, i) => { if (f) row[f] = cells[i] || ''; });
    return row;
  }).filter(r => r.size);
  return { fields, rows };
}

// ── Classes & bags ──────────────────────────────────────────────

/**
 * The class a routine belongs to. One garment bag is packed per dancer per class,
 * so a class that performs twice ("Jazz 1", "Jazz 2") gets both costumes in one bag.
 * Routines imported from Dance Studio Pro carry className; for older data we strip a
 * trailing number when a sibling routine shares the same base name.
 */
export function classKeyOf(routine, allRoutines) {
  if (routine.className) return routine.className;
  const m = routine.title.match(/^(.*\S)\s+(\d+)$/);
  if (m && allRoutines.some(r => r.id !== routine.id && !r.className && r.title.match(/^(.*\S)\s+(\d+)$/)?.[1] === m[1])) {
    return m[1];
  }
  return routine.title;
}

/** Group routines by class → [{ key, routines: Routine[], dancers: string[] }] in routine order. */
export function buildClasses(routines) {
  const map = new Map();
  for (const r of routines) {
    const key = classKeyOf(r, routines);
    if (!map.has(key)) map.set(key, { key, routines: [], dancers: [] });
    const c = map.get(key);
    c.routines.push(r);
    for (const d of r.students) if (!c.dancers.includes(d)) c.dancers.push(d);
  }
  return [...map.values()];
}

export function bagKey(classKey, dancer) {
  return `${classKey}::${dancer}`;
}

/**
 * What goes in one garment bag (one dancer, one class): each number's costume and size,
 * plus accessories and tights to pack.
 */
export function bagContents(data, cls, dancer) {
  const routines = cls.routines.filter(r => r.students.includes(dancer));
  const items = routines.map(r => {
    const key = costumeKeyFor(data, r.title, dancer);
    const c = data.costumes[key] || {};
    const a = data.assignments[r.title]?.[dancer] || {};
    return { routine: r, key, costume: c, size: effectiveSize(data, r.title, dancer).size || '', received: Boolean(a.received) };
  });
  const accessories = [...new Set(items.flatMap(i => [
    ...(i.costume.sharedAccessories || []),
    i.costume.accessories?.trim(),
    i.costume.tightsNeeded === 'yes' ? tightsText(i.costume).replace('Tights: ', 'tights (') + ')' : '',
  ]).filter(Boolean))];
  const sizes = items.map(i => i.size).filter(Boolean).join(' / ');
  return { items, accessories, sizes, ready: items.length > 0 && items.every(i => i.received) };
}

/**
 * Combine the owner's private costume data with the shared (staff-editable) costumes.
 * Name, vendor, tights, photo and accessories come from the shared costume; costs, sizes,
 * order status etc. stay private. Every costume screen reads this merged view.
 */
export function mergeSharedCostumes(ownData, sharedCostumes) {
  const costumes = { ...ownData.costumes };
  for (const sh of sharedCostumes || []) {
    const key = versionKey(sh.routineTitle, sh.versionId);
    costumes[key] = {
      ...(costumes[key] || {}),
      versionId: sh.versionId || '', versionLabel: sh.versionLabel || '',
      name: sh.name, vendor: sh.vendor,
      tightsNeeded: sh.tightsNeeded, tightsColor: sh.tightsColor, tightsStyle: sh.tightsStyle,
      sharedId: sh.id, hasPhoto: sh.hasPhoto,
      sharedAccessories: (sh.accessories || []).map(a => a.name).filter(Boolean),
    };
  }
  return { ...ownData, costumes };
}

/** Every dancer across all routines, sorted alphabetically. */
export function allDancers(routines) {
  return [...new Set(routines.flatMap(r => r.students))].sort((a, b) => a.localeCompare(b));
}

/** Map routineId → show slot number, from the lineup (intermissions skipped). */
export function slotMap(lineup) {
  const out = {};
  let n = 1;
  for (const e of lineup) {
    if (e.type === 'intermission') continue;
    if (e.routineId) out[e.routineId] = n;
    n++;
  }
  return out;
}

/**
 * The size a dancer will get for a routine, and how it compares with the recommendation.
 * Returns { size, source, rec, diff, chart }
 *   source — 'manual' (you picked it), 'locked' (recommendation accepted & frozen when ordered),
 *            'chart' (live recommendation), or null
 *   diff   — sizes up (+) or down (−) from the current recommendation, null if not comparable
 */
export function effectiveSize(data, routineKey, dancer) {
  const a = data.assignments[routineKey]?.[dancer];
  const costume = data.costumes[costumeKeyFor(data, routineKey, dancer)];
  const chart = costume?.chartId ? data.sizeCharts.find(c => c.id === costume.chartId) : null;
  const rec = chart
    ? recommendSize(chart, data.measurements[dancer], {
        fitType: costume.fitType,
        growth: costume.noGrowth ? 0 : data.settings?.growthAllowance,
      })
    : { size: null, reason: 'No size chart', missing: [] };
  const size = a?.size || rec.size || null;
  const source = a?.size ? (a.accepted ? 'locked' : 'manual') : rec.size ? 'chart' : null;
  let diff = null;
  if (a?.size && rec.size && chart) {
    const i = sizeIndex(chart, a.size);
    if (i !== -1) diff = i - rec.index;
  }
  return { size, source, rec, diff, chart };
}

// ── Costume versions ────────────────────────────────────────────
// A number usually has one costume, keyed by its title. When dancers wear different
// costumes (girls/boys, a soloist…) each extra version is keyed "Title::versionId", and
// each dancer's choice is stored on their assignment as { version: versionId }.
// Dancers without a choice wear the first (main) costume.

export function versionKey(routineTitle, versionId) {
  return versionId ? `${routineTitle}::${versionId}` : routineTitle;
}

/** Every costume version of a number: the main one first, then any extras. */
export function costumeVersions(data, routineTitle) {
  const prefix = `${routineTitle}::`;
  const extra = Object.keys(data.costumes)
    .filter(k => k.startsWith(prefix) && (data.costumes[k].sharedId || data.costumes[k].name))
    .map(k => ({ key: k, versionId: k.slice(prefix.length), costume: data.costumes[k] }))
    .sort((a, b) => (a.costume.versionLabel || '').localeCompare(b.costume.versionLabel || ''));
  const main = { key: routineTitle, versionId: '', costume: data.costumes[routineTitle] || {} };
  return [main, ...extra].map((v, i) => ({ ...v, label: versionName(v.costume, i) }));
}

export function versionName(costume, index) {
  return costume?.versionLabel || (index === 0 ? 'Main costume' : `Costume ${index + 1}`);
}

/** Which costume (key into data.costumes) a dancer wears in a number. */
export function costumeKeyFor(data, routineTitle, dancer) {
  const v = data.assignments[routineTitle]?.[dancer]?.version;
  const key = versionKey(routineTitle, v);
  return v && data.costumes[key] && (data.costumes[key].sharedId || data.costumes[key].name) ? key : routineTitle;
}

/** Versions of a number, each with the dancers who wear it. */
export function costumeGroups(data, routine) {
  return costumeVersions(data, routine.title).map(v => ({
    ...v, dancers: routine.students.filter(d => costumeKeyFor(data, routine.title, d) === v.key),
  }));
}

/** Best guess at which version a dancer wears from its name ("Girls", "Boys"…) and their gender. */
export function versionForGender(versions, gender) {
  if (!gender) return null;
  const want = gender === 'F' ? /\b(girls?|female|wom[ae]n|ladies|lady)\b/i : /\b(boys?|male|m[ae]n|gents?|guys)\b/i;
  return versions.find(v => want.test(v.costume.versionLabel || '')) || null;
}

/** Normalise whatever a roster says ("Female", "girl", "F") to 'F', 'M' or ''. */
export function normalizeGender(text) {
  const t = String(text || '').trim().toLowerCase();
  if (/^(f|female|girl|g|woman|w)$/.test(t)) return 'F';
  if (/^(m|male|boy|b|man)$/.test(t)) return 'M';
  return '';
}

/** How comfortable the recommended size is: over | mixed | snug | partial | good. */
export function fitClass(rec) {
  if (rec.over) return 'over';
  if (rec.mixed) return 'mixed';
  if (rec.snug) return 'snug';
  if (rec.missing?.length) return 'partial';
  return 'good';
}
export function fitWord(rec) {
  return { over: 'over chart', mixed: 'check', snug: 'snug', partial: 'partial', good: 'good fit' }[fitClass(rec)];
}

/** "Sized up 1", "Sized down 2", "Same" for a diff from effectiveSize. */
export function diffLabel(diff) {
  if (diff === null || diff === undefined) return '';
  if (diff === 0) return 'Same';
  return `${diff > 0 ? 'Up' : 'Down'} ${Math.abs(diff)}`;
}

/** Order + receiving status for one routine's costume. */
export function costumeStatus(data, routine, dancers = null) {
  // With several costume versions, look at every version somebody wears
  const all = costumeGroups(data, routine);
  const worn = all.filter(g => g.dancers.length > 0);
  const groups = worn.length ? worn : all.slice(0, 1);
  const inScope = dancers || routine.students;
  const total = inScope.length;
  const received = inScope.filter(d => data.assignments[routine.title]?.[d]?.received).length;
  const used = dancers ? [data.costumes[costumeKeyFor(data, routine.title, dancers[0])] || {}] : groups.map(g => g.costume);
  if (used.length === 0 || used.some(c => !c?.name)) return { key: 'none', label: 'Not set up', received, total };
  if (received > 0 && received >= total) return { key: 'received', label: 'Received', received, total };
  if (received > 0) return { key: 'partial', label: `Received ${received}/${total}`, received, total };
  if (used.every(c => c.status === 'ordered')) return { key: 'ordered', label: 'Ordered', received, total };
  if (used.some(c => c.status === 'ordered')) return { key: 'not-ordered', label: 'Partly ordered', received, total };
  return { key: 'not-ordered', label: 'Not ordered', received, total };
}

/** Total cost of a routine's costumes across every version. */
export function routineCost(data, routine) {
  return costumeGroups(data, routine).reduce((sum, g) => sum + (g.dancers.length ? costumeCost(g.costume, g.dancers.length) : 0), 0);
}

/** My cost for one routine's costumes: unit × dancers + extra (shipping, fees). */
export function costumeCost(costume, qty) {
  if (!costume) return 0;
  const unit = Number(costume.unitCost) || 0;
  const extra = Number(costume.extraCost) || 0;
  return unit * qty + extra;
}

export function money(n) {
  return `$${(Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ── Name matching for imported measurement files ────────────────

function normName(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Find the roster dancer matching an imported name, trying "Last, First" ↔ "First Last". */
export function matchDancer(name, roster) {
  const n = normName(name);
  if (!n) return null;
  const byNorm = new Map(roster.map(d => [normName(d), d]));
  if (byNorm.has(n)) return byNorm.get(n);
  // "Smith, Emma" → "emma smith"
  if (String(name).includes(',')) {
    const [last, first] = String(name).split(',');
    const swapped = normName(`${first} ${last}`);
    if (byNorm.has(swapped)) return byNorm.get(swapped);
  }
  // Roster may be "Smith, Emma" while the file says "Emma Smith"
  for (const d of roster) {
    if (d.includes(',')) {
      const [last, first] = d.split(',');
      if (normName(`${first} ${last}`) === n) return d;
    }
  }
  return null;
}

/**
 * Read a parent-measurement CSV. Recognises a "Name" column (or First/Last columns)
 * and any measurement columns by header. Returns [{ name, values: {field: string}, notes }].
 */
export function parseMeasurementCSV(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: ({ data, meta }) => {
        const headers = meta.fields || [];
        const lower = headers.map(h => h.toLowerCase().trim());
        const firstCol = headers[lower.findIndex(h => h.includes('first'))];
        const lastCol  = headers[lower.findIndex(h => h.includes('last'))];
        const nameCol  = headers[lower.findIndex(h => (h.includes('name') || h.includes('dancer') || h.includes('student')) && !h.includes('first') && !h.includes('last') && !h.includes('parent'))];
        const notesCol = headers[lower.findIndex(h => h.includes('note'))];
        const genderCol = headers[lower.findIndex(h => h.includes('gender') || h === 'sex' || h === 'boy/girl')];
        const fieldCols = headers.map(h => [h, matchFieldHeader(h)]).filter(([, f]) => f);

        if (!nameCol && !(firstCol && lastCol)) {
          reject(new Error('Could not find a Name column (or First Name + Last Name columns).'));
          return;
        }
        if (fieldCols.length === 0) {
          reject(new Error('No measurement columns found. Use headers like Girth, Chest, Waist, Hips, Height.'));
          return;
        }
        const rows = data.map(row => {
          const name = nameCol ? row[nameCol] : `${row[firstCol] || ''} ${row[lastCol] || ''}`;
          const values = {};
          fieldCols.forEach(([h, f]) => { if (String(row[h] || '').trim()) values[f] = String(row[h]).trim(); });
          return {
            name: String(name || '').trim(), values,
            notes: notesCol ? String(row[notesCol] || '').trim() : '',
            gender: genderCol ? normalizeGender(row[genderCol]) : '',
          };
        }).filter(r => r.name);
        resolve(rows);
      },
      error: reject,
    });
  });
}

export function measurementTemplateCSV() {
  return `Dancer Name,Gender,Girth,Chest,Waist,Hips,Height,Inseam,Notes
Emma Smith,Girl,44,24,22,25,4'2",21,
`;
}

// ── Files & printing ────────────────────────────────────────────

export function downloadText(filename, text, type = 'text/csv') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function toCSV(headers, rows) {
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\n');
}

export function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Print a standalone HTML document through a hidden iframe (no popup blocker issues). */
export function printHtml(html) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write(html);
  doc.close();
  // Give the browser a moment to lay out before opening the print dialog
  setTimeout(() => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1000);
  }, 250);
}

/** A plain printable report page (order sheets, pickup sign-off sheets). */
export function reportDocument(title, bodyHtml) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  @page { size: letter; margin: 0.5in; }
  body { font-family: Helvetica, Arial, sans-serif; color: #111; font-size: 11pt; margin: 0; }
  h1 { font-size: 16pt; margin: 0 0 4pt; }
  h2 { font-size: 13pt; margin: 18pt 0 4pt; border-bottom: 2px solid #111; padding-bottom: 2pt; }
  h3 { font-size: 11pt; margin: 10pt 0 4pt; }
  .sub { color: #555; font-size: 9.5pt; margin-bottom: 8pt; }
  table { width: 100%; border-collapse: collapse; margin: 4pt 0 10pt; }
  th, td { border: 1px solid #999; padding: 4pt 6pt; text-align: left; vertical-align: top; }
  th { background: #eee; font-size: 9.5pt; }
  td.num, th.num { text-align: right; }
  .sig { height: 22pt; }
  .page-break { page-break-before: always; }
  .section { page-break-inside: avoid; }
  .total td { font-weight: bold; }
</style></head><body>${bodyHtml}</body></html>`;
}

// ── Avery label templates (US Letter) ───────────────────────────
// Dimensions in inches from Avery's published template specs.
export const LABEL_TEMPLATES = {
  '5163': { name: 'Avery 5163 / 8163 / 5263 — 2" × 4" (10 per sheet)', cols: 2, rows: 5, w: 4, h: 2, top: 0.5, left: 0.15625, hGap: 0.1875, vGap: 0, size: 'md' },
  '5164': { name: 'Avery 5164 / 8164 — 3⅓" × 4" (6 per sheet)',        cols: 2, rows: 3, w: 4, h: 3.3333, top: 0.5, left: 0.15625, hGap: 0.1875, vGap: 0, size: 'lg' },
  '5168': { name: 'Avery 5168 — 3½" × 5" (4 per sheet)',               cols: 2, rows: 2, w: 3.5, h: 5, top: 0.5, left: 0.5, hGap: 0.5, vGap: 0, size: 'lg' },
  '5160': { name: 'Avery 5160 / 8160 — 1" × 2⅝" (30 per sheet)',       cols: 3, rows: 10, w: 2.625, h: 1, top: 0.5, left: 0.1875, hGap: 0.125, vGap: 0, size: 'sm' },
};

/**
 * Build the printable label sheet document.
 * labels: [{ dancer, className, lines: [{ slot, title, costume, size }], accessories, showName, bagCount, qr }]
 * qr: optional SVG markup, printed in the bottom-right corner (not on the small 1" labels).
 * startAt: 1-based position on the first sheet (to reuse a partly used sheet).
 */
export function labelSheetDocument(labels, templateId, { startAt = 1, outline = false } = {}) {
  const t = LABEL_TEMPLATES[templateId] || LABEL_TEMPLATES['5163'];
  const perSheet = t.cols * t.rows;
  const cells = [...Array(Math.max(0, Math.min(startAt - 1, perSheet - 1))).fill(null), ...labels];
  const sheets = [];
  for (let i = 0; i < cells.length; i += perSheet) sheets.push(cells.slice(i, i + perSheet));
  if (sheets.length === 0) sheets.push([]);

  const fs = { sm: { name: 11, cls: 8, line: 7 }, md: { name: 20, cls: 12, line: 11 }, lg: { name: 26, cls: 15, line: 13 } }[t.size];

  const labelHtml = l => {
    if (!l) return '';
    const lines = t.size === 'sm'
      ? `<div class="line">${escapeHtml(l.lines.map(x => x.size ? `${x.size}` : '').filter(Boolean).join(' / '))}</div>`
      : l.lines.map(x => {
          const text = [x.title, x.costume].filter(Boolean).map(escapeHtml).join(' — ');
          return `<div class="line">${x.slot ? `<b>#${x.slot}</b> ` : ''}${text}${x.size ? ` <span class="size">${escapeHtml(x.size)}</span>` : ''}</div>`;
        }).join('');
    const qr = l.qr && t.size !== 'sm' ? `<div class="qr">${l.qr}</div>` : '';
    return `<div class="content"><div class="name">${escapeHtml(l.dancer)}</div>
      <div class="cls">${escapeHtml(l.className)}</div>
      ${lines}
      ${l.accessories && t.size !== 'sm' ? `<div class="acc">Includes: ${escapeHtml(l.accessories)}</div>` : ''}
      ${t.size !== 'sm' && (l.showName || l.bagCount > 1) ? `<div class="foot"><span>${escapeHtml(l.showName || '')}</span>${l.bagCount > 1 ? `<span>${l.bagIndex} of ${l.bagCount} bags</span>` : ''}</div>` : ''}</div>${qr}`;
  };

  const sheetHtml = sheet => {
    const cellsHtml = [];
    for (let i = 0; i < perSheet; i++) {
      const row = Math.floor(i / t.cols), col = i % t.cols;
      const x = t.left + col * (t.w + t.hGap);
      const y = t.top + row * (t.h + t.vGap);
      cellsHtml.push(`<div class="label" style="left:${x}in;top:${y}in">${labelHtml(sheet[i])}</div>`);
    }
    return `<div class="sheet">${cellsHtml.join('')}</div>`;
  };

  return `<!doctype html><html><head><meta charset="utf-8"><title>Garment bag labels</title>
<style>
  @page { size: 8.5in 11in; margin: 0; }
  html, body { margin: 0; padding: 0; background: #888; }
  body { font-family: Helvetica, Arial, sans-serif; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .sheet { position: relative; width: 8.5in; height: 11in; background: #fff; overflow: hidden; margin: 0 auto 0.25in; page-break-after: always; }
  .sheet:last-child { page-break-after: auto; }
  .label { position: absolute; width: ${t.w}in; height: ${t.h}in; box-sizing: border-box;
           padding: ${t.size === 'sm' ? '0.06in 0.12in' : '0.14in 0.2in'}; overflow: hidden;
           display: flex; gap: 0.1in;
           ${outline ? 'outline: 1px dashed #bbb; outline-offset: -1px;' : ''} }
  .content { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: ${t.size === 'sm' ? 0 : 2}pt; }
  .qr { flex-shrink: 0; align-self: flex-end; width: ${t.size === 'lg' ? 1.2 : 0.95}in; height: ${t.size === 'lg' ? 1.2 : 0.95}in; }
  .qr svg { width: 100%; height: 100%; display: block; }
  .name { font-size: ${fs.name}pt; font-weight: 800; line-height: 1.05; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cls { font-size: ${fs.cls}pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.3pt; border-bottom: 1px solid #000; padding-bottom: 1pt; margin-bottom: 1pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .line { font-size: ${fs.line}pt; line-height: 1.2; }
  .size { display: inline-block; border: 1.2px solid #000; border-radius: 3pt; padding: 0 3pt; font-weight: 800; }
  .acc { font-size: ${fs.line - 1}pt; font-style: italic; }
  .foot { margin-top: auto; display: flex; justify-content: space-between; font-size: ${fs.line - 1.5}pt; color: #333; }
  @media print { html, body { background: none; } .sheet { margin: 0; } }
</style></head><body>${sheets.map(sheetHtml).join('')}</body></html>`;
}
