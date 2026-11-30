import { buildClasses } from './costumes';

/*
 * Roster sync — compare a fresh Dance Studio Pro enrollment export with the routines
 * already in the app, and update students in place instead of re-importing from scratch.
 * Routine ids, titles, lineup positions and all costume data are kept.
 */

const norm = s => String(s).trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * @param routines   current routines
 * @param dspClasses [{ title, students }] parsed from the DSP export
 * @returns a preview of what would change
 */
export function diffRoster(routines, dspClasses) {
  const classes = buildClasses(routines);
  const byNorm = new Map(classes.map(c => [norm(c.key), c]));
  const matched = new Set();
  const classChanges = [];
  const newClasses = [];

  for (const dc of dspClasses) {
    const existing = byNorm.get(norm(dc.title));
    if (!existing) { newClasses.push(dc); continue; }
    matched.add(existing.key);
    const before = new Set(existing.dancers);
    const after = new Set(dc.students);
    const added = dc.students.filter(s => !before.has(s));
    const removed = existing.dancers.filter(s => !after.has(s));
    classChanges.push({ key: existing.key, title: dc.title, added, removed, students: dc.students, routines: existing.routines });
  }

  const missingClasses = classes.filter(c => !matched.has(c.key));

  // Students across the whole studio
  const oldAll = new Set(classes.flatMap(c => c.dancers));
  const newAll = new Set(dspClasses.flatMap(c => c.students));
  const newStudents = [...newAll].filter(s => !oldAll.has(s)).sort();
  // Dancers only in app-only routines (solos, combined numbers…) aren't "gone" — those routines are kept by default
  const inMissing = new Set(missingClasses.flatMap(c => c.dancers));
  const goneStudents = [...oldAll].filter(s => !newAll.has(s) && !inMissing.has(s)).sort();

  return { classChanges, newClasses, missingClasses, newStudents, goneStudents };
}

/**
 * Apply a sync preview.
 * newClassCounts: { [title]: 1|2|3 } routines to create per new class
 * removeMissing:  Set of class keys (not in the export) whose routines should be deleted
 * Returns the new routine list and the ids of routines that were removed.
 */
export function applyRoster(routines, diff, newClassCounts, removeMissing) {
  const changeByKey = new Map(diff.classChanges.map(c => [c.key, c]));
  const removedIds = new Set();
  const classes = buildClasses(routines);
  const keyOf = new Map(classes.flatMap(c => c.routines.map(r => [r.id, c.key])));

  const updated = [];
  for (const r of routines) {
    const key = keyOf.get(r.id);
    if (removeMissing.has(key)) { removedIds.add(r.id); continue; }
    const ch = changeByKey.get(key);
    if (!ch) { updated.push(r); continue; }
    const cls = classes.find(c => c.key === key);
    // A routine with the whole class gets the whole new class. A routine with only part of the
    // class (a hand-picked group) just loses dropped students — new students aren't added to it.
    const hadWholeClass = cls.dancers.every(d => r.students.includes(d));
    const keep = r.students.filter(s => ch.students.includes(s));
    const students = hadWholeClass ? [...keep, ...ch.added] : keep;
    updated.push({ ...r, students, className: r.className || key });
  }

  let n = 0;
  for (const c of diff.newClasses) {
    const count = newClassCounts[c.title] ?? 1;
    for (let i = 1; i <= count; i++) {
      updated.push({
        id: `r-${Date.now()}-sync-${n++}`,
        title: count === 1 ? c.title : `${c.title} ${i}`,
        className: c.title,
        students: c.students,
        act: null, position: null, style: '', level: '',
      });
    }
  }
  return { routines: updated, removedIds };
}
