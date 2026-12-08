import React, { useMemo, useRef, useState } from 'react';
import {
  MEASUREMENT_FIELDS, allDancers, matchDancer, parseMeasurementCSV,
  measurementTemplateCSV, downloadText, parseInches, toCSV,
} from '../../utils/costumes';

/**
 * Measurements — one row per dancer, in inches, as submitted by parents.
 * Enter them by hand or import a CSV (e.g. exported from a Google Form).
 */
export default function MeasurementsPanel({ routines, data, api, showToast }) {
  const roster = useMemo(() => allDancers(routines), [routines]);
  const [search, setSearch] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [pending, setPending] = useState(null); // import review: { matched: [], unmatched: [] }
  const [error, setError] = useState('');
  const fileRef = useRef();

  const hasAny = d => MEASUREMENT_FIELDS.some(f => String(data.measurements[d]?.[f.key] || '').trim());
  const shown = roster.filter(d =>
    d.toLowerCase().includes(search.toLowerCase()) && (!onlyMissing || !hasAny(d))
  );
  const withData = roster.filter(hasAny).length;

  async function handleFile(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const rows = await parseMeasurementCSV(file);
      const matched = [], unmatched = [];
      rows.forEach(r => {
        const dancer = matchDancer(r.name, roster);
        (dancer ? matched : unmatched).push({ ...r, dancer: dancer || '' });
      });
      setPending({ matched, unmatched });
    } catch (err) {
      setError(err.message);
    }
  }

  function applyImport() {
    const byDancer = {};
    const genders = {};
    [...pending.matched, ...pending.unmatched].forEach(r => {
      if (!r.dancer) return;
      byDancer[r.dancer] = { ...r.values, ...(r.notes ? { notes: r.notes } : {}) };
      if (r.gender) genders[r.dancer] = r.gender;
    });
    api.mergeMeasurements(byDancer);
    if (Object.keys(genders).length) api.mergeGenders(genders);
    showToast(`Measurements saved for ${Object.keys(byDancer).length} dancer(s)`);
    setPending(null);
  }

  function exportMeasurements() {
    const headers = ['Dancer Name', 'Gender', ...MEASUREMENT_FIELDS.map(f => f.label), 'Notes'];
    const rows = roster.map(d => {
      const m = data.measurements[d] || {};
      const g = data.dancerInfo?.[d]?.gender;
      return [d, g === 'F' ? 'Girl' : g === 'M' ? 'Boy' : '', ...MEASUREMENT_FIELDS.map(f => m[f.key] || ''), m.notes || ''];
    });
    downloadText('dancer_measurements.csv', toCSV(headers, rows));
  }

  if (pending) {
    return (
      <div className="card">
        <h2>Review import</h2>
        <p className="hint">{pending.matched.length} row(s) matched a dancer automatically.
          {pending.unmatched.length > 0 && ` ${pending.unmatched.length} name(s) didn't match — pick the right dancer or leave blank to skip.`}</p>
        {pending.unmatched.length > 0 && (
          <table className="cos-table cos-review">
            <thead><tr><th>Name in file</th><th>Match to dancer</th></tr></thead>
            <tbody>
              {pending.unmatched.map((r, i) => (
                <tr key={i}>
                  <td>{r.name}</td>
                  <td>
                    <select value={r.dancer} onChange={e => {
                      const unmatched = pending.unmatched.map((x, j) => (j === i ? { ...x, dancer: e.target.value } : x));
                      setPending({ ...pending, unmatched });
                    }}>
                      <option value="">— skip —</option>
                      {roster.map(d => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="field-hint">Values in the file replace what's already saved for those dancers. Blank cells in the file are left alone.</p>
        <div className="modal-actions">
          <button className="btn-primary cos-auto" onClick={applyImport}>Save measurements</button>
          <button className="btn-secondary" onClick={() => setPending(null)}>Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-header">
        <h2>Dancer measurements</h2>
        <span className="count-pill">{withData} / {roster.length} entered</span>
        <div className="cos-header-actions">
          <button className="btn-sm" onClick={() => fileRef.current.click()}>Import CSV</button>
          <button className="btn-sm" onClick={() => downloadText('measurement_form_template.csv', measurementTemplateCSV())}>Download template</button>
          <button className="btn-sm" onClick={exportMeasurements}>Export</button>
          <input ref={fileRef} type="file" accept=".csv" hidden onChange={handleFile} />
        </div>
      </div>
      <p className="field-hint cos-hint">All measurements in inches. Height can be typed as 50 or 4'2". Fractions like 23 1/2 work too.
        The import reads a "Dancer Name" column (or First/Last Name) plus any Girth, Chest/Bust, Waist, Hips, Height, Inseam columns.</p>
      {error && <div className="error">{error}</div>}

      <div className="cos-filter-row">
        <input className="search-input" placeholder="Search dancer…" value={search} onChange={e => setSearch(e.target.value)} />
        <label className="cos-inline-check">
          <input type="checkbox" checked={onlyMissing} onChange={e => setOnlyMissing(e.target.checked)} /> Only show dancers with no measurements
        </label>
      </div>

      <div className="cos-table-wrap">
        <table className="cos-table cos-measure">
          <thead>
            <tr>
              <th>Dancer</th>
              <th title="Used to pick girls' or boys' costumes when a number has both">Gender</th>
              {MEASUREMENT_FIELDS.map(f => <th key={f.key}>{f.label}</th>)}
              <th>Notes</th>
              <th>Measured</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(d => {
              const m = data.measurements[d] || {};
              return (
                <tr key={d}>
                  <td className="cos-dancer">{d}</td>
                  <td>
                    <select className="cos-gender-select" value={data.dancerInfo?.[d]?.gender || ''} onChange={e => api.setGender(d, e.target.value)}>
                      <option value="">—</option>
                      <option value="F">Girl</option>
                      <option value="M">Boy</option>
                    </select>
                  </td>
                  {MEASUREMENT_FIELDS.map(f => {
                    const raw = m[f.key] || '';
                    const bad = raw && parseInches(raw) === null;
                    return (
                      <td key={f.key}>
                        <input className={`cos-num-input ${bad ? 'bad' : ''}`} value={raw} title={bad ? 'Not a number of inches' : ''}
                          onChange={e => api.setMeasurements(d, { [f.key]: e.target.value })} />
                      </td>
                    );
                  })}
                  <td><input value={m.notes || ''} onChange={e => api.setMeasurements(d, { notes: e.target.value })} /></td>
                  <td className="cos-missing">{m.measuredAt ? new Date(m.measuredAt).toLocaleDateString() : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
