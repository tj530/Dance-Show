import React, { useMemo, useState } from 'react';
import {
  effectiveSize, costumeCost, costumeStatus, money, printHtml, reportDocument, costumeGroups, costumeVersions,
  escapeHtml, downloadText, toCSV,
} from '../../utils/costumes';
import { tightsText } from '../../utils/costumeText';

/**
 * Orders — size counts per costume, grouped by vendor, ready to place the order.
 * Costs appear only in Owner view.
 */
export default function OrdersPanel({ routines, data, staff, showName }) {
  const [withNames, setWithNames] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all'); // all | not-ordered

  const vendors = useMemo(() => {
    const map = new Map();
    // One order line per costume — a number with girls' and boys' costumes gets two
    for (const r of routines) for (const g of costumeGroups(data, r)) {
      const c = g.costume;
      if (!c?.name) continue;
      const many = costumeVersions(data, r.title).length > 1;
      if (many && g.dancers.length === 0) continue;
      const st = costumeStatus(data, r, many ? g.dancers : null);
      if (statusFilter === 'not-ordered' && st.key !== 'not-ordered') continue;
      const chart = c.chartId ? data.sizeCharts.find(x => x.id === c.chartId) : null;
      const order = chart ? chart.rows.map(x => x.size) : [];

      // Count each size; keep dancer names for the optional roster
      const bySize = new Map();
      const noSize = [];
      for (const d of g.dancers) {
        const s = effectiveSize(data, r.title, d).size;
        if (!s) { noSize.push(d); continue; }
        if (!bySize.has(s)) bySize.set(s, []);
        bySize.get(s).push(d);
      }
      const sizes = [...bySize.keys()].sort((a, b) => {
        const ia = order.indexOf(a), ib = order.indexOf(b);
        if (ia === -1 && ib === -1) return a.localeCompare(b);
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
      }).map(s => ({ size: s, dancers: bySize.get(s) }));

      const vendor = c.vendor?.trim() || 'No vendor entered';
      if (!map.has(vendor)) map.set(vendor, []);
      map.get(vendor).push({
        key: g.key, routine: r, title: many ? `${r.title} (${g.label})` : r.title,
        costume: c, sizes, noSize, status: st, qty: g.dancers.length, cost: costumeCost(c, g.dancers.length),
      });
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [routines, data, statusFilter]);

  const notSetUp = routines.filter(r => costumeStatus(data, r).key === 'none');
  const grand = vendors.reduce((s, [, items]) => s + items.reduce((t, i) => t + i.cost, 0), 0);

  function print() {
    const body = [`<h1>${escapeHtml(showName)} — Costume order sheet</h1><div class="sub">Printed ${new Date().toLocaleDateString()}</div>`];
    vendors.forEach(([vendor, items], vi) => {
      body.push(`<div class="${vi > 0 ? 'page-break' : ''}"><h2>${escapeHtml(vendor)}</h2>`);
      items.forEach(it => {
        const c = it.costume;
        const details = [c.styleNumber && `Style #${c.styleNumber}`, c.color && `Color: ${c.color}`, c.orderNumber && `Order #${c.orderNumber}`, tightsText(c), c.sharedAccessories?.length && `Accessories: ${c.sharedAccessories.join(', ')}`].filter(Boolean).join(' · ');
        body.push(`<div class="section"><h3>${escapeHtml(it.title)} — ${escapeHtml(c.name)}</h3>${details ? `<div class="sub">${escapeHtml(details)}</div>` : ''}
          <table><tr><th>Size</th><th class="num">Qty</th>${withNames ? '<th>Dancers</th>' : ''}</tr>
          ${it.sizes.map(s => `<tr><td>${escapeHtml(s.size)}</td><td class="num">${s.dancers.length}</td>${withNames ? `<td>${escapeHtml(s.dancers.join(', '))}</td>` : ''}</tr>`).join('')}
          ${it.noSize.length ? `<tr><td><i>No size yet</i></td><td class="num">${it.noSize.length}</td>${withNames ? `<td>${escapeHtml(it.noSize.join(', '))}</td>` : ''}</tr>` : ''}
          <tr class="total"><td>Total</td><td class="num">${it.qty}</td>${withNames ? '<td></td>' : ''}</tr></table>
          ${!staff ? `<div class="sub">My cost: ${money(c.unitCost)} × ${it.qty}${Number(c.extraCost) ? ` + ${money(c.extraCost)} fees` : ''} = <b>${money(it.cost)}</b></div>` : ''}</div>`);
      });
      if (!staff) body.push(`<div class="sub"><b>${escapeHtml(vendor)} total: ${money(items.reduce((t, i) => t + i.cost, 0))}</b></div>`);
      body.push('</div>');
    });
    if (!staff) body.push(`<h2>Grand total: ${money(grand)}</h2>`);
    printHtml(reportDocument('Costume order sheet', body.join('')));
  }

  function exportCSV() {
    const headers = ['Vendor', 'Routine', 'Costume', 'Style #', 'Color', 'Size', 'Qty', 'Dancers', ...(staff ? [] : ['Unit cost', 'Line cost'])];
    const rows = [];
    vendors.forEach(([vendor, items]) => items.forEach(it => {
      const all = [...it.sizes, ...(it.noSize.length ? [{ size: '(no size yet)', dancers: it.noSize }] : [])];
      all.forEach(s => rows.push([
        vendor, it.title, it.costume.name, it.costume.styleNumber || '', it.costume.color || '',
        s.size, s.dancers.length, s.dancers.join('; '),
        ...(staff ? [] : [Number(it.costume.unitCost) || 0, ((Number(it.costume.unitCost) || 0) * s.dancers.length).toFixed(2)]),
      ]));
    }));
    downloadText('costume_orders.csv', toCSV(headers, rows));
  }

  return (
    <div className="card">
      <div className="card-header">
        <h2>Order summary</h2>
        <div className="cos-header-actions">
          <select className="cos-small-select" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="all">All costumes</option>
            <option value="not-ordered">Not ordered yet</option>
          </select>
          <label className="cos-inline-check"><input type="checkbox" checked={withNames} onChange={e => setWithNames(e.target.checked)} /> Dancer names per size</label>
          <button className="btn-sm" onClick={exportCSV} disabled={vendors.length === 0}>Export CSV</button>
          <button className="btn-sm cos-btn-accent" onClick={print} disabled={vendors.length === 0}>Print order sheets</button>
        </div>
      </div>

      {notSetUp.length > 0 && (
        <p className="cos-warn cos-hint">{notSetUp.length} routine(s) have no costume entered yet: {notSetUp.map(r => r.title).join(', ')}</p>
      )}

      {vendors.length === 0 && <p className="empty">No costumes to show. Enter costume names on the Costumes &amp; Sizes tab.</p>}

      {vendors.map(([vendor, items]) => (
        <div key={vendor} className="cos-vendor">
          <div className="cos-vendor-head">
            <h3>{vendor}</h3>
            {!staff && <span className="cos-total">{money(items.reduce((t, i) => t + i.cost, 0))}</span>}
          </div>
          <div className="cos-order-grid">
            {items.map(it => (
              <div key={it.key} className="cos-order-card">
                <div className="cos-order-title">
                  <strong>{it.title}</strong>
                  <span className={`cos-status st-${it.status.key}`}>{it.status.label}</span>
                </div>
                <div className="field-hint">{it.costume.name}{it.costume.styleNumber ? ` · #${it.costume.styleNumber}` : ''}{it.costume.color ? ` · ${it.costume.color}` : ''}{tightsText(it.costume) ? ` · ${tightsText(it.costume)}` : ''}</div>
                {it.costume.sharedAccessories?.length > 0 && <div className="field-hint">Accessories: {it.costume.sharedAccessories.join(', ')}</div>}
                <div className="cos-size-chips">
                  {it.sizes.map(s => (
                    <span key={s.size} className="cos-size-chip" title={s.dancers.join(', ')}><b>{s.size}</b> × {s.dancers.length}</span>
                  ))}
                  {it.noSize.length > 0 && <span className="cos-size-chip warn" title={it.noSize.join(', ')}>No size × {it.noSize.length}</span>}
                </div>
                {withNames && (
                  <ul className="cos-name-list">
                    {it.sizes.map(s => <li key={s.size}><b>{s.size}:</b> {s.dancers.join(', ')}</li>)}
                    {it.noSize.length > 0 && <li className="cos-warn"><b>No size:</b> {it.noSize.join(', ')}</li>}
                  </ul>
                )}
                <div className="cos-order-foot">
                  <span>Total {it.qty}</span>
                  {!staff && <span>{money(it.cost)}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      {!staff && vendors.length > 0 && <div className="cos-grand">Grand total <b>{money(grand)}</b></div>}
    </div>
  );
}
