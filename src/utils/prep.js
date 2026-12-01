import {
  buildClasses, allDancers, effectiveSize, costumeCost, bagKey, parseInches, FIELD_LABEL, diffLabel,
} from './costumes';
import { TIGHTS_COLORS, TIGHTS_STYLES } from './costumeText';

export const STALE_DAYS = 90;
const DAY = 24 * 60 * 60 * 1000;
const daysSince = iso => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / DAY) : null);

const hasMeasurement = m => Object.keys(FIELD_LABEL).some(f => parseInches(m?.[f]) !== null);

/**
 * Everything the Show Prep tab shows, computed from the app's data.
 *   data   — costume data merged with shared costumes (mergeSharedCostumes)
 *   users  — staff profiles (for per-teacher progress / unassigned classes), or null if unknown
 */
export function computePrep({ routines, lineup, data, users }) {
  const classes = buildClasses(routines);
  const dancers = allDancers(routines);
  const chartFor = r => {
    const id = data.costumes[r.title]?.chartId;
    return id ? data.sizeCharts.find(c => c.id === id) : null;
  };

  // ── Per dancer-in-routine facts ────────────────────────────────
  const pairs = []; // one per dancer per routine
  for (const r of routines) {
    for (const d of r.students) {
      const eff = effectiveSize(data, r.title, d);
      const a = data.assignments[r.title]?.[d] || {};
      pairs.push({ r, d, size: eff.size, rec: eff.rec, source: eff.source, diff: eff.diff, note: a.sizeNote || '', received: Boolean(a.received) });
    }
  }

  // ── Progress ────────────────────────────────────────────────────
  const measured = dancers.filter(d => hasMeasurement(data.measurements[d]));
  const bags = classes.flatMap(c => c.dancers.map(d => ({ c, d, key: bagKey(c.key, d) })));
  const pickedUp = bags.filter(b => data.pickups[b.key]?.pickedUp);
  const uploaded = routines.filter(r => data.costumes[r.title]?.sharedId);
  const withPhoto = uploaded.filter(r => data.costumes[r.title]?.hasPhoto);
  const ordered = routines.filter(r => data.costumes[r.title]?.status === 'ordered' || pairs.some(p => p.r === r && p.received));

  const progress = [
    { key: 'measured', label: 'Dancers measured', done: measured.length, total: dancers.length },
    { key: 'uploaded', label: 'Costumes added', done: uploaded.length, total: routines.length },
    { key: 'photos',   label: 'Costume photos', done: withPhoto.length, total: routines.length },
    { key: 'sized',    label: 'Sizes chosen', done: pairs.filter(p => p.size).length, total: pairs.length },
    { key: 'ordered',  label: 'Costumes ordered', done: ordered.length, total: routines.length },
    { key: 'received', label: 'Costumes received', done: pairs.filter(p => p.received).length, total: pairs.length },
    { key: 'pickedup', label: 'Bags picked up', done: pickedUp.length, total: bags.length },
  ];

  const perClass = classes.map(c => {
    const cp = pairs.filter(p => c.routines.includes(p.r));
    const cb = bags.filter(b => b.c === c);
    return {
      key: c.key,
      dancers: c.dancers.length,
      measured: c.dancers.filter(d => hasMeasurement(data.measurements[d])).length,
      uploaded: c.routines.filter(r => data.costumes[r.title]?.sharedId).length,
      routines: c.routines.length,
      sized: cp.filter(p => p.size).length,
      received: cp.filter(p => p.received).length,
      pairs: cp.length,
      ordered: c.routines.filter(r => ordered.includes(r)).length,
      pickedUp: cb.filter(b => data.pickups[b.key]?.pickedUp).length,
      bags: cb.length,
    };
  });

  // ── Flags ───────────────────────────────────────────────────────
  // Each flag: { id, severity: 'high'|'medium'|'low', title, hint, goto: [tab, sub], rows: [[...cells]], columns }
  const flags = [];
  const classOf = d => classes.filter(c => c.dancers.includes(d)).map(c => c.key).join(', ');
  const add = f => { if (f.rows.length) flags.push(f); };

  const newSet = new Set(data.rosterLog?.newStudents || []);
  add({
    id: 'no-measure', severity: 'high', title: 'No measurements',
    hint: 'Ask these families to send measurements.',
    goto: ['costumes', 'measurements'],
    columns: ['Dancer', 'Classes', ''],
    rows: dancers.filter(d => !hasMeasurement(data.measurements[d])).map(d => [d, classOf(d), newSet.has(d) ? 'New in last sync' : '']),
  });

  // Missing a measurement that the dancer's costumes need (per costume kind; inseam/height are optional)
  const partialMap = new Map();
  for (const p of pairs) {
    if (!p.rec?.size || !p.rec.missing?.length) continue;
    if (!partialMap.has(p.d)) partialMap.set(p.d, new Set());
    p.rec.missing.forEach(f => partialMap.get(p.d).add(f));
  }
  const partial = [...partialMap.entries()].map(([d, set]) => [d, [...set].map(f => FIELD_LABEL[f]).join(', '), classOf(d)]);
  add({ id: 'partial', severity: 'medium', title: 'Missing a measurement their size chart needs', hint: 'Size suggestions may be too small.',
    goto: ['costumes', 'measurements'], columns: ['Dancer', 'Missing', 'Classes'], rows: partial });

  add({
    id: 'stale', severity: 'low', title: `Measured more than ${STALE_DAYS} days ago`, hint: 'Kids grow — consider re-measuring before ordering.',
    goto: ['costumes', 'measurements'], columns: ['Dancer', 'Measured', 'Days ago'],
    rows: measured.filter(d => (daysSince(data.measurements[d]?.measuredAt) ?? 0) > STALE_DAYS)
      .map(d => [d, new Date(data.measurements[d].measuredAt).toLocaleDateString(), daysSince(data.measurements[d].measuredAt)]),
  });

  add({
    id: 'over', severity: 'high', title: 'Bigger than the largest size on the chart', hint: 'Check with the vendor for a larger size.',
    goto: ['costumes', 'setup'], columns: ['Dancer', 'Routine', 'Largest size'],
    rows: pairs.filter(p => p.rec?.over).map(p => [p.d, p.r.title, p.rec.size]),
  });

  add({
    id: 'rec-changed', severity: 'medium', title: 'Recommendation changed after sizes were locked',
    hint: 'New measurements point to a different size than the one locked in — check before it ships.',
    goto: ['costumes', 'setup'], columns: ['Dancer', 'Routine', 'Locked', 'Now recommended'],
    rows: pairs.filter(p => p.source === 'locked' && p.diff).map(p => [p.d, p.r.title, p.size, p.rec.size]),
  });

  add({
    id: 'mixed', severity: 'medium', title: 'Measurements point to very different sizes',
    hint: 'Often a measuring mistake — worth re-measuring.',
    goto: ['costumes', 'measurements'], columns: ['Dancer', 'Routine', 'Sizes by measurement'],
    rows: pairs.filter(p => p.rec?.mixed).map(p => [p.d, p.r.title, p.rec.perField.map(f => `${FIELD_LABEL[f.field]} ${f.size}`).join(', ')]),
  });

  add({
    id: 'snug', severity: 'low', title: 'Snug fit at the recommended size',
    hint: 'Right at the top of the size — consider one size up for growing dancers.',
    goto: ['costumes', 'setup'], columns: ['Dancer', 'Routine', 'Recommended', 'Your size'],
    rows: pairs.filter(p => p.rec?.snug && (p.source === 'chart' || p.diff === 0)).map(p => [p.d, p.r.title, p.rec.size, p.size]),
  });

  add({
    id: 'no-size', severity: 'medium', title: 'No size chosen', hint: 'Needs a size before the order goes in.',
    goto: ['costumes', 'setup'], columns: ['Dancer', 'Routine', 'Why'],
    rows: pairs.filter(p => !p.size).map(p => [p.d, p.r.title, chartFor(p.r) ? 'No measurements' : 'No size chart on the costume']),
  });

  add({
    id: 'no-costume', severity: 'high', title: 'No costume added', hint: 'Waiting on the teacher (or you) to add it.',
    goto: ['costumes', 'setup'], columns: ['Routine', 'Class', 'Teacher'],
    rows: routines.filter(r => !data.costumes[r.title]?.sharedId).map(r => {
      const key = classes.find(c => c.routines.includes(r))?.key;
      return [r.title, key, teachersFor(users, key)];
    }),
  });

  add({
    id: 'no-photo', severity: 'low', title: 'Costume has no photo', hint: '',
    goto: ['costumes', 'setup'], columns: ['Routine', 'Costume'],
    rows: uploaded.filter(r => !data.costumes[r.title]?.hasPhoto).map(r => [r.title, data.costumes[r.title].name]),
  });

  add({
    id: 'no-tights', severity: 'medium', title: 'Tights not filled in', hint: 'Needed to order tights.',
    goto: ['costumes', 'setup'], columns: ['Routine', 'Costume'],
    rows: uploaded.filter(r => !data.costumes[r.title]?.tightsNeeded).map(r => [r.title, data.costumes[r.title].name]),
  });

  add({
    id: 'not-ordered', severity: 'medium', title: 'Costume added but not ordered', hint: '',
    goto: ['costumes', 'orders'], columns: ['Routine', 'Costume', 'Vendor'],
    rows: uploaded.filter(r => !ordered.includes(r)).map(r => [r.title, data.costumes[r.title].name, data.costumes[r.title].vendor]),
  });

  add({
    id: 'waiting', severity: 'medium', title: 'Ordered but not fully received', hint: 'Follow up with the vendor on long waits.',
    goto: ['costumes', 'setup'], columns: ['Routine', 'Received', 'Ordered', 'Days waiting'],
    rows: ordered.filter(r => pairs.some(p => p.r === r && !p.received)).map(r => {
      const c = data.costumes[r.title] || {};
      const got = pairs.filter(p => p.r === r && p.received).length;
      return [r.title, `${got}/${r.students.length}`, c.orderDate ? new Date(c.orderDate).toLocaleDateString() : '—', c.orderDate ? daysSince(c.orderDate) : '—'];
    }).sort((a, b) => (Number(b[3]) || 0) - (Number(a[3]) || 0)),
  });

  add({
    id: 'not-picked', severity: 'low', title: 'Received but not picked up', hint: '',
    goto: ['costumes', 'pickup'], columns: ['Dancer', 'Class'],
    rows: bags.filter(b => !data.pickups[b.key]?.pickedUp && b.c.routines.filter(r => r.students.includes(b.d)).every(r => data.assignments[r.title]?.[b.d]?.received))
      .map(b => [b.d, b.c.key]),
  });

  // Not enrolled any more but still has costume work against them
  const enrolled = new Set(dancers);
  const orphan = [];
  for (const [title, byDancer] of Object.entries(data.assignments)) {
    for (const [d, a] of Object.entries(byDancer)) {
      if (!enrolled.has(d) && (a.size || a.received)) orphan.push([d, title, a.received ? 'Costume received' : `Size ${a.size} chosen`]);
    }
  }
  for (const r of routines) {
    for (const [d, a] of Object.entries(data.assignments[r.title] || {})) {
      if (enrolled.has(d) && !r.students.includes(d) && (a.size || a.received)) orphan.push([d, r.title, 'Moved out of this class']);
    }
  }
  add({ id: 'dropped', severity: 'high', title: 'Dropped / moved but has a costume', hint: 'Cancel or reassign their costume.',
    goto: ['costumes', 'setup'], columns: ['Dancer', 'Routine', 'Status'], rows: orphan });

  if (users) {
    const assigned = new Set(users.filter(u => u.role === 'staff').flatMap(u => u.classes || []));
    add({ id: 'no-staff', severity: 'low', title: 'Class has no staff assigned', hint: 'Nobody can add this costume except you.',
      goto: ['staff'], columns: ['Class', 'Routines'],
      rows: classes.filter(c => !assigned.has(c.key)).map(c => [c.key, c.routines.length]) });
  }

  const inLineup = new Set(lineup.map(e => e.routineId).filter(Boolean));
  add({ id: 'not-in-lineup', severity: 'low', title: 'Routine not in the show lineup', hint: 'Add it to the lineup or re-optimize.',
    goto: ['lineup'], columns: ['Routine', 'Dancers'],
    rows: routines.filter(r => !inLineup.has(r.id)).map(r => [r.title, r.students.length]) });

  const order = { high: 0, medium: 1, low: 2 };
  flags.sort((a, b) => order[a.severity] - order[b.severity]);

  // ── Tights & accessories ───────────────────────────────────────
  const tightsMap = new Map(); // "tan|footed" → { color, style, pairs, dancers:Set, routines:[] }
  for (const r of routines) {
    const c = data.costumes[r.title];
    if (c?.tightsNeeded !== 'yes') continue;
    const k = `${c.tightsColor}|${c.tightsStyle}`;
    if (!tightsMap.has(k)) {
      tightsMap.set(k, {
        color: TIGHTS_COLORS.find(([x]) => x === c.tightsColor)?.[1] || '?',
        style: TIGHTS_STYLES.find(([x]) => x === c.tightsStyle)?.[1] || '?',
        pairs: 0, dancers: new Set(), routines: [],
      });
    }
    const t = tightsMap.get(k);
    t.pairs += r.students.length;
    r.students.forEach(d => t.dancers.add(d));
    t.routines.push(r.title);
  }
  const tights = [...tightsMap.values()].sort((a, b) => b.pairs - a.pairs);

  const accMap = new Map();
  for (const r of routines) {
    for (const name of data.costumes[r.title]?.sharedAccessories || []) {
      const k = name.trim().toLowerCase();
      if (!accMap.has(k)) accMap.set(k, { name: name.trim(), qty: 0, routines: [] });
      const a = accMap.get(k);
      a.qty += r.students.length;
      a.routines.push(r.title);
    }
  }
  const accessories = [...accMap.values()].sort((a, b) => b.qty - a.qty);

  // ── Costs (owner only) ─────────────────────────────────────────
  const byVendor = new Map();
  const byClass = classes.map(c => ({ key: c.key, cost: c.routines.reduce((s, r) => s + costumeCost(data.costumes[r.title], r.students.length), 0) }));
  const perDancer = new Map();
  for (const r of routines) {
    const c = data.costumes[r.title];
    const cost = costumeCost(c, r.students.length);
    if (!cost) continue;
    const v = c?.vendor?.trim() || 'No vendor';
    byVendor.set(v, (byVendor.get(v) || 0) + cost);
    const each = cost / Math.max(1, r.students.length);
    r.students.forEach(d => perDancer.set(d, (perDancer.get(d) || 0) + each));
  }
  const total = [...byVendor.values()].reduce((a, b) => a + b, 0);
  const dancerCosts = [...perDancer.entries()].sort((a, b) => b[1] - a[1]);
  const costs = {
    total,
    byVendor: [...byVendor.entries()].sort((a, b) => b[1] - a[1]),
    byClass: byClass.filter(x => x.cost > 0).sort((a, b) => b.cost - a.cost),
    perDancer: dancerCosts,
    avgPerDancer: dancerCosts.length ? dancerCosts.reduce((s, [, v]) => s + v, 0) / dancerCosts.length : 0,
  };

  // ── Teachers ───────────────────────────────────────────────────
  const teachers = (users || []).filter(u => u.role === 'staff').map(u => {
    const mine = classes.filter(c => (u.classes || []).includes(c.key));
    const rs = mine.flatMap(c => c.routines);
    return {
      name: u.name || u.email,
      classes: mine.length,
      routines: rs.length,
      uploaded: rs.filter(r => data.costumes[r.title]?.sharedId).length,
      photos: rs.filter(r => data.costumes[r.title]?.hasPhoto).length,
    };
  }).sort((a, b) => (a.uploaded / Math.max(1, a.routines)) - (b.uploaded / Math.max(1, b.routines)));

  // ── Your sizes vs recommended ──────────────────────────────────
  const comparable = pairs.filter(p => p.rec?.size);
  const sizing = {
    withRec: comparable.length,
    following: comparable.filter(p => p.source === 'chart' || p.diff === 0).length,
    up: comparable.filter(p => p.diff > 0).length,
    down: comparable.filter(p => p.diff < 0).length,
    rows: comparable.filter(p => p.diff).map(p => ({
      dancer: p.d, routine: p.r.title, rec: p.rec.size, chosen: p.size, diff: p.diff,
      label: diffLabel(p.diff), note: p.note, locked: p.source === 'locked',
    })).sort((a, b) => a.routine.localeCompare(b.routine) || a.dancer.localeCompare(b.dancer)),
  };

  return { progress, perClass, flags, tights, accessories, costs, teachers, sizing, rosterLog: data.rosterLog || null };
}

function teachersFor(users, classKey) {
  if (!users) return '';
  return users.filter(u => u.role === 'staff' && (u.classes || []).includes(classKey)).map(u => u.name).join(', ') || 'Nobody assigned';
}
