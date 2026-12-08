import { escapeHtml, reportDocument, costumeGroups, costumeKeyFor } from './costumes';
import { tightsText } from './costumeText';

/** How close (in routines) a dancer's next number has to be to count as a quick change. */
export const QUICK_CHANGE_WITHIN = 3;

/**
 * Backstage run sheet — the show in order, with each number's costume, tights and accessories,
 * and every quick change (a dancer who is back on stage within a few numbers in a different costume).
 *   data: costume data merged with shared costumes (numbers can have several costume versions)
 */
export function runSheetDocument({ lineup, routines, data, showName }) {
  const costumeOf = (r, d) => data.costumes[costumeKeyFor(data, r.title, d)] || {};
  const byId = Object.fromEntries(routines.map(r => [r.id, r]));

  // Flatten to show order, remembering where intermissions fall (a break resets quick changes)
  const items = [];
  let slot = 0;
  let act = 1;
  for (const e of lineup) {
    if (e.type === 'intermission') { items.push({ type: 'break', label: e.label }); act++; continue; }
    const r = byId[e.routineId];
    if (!r) continue;
    const groups = costumeGroups(data, r);
    const worn = groups.length > 1 ? groups.filter(g => g.dancers.length) : groups;
    items.push({ type: 'routine', slot: ++slot, act, r, groups: worn, many: groups.length > 1 });
  }
  const shows = items.filter(i => i.type === 'routine');

  // For each number: who has to leave quickly to change for an upcoming number
  const quick = new Map();
  shows.forEach((it, i) => {
    const list = [];
    for (const d of it.r.students) {
      const next = shows.slice(i + 1, i + 1 + QUICK_CHANGE_WITHIN).find(n => n.act === it.act && n.r.students.includes(d));
      if (next) {
        const between = next.slot - it.slot - 1;
        const now = costumeOf(it.r, d).name, then = costumeOf(next.r, d).name;
        const same = then && then === now;
        list.push(`${escapeHtml(d)} → #${next.slot}${same ? ' (same costume)' : ''} <i>${between === 0 ? 'NEXT number' : `${between} between`}</i>`);
      }
    }
    quick.set(it, list);
  });

  const rows = items.map(it => {
    if (it.type === 'break') return `<tr class="break"><td colspan="5">${escapeHtml(it.label)}</td></tr>`;
    const prefix = g => (it.many ? `<b>${escapeHtml(g.label)}</b> (${g.dancers.length}): ` : '');
    const names = it.groups.map(g => prefix(g) + escapeHtml(g.costume.name || '—')).join('<br>');
    const extras = it.groups.map(g => {
      const list = [tightsText(g.costume), ...(g.costume.sharedAccessories || []), g.costume.accessories].filter(Boolean).map(escapeHtml).join(', ');
      return list ? prefix(g) + list : '';
    }).filter(Boolean).join('<br>');
    const q = quick.get(it);
    return `<tr>
      <td class="num"><b>${it.slot}</b></td>
      <td><b>${escapeHtml(it.r.title)}</b><div class="sub">${it.r.students.length} dancers</div></td>
      <td>${names || '—'}</td>
      <td>${extras || '—'}</td>
      <td class="${q.length ? 'qc' : ''}">${q.length ? q.join('<br>') : ''}</td>
    </tr>`;
  }).join('');

  const totalQuick = [...quick.values()].reduce((s, l) => s + l.length, 0);
  const body = `
    <h1>${escapeHtml(showName)} — Backstage run sheet</h1>
    <div class="sub">${shows.length} numbers · ${totalQuick} quick change${totalQuick === 1 ? '' : 's'} (back on stage within ${QUICK_CHANGE_WITHIN} numbers) · printed ${new Date().toLocaleDateString()}</div>
    <style>
      tr.break td { background: #222; color: #fff; font-weight: bold; text-align: center; text-transform: uppercase; letter-spacing: 1pt; }
      td.qc { background: #fff4d6; font-size: 9.5pt; }
      tr { page-break-inside: avoid; }
    </style>
    <table>
      <tr><th class="num" style="width:5%">#</th><th style="width:24%">Number</th><th style="width:20%">Costume</th><th style="width:22%">Tights &amp; accessories</th><th style="width:29%">Quick changes</th></tr>
      ${rows}
    </table>`;
  return reportDocument('Backstage run sheet', body);
}
