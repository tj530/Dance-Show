import React, { useCallback, useMemo, useState } from 'react';
import { bagKey, bagContents, printHtml, reportDocument, escapeHtml, downloadText, toCSV } from '../../utils/costumes';
import { bagCode } from '../../utils/pickupCodes';
import { hrefFor } from '../../utils/routes';
import useHashParam from '../../useHashParam';
import PickupScanner from './PickupScanner';

/**
 * Pickup — check off each garment bag as families collect it.
 * Search a dancer's name to see every bag they should get, or scan the QR codes on the labels.
 * A bag's QR code opens this page with ?bag=<code>, so a phone's own camera app works too.
 */
export default function PickupPanel({ classes, data, api, showName }) {
  const [search, setSearch] = useState('');
  const [view, setView] = useState('class'); // class | dancer
  const [hidePicked, setHidePicked] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [linkCode, setLinkCode] = useHashParam('bag');

  const bags = useMemo(() => {
    const out = [];
    classes.forEach(c => c.dancers.forEach(d => {
      const key = bagKey(c.key, d);
      const contents = bagContents(data, c, d);
      out.push({
        key, code: bagCode(key), dancer: d, className: c.key, contents,
        sizes: contents.items.map(i => i.size || '?').join(' / '),
        ready: contents.ready,
        pickup: data.pickups[key] || {},
      });
    }));
    return out;
  }, [classes, data]);

  const q = search.toLowerCase();
  const shown = bags.filter(b =>
    (!q || b.dancer.toLowerCase().includes(q) || b.className.toLowerCase().includes(q)) &&
    (!hidePicked || !b.pickup.pickedUp)
  );
  const pickedCount = bags.filter(b => b.pickup.pickedUp).length;

  // Group for display
  const groups = useMemo(() => {
    const map = new Map();
    for (const b of shown) {
      const g = view === 'class' ? b.className : b.dancer;
      if (!map.has(g)) map.set(g, []);
      map.get(g).push(b);
    }
    const entries = [...map.entries()];
    if (view === 'dancer') entries.sort((a, b) => a[0].localeCompare(b[0]));
    return entries;
  }, [shown, view]);

  function toggle(b, checked) {
    api.updatePickup(b.key, checked
      ? { pickedUp: true, date: new Date().toISOString() }
      : { pickedUp: false, date: '' });
  }
  const findBag = useCallback(code => bags.find(b => b.code === code) || null, [bags]);
  const linkBag = linkCode ? findBag(linkCode) : null;
  const closeScanner = useCallback(() => setScanning(false), []);

  function printSheets() {
    const body = classes.map((c, i) => `
      <div class="${i > 0 ? 'page-break' : ''}">
        <h1>${escapeHtml(c.key)}</h1>
        <div class="sub">${escapeHtml(showName)} — costume pickup · ${c.dancers.length} bags</div>
        <table>
          <tr><th style="width:4%">✓</th><th style="width:28%">Dancer</th><th style="width:12%">Size</th><th style="width:26%">Picked up by</th><th style="width:20%">Signature</th><th style="width:10%">Date</th></tr>
          ${c.dancers.map(d => {
            const b = bags.find(x => x.key === bagKey(c.key, d));
            return `<tr class="sig"><td>${b.pickup.pickedUp ? '✓' : ''}</td><td>${escapeHtml(d)}</td><td>${escapeHtml(b.sizes)}</td><td>${escapeHtml(b.pickup.by || '')}</td><td></td><td></td></tr>`;
          }).join('')}
        </table>
      </div>`).join('');
    printHtml(reportDocument('Costume pickup sheets', body));
  }

  function exportNotPicked() {
    const rows = bags.filter(b => !b.pickup.pickedUp).map(b => [b.dancer, b.className, b.sizes, b.ready ? 'Yes' : 'No']);
    downloadText('costumes_not_picked_up.csv', toCSV(['Dancer', 'Class', 'Size', 'Costume received'], rows));
  }

  return (
    <div className="card">
      <div className="card-header">
        <h2>Costume pickup</h2>
        <span className="count-pill">{pickedCount} / {bags.length} picked up</span>
        <div className="cos-header-actions">
          <button className="btn-sm cos-btn-accent" onClick={() => setScanning(true)}>📷 Scan bags</button>
          <button className="btn-sm" onClick={exportNotPicked}>Export not picked up</button>
          <button className="btn-sm" onClick={printSheets}>Print sign-off sheets</button>
        </div>
      </div>
      {linkCode && (
        <div className={`scan-link ${linkBag ? (linkBag.pickup.pickedUp ? 'already' : '') : 'unknown'}`}>
          {linkBag ? (
            <>
              <div>
                <div className="scan-link-label">Scanned bag</div>
                <strong>{linkBag.dancer}</strong> · {linkBag.className}{linkBag.contents.sizes ? ` · Size ${linkBag.contents.sizes}` : ''}
                {linkBag.contents.accessories.length > 0 && <div className="field-hint">Includes: {linkBag.contents.accessories.join(', ')}</div>}
                {!linkBag.ready && <div className="cos-warn">Not every costume in this bag is marked received</div>}
              </div>
              {linkBag.pickup.pickedUp
                ? <span className="scan-link-done">✓ Picked up {linkBag.pickup.date ? new Date(linkBag.pickup.date).toLocaleDateString() : ''}</span>
                : <button className="btn-generate" onClick={() => toggle(linkBag, true)}>Mark picked up</button>}
            </>
          ) : <div>That QR code doesn’t match a garment bag in this show.</div>}
          <button className="btn-link" onClick={() => setLinkCode(null)}>Close</button>
        </div>
      )}

      <div className="cos-progress"><div style={{ width: `${bags.length ? (pickedCount / bags.length) * 100 : 0}%` }} /></div>

      <div className="cos-filter-row">
        <input className="search-input" autoFocus placeholder="Type a dancer's name…" value={search} onChange={e => setSearch(e.target.value)} />
        <div className="btn-group">
          <button className={view === 'class' ? 'active' : ''} onClick={() => setView('class')}>By class</button>
          <button className={view === 'dancer' ? 'active' : ''} onClick={() => setView('dancer')}>By dancer</button>
        </div>
        <label className="cos-inline-check"><input type="checkbox" checked={hidePicked} onChange={e => setHidePicked(e.target.checked)} /> Hide picked up</label>
      </div>

      {groups.length === 0 && <p className="empty">No bags match.</p>}

      {groups.map(([group, items]) => (
        <div key={group} className="cos-pickup-group">
          <h3>{group} <span className="field-hint">{items.filter(b => b.pickup.pickedUp).length}/{items.length}</span></h3>
          {items.map(b => (
            <div key={b.key} className={`cos-pickup-row ${b.pickup.pickedUp ? 'done' : ''}`}>
              <input type="checkbox" className="cos-check" checked={!!b.pickup.pickedUp} onChange={e => toggle(b, e.target.checked)} />
              <span className="cos-pickup-name">
                {view === 'class' ? <a href={hrefFor('dancers', { d: b.dancer })} title="Open this dancer">{b.dancer}</a> : b.className}
              </span>
              <span className="cos-size-chip"><b>{b.sizes}</b></span>
              {!b.ready && <span className="cos-warn" title="Not every costume in this bag is marked received">not all received</span>}
              <input className="cos-by" placeholder="Picked up by…" value={b.pickup.by || ''}
                onChange={e => api.updatePickup(b.key, { by: e.target.value })} />
              <span className="cos-date">{b.pickup.pickedUp && b.pickup.date ? new Date(b.pickup.date).toLocaleDateString() : ''}</span>
            </div>
          ))}
        </div>
      ))}

      {scanning && (
        <PickupScanner findBag={findBag} total={bags.length} picked={pickedCount} onClose={closeScanner}
          onMark={b => toggle(b, true)} onUndo={b => toggle(b, false)} onBy={(b, name) => api.updatePickup(b.key, { by: name })} />
      )}
    </div>
  );
}
