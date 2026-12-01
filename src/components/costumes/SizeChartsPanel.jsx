import React, { useState } from 'react';
import { MEASUREMENT_FIELDS, FIELD_LABEL, parsePastedChart, parseRange } from '../../utils/costumes';
import { VENDOR_CHARTS } from '../../data/vendorCharts';

const newId = () => `chart-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * Size Charts — copy each vendor's sizing table in once, then assign it to costumes.
 * Each cell is a range in inches ("22-23.5") or just the upper limit ("23.5").
 */
export default function SizeChartsPanel({ data, api, routines, showToast }) {
  const [editing, setEditing] = useState(null); // chart being edited (a copy)

  function startNew() {
    setEditing({ id: newId(), name: '', vendor: '', fields: ['girth', 'chest', 'waist', 'hips'], rows: [{ size: '' }], isNew: true });
  }

  function usageCount(chartId) {
    return routines.filter(r => data.costumes[r.title]?.chartId === chartId).length;
  }

  const growth = Number(data.settings?.growthAllowance) || 0;
  const available = VENDOR_CHARTS.filter(v => !data.sizeCharts.some(c => c.libraryId === v.libraryId));
  function addFromLibrary(v) {
    api.saveChart({ ...JSON.parse(JSON.stringify(v)), id: newId() });
    showToast(`Added ${v.vendor} — ${v.name}`);
  }

  if (editing) {
    return <ChartEditor chart={editing} onCancel={() => setEditing(null)} onSave={chart => {
      const { isNew, ...clean } = chart; // eslint-disable-line no-unused-vars
      api.saveChart(clean);
      setEditing(null);
      showToast('Size chart saved');
    }} />;
  }

  return (
    <div className="cos-charts-page">
    <div className="card cos-rules">
      <h2>How sizes are recommended</h2>
      <ul className="cos-rules-list">
        <li>Each costume uses its <b>vendor's own chart</b> — sizes differ between brands.</li>
        <li><b>One-piece</b> costumes (leotards, unitards, dresses): <b>girth</b> is the key measurement, plus chest, waist and hips. <b>Tops</b> use chest; <b>bottoms</b> use waist, hips and inseam. Set the kind on each costume.</li>
        <li>For each measurement, find the smallest size that fits it. The recommendation is the <b>largest</b> of those, so <b>between sizes means sizing up</b>.</li>
        <li>Recommendations are marked <span className="fit-good cos-rec-inline">good fit</span>, <span className="fit-snug cos-rec-inline">snug</span> (within ½" of the size's limit), <span className="fit-mixed cos-rec-inline">check</span> (measurements 2+ sizes apart, often a measuring mistake) or <span className="fit-over cos-rec-inline">over chart</span>.</li>
      </ul>
      <div className="field-row cos-growth-row">
        <label>Growth room added to girth <span className="field-hint">for growing dancers when you order months before the show — Weissman suggests 1½–2"</span></label>
        <div className="btn-group">
          {[0, 0.5, 1, 1.5, 2].map(n => (
            <button key={n} className={growth === n ? 'active' : ''} onClick={() => api.updateSettings({ growthAllowance: n })}>{n === 0 ? 'None' : `${n}"`}</button>
          ))}
        </div>
        <span className="field-hint">Turn it off for adult classes with the "Growth room" box on that costume.</span>
      </div>
    </div>

    <div className="card">
      <div className="card-header">
        <h2>Vendor size charts</h2>
        <span className="count-pill">{data.sizeCharts.length}</span>
        <div className="cos-header-actions">
          <button className="btn-sm cos-btn-accent" onClick={startNew}>+ New size chart</button>
        </div>
      </div>
      {available.length > 0 && (
        <div className="cos-library">
          <span className="field-hint">Vendor library:</span>
          {available.map(v => <button key={v.libraryId} className="btn-sm" onClick={() => addFromLibrary(v)}>+ {v.vendor} — {v.name}</button>)}
        </div>
      )}
      <p className="field-hint cos-hint">Add each vendor's sizing table once (e.g. "Weissman — Child/Adult Leotards"), then pick it on each costume.
        The suggested size is the smallest size that fits <b>every</b> measurement — when a dancer is between sizes, it sizes up.</p>

      {data.sizeCharts.length === 0 ? (
        <div className="list-empty">
          <p className="empty-heading">No size charts yet</p>
          <p className="empty-sub">Tip: copy the size table from the vendor's website or catalog PDF and paste it in.</p>
        </div>
      ) : (
        <div className="cos-chart-list">
          {data.sizeCharts.map(c => (
            <div key={c.id} className="cos-chart-card">
              <div className="cos-chart-card-head">
                <div>
                  <strong>{c.name || 'Untitled chart'}</strong>
                  {c.vendor && <span className="tag tag-style">{c.vendor}</span>}
                </div>
                <div className="routine-actions">
                  <button className="btn-sm btn-edit" onClick={() => setEditing(JSON.parse(JSON.stringify(c)))}>Edit</button>
                  <button className="btn-sm btn-delete" onClick={() => {
                    const n = usageCount(c.id);
                    if (window.confirm(n ? `${n} costume(s) use this chart. Delete it anyway?` : 'Delete this size chart?')) api.deleteChart(c.id);
                  }}>Delete</button>
                </div>
              </div>
              <div className="field-hint">{c.rows.length} sizes: {c.rows.map(r => r.size).join(', ')} · uses {c.fields.map(f => FIELD_LABEL[f]).join(', ')} · on {usageCount(c.id)} costume(s)</div>
            </div>
          ))}
        </div>
      )}
    </div>
    </div>
  );
}

function ChartEditor({ chart: initial, onSave, onCancel }) {
  const [chart, setChart] = useState(initial);
  const [paste, setPaste] = useState('');
  const [pasteError, setPasteError] = useState('');

  const set = patch => setChart(c => ({ ...c, ...patch }));
  const setRow = (i, patch) => set({ rows: chart.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const toggleField = key => set({
    fields: chart.fields.includes(key)
      ? chart.fields.filter(f => f !== key)
      : MEASUREMENT_FIELDS.map(f => f.key).filter(f => f === key || chart.fields.includes(f)),
  });
  const moveRow = (i, dir) => {
    const rows = [...chart.rows];
    const j = i + dir;
    if (j < 0 || j >= rows.length) return;
    [rows[i], rows[j]] = [rows[j], rows[i]];
    set({ rows });
  };

  function applyPaste() {
    try {
      const { fields, rows } = parsePastedChart(paste);
      set({ fields, rows });
      setPaste('');
      setPasteError('');
    } catch (err) {
      setPasteError(err.message);
    }
  }

  const rowsValid = chart.rows.filter(r => r.size.trim());
  const badCells = rowsValid.some(r => chart.fields.some(f => r[f] && !parseRange(r[f])));

  return (
    <div className="card">
      <h2>{initial.isNew ? 'New size chart' : 'Edit size chart'}</h2>
      <div className="cos-form">
        <div className="field-row"><label>Chart name</label>
          <input value={chart.name} placeholder="e.g. Child & Adult Leotards" onChange={e => set({ name: e.target.value })} /></div>
        <div className="field-row"><label>Vendor</label>
          <input value={chart.vendor} placeholder="e.g. Weissman" onChange={e => set({ vendor: e.target.value })} /></div>
      </div>

      <details className="cos-paste" open={initial.isNew}>
        <summary>Paste a table from the vendor's site or a spreadsheet</summary>
        <p className="field-hint">First row must be headers: Size, then measurement names (Girth, Chest, Waist, Hips, Height, Inseam). Example:</p>
        <pre className="cos-example">Size	Girth	Chest	Waist	Hips{'\n'}CXS	40-43	20-21	19-20	21-22{'\n'}CS	43-46	22-23	20-21	23-24{'\n'}CM	46-49	24-25	21-22	25-27</pre>
        <textarea rows={6} value={paste} onChange={e => setPaste(e.target.value)} placeholder="Paste here…" />
        {pasteError && <div className="error">{pasteError}</div>}
        <button className="btn-sm cos-btn-accent" disabled={!paste.trim()} onClick={applyPaste}>Fill table from paste</button>
      </details>

      <h3 className="cos-h3">Measurements this chart uses</h3>
      <div className="cos-field-toggles">
        {MEASUREMENT_FIELDS.map(f => (
          <button key={f.key} className={`btn-lock ${chart.fields.includes(f.key) ? 'active' : ''}`} onClick={() => toggleField(f.key)}>{f.label}</button>
        ))}
      </div>

      <h3 className="cos-h3">Sizes — smallest first</h3>
      <div className="cos-table-wrap">
        <table className="cos-table">
          <thead>
            <tr><th>Size</th>{chart.fields.map(f => <th key={f}>{FIELD_LABEL[f]} (in)</th>)}<th /></tr>
          </thead>
          <tbody>
            {chart.rows.map((r, i) => (
              <tr key={i}>
                <td><input className="cos-size-input" value={r.size} placeholder="e.g. CS" onChange={e => setRow(i, { size: e.target.value })} /></td>
                {chart.fields.map(f => (
                  <td key={f}><input className={`cos-num-input ${r[f] && !parseRange(r[f]) ? 'bad' : ''}`} value={r[f] || ''} placeholder="22-23.5"
                    onChange={e => setRow(i, { [f]: e.target.value })} /></td>
                ))}
                <td className="cos-row-actions">
                  <button className="btn-sm" onClick={() => moveRow(i, -1)} title="Move up">↑</button>
                  <button className="btn-sm" onClick={() => moveRow(i, 1)} title="Move down">↓</button>
                  <button className="btn-sm btn-delete" onClick={() => set({ rows: chart.rows.filter((_, j) => j !== i) })}>✕</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn-sm" onClick={() => set({ rows: [...chart.rows, { size: '' }] })}>+ Add size</button>
      {badCells && <p className="cos-warn">Some cells aren't readable as inches (highlighted red).</p>}

      <div className="modal-actions">
        <button className="btn-primary cos-auto" disabled={!chart.name.trim() || rowsValid.length === 0 || chart.fields.length === 0}
          onClick={() => onSave({ ...chart, rows: rowsValid })}>Save chart</button>
        <button className="btn-secondary" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
