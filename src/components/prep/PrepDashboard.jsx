import React, { useMemo, useState } from 'react';
import { computePrep } from '../../utils/prep';
import { money, downloadText, toCSV } from '../../utils/costumes';
import './prep.css';

/**
 * Costume Overview — one place to see what still needs doing before the show:
 * progress at every stage, flags with the names that need attention, tights and accessory
 * totals for ordering, teacher progress, and (owner view only) costs.
 */
export default function PrepDashboard({ routines, data, users, staffMode, onGoto }) {
  const prep = useMemo(() => computePrep({ routines, data, users }), [routines, data, users]);
  const [open, setOpen] = useState(() => new Set());
  const toggle = id => setOpen(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  if (routines.length === 0) {
    return <div className="card list-empty"><p className="empty-heading">Nothing to track yet</p><p className="empty-sub">Import your classes from Dance Studio Pro first.</p></div>;
  }

  const exportFlag = f => downloadText(`${f.id}.csv`, toCSV(f.columns.filter(Boolean), f.rows.map(r => r.slice(0, f.columns.filter(Boolean).length))));
  const exportAll = () => {
    const rows = prep.flags.flatMap(f => f.rows.map(r => [f.title, ...r]));
    downloadText('show_prep_flags.csv', toCSV(['Issue', 'Name / Routine', 'Detail', 'Detail', 'Detail'], rows));
  };

  return (
    <div className="prep">
      {/* ── Progress ── */}
      <div className="card">
        <div className="card-header">
          <h2>Costume progress</h2>
          {prep.rosterLog?.syncedAt && <span className="field-hint">Roster last synced from Dance Studio Pro {new Date(prep.rosterLog.syncedAt).toLocaleDateString()}</span>}
        </div>
        <div className="prep-progress">
          {prep.progress.map(p => {
            const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
            return (
              <div key={p.key} className="prep-stage">
                <div className="prep-stage-top"><span>{p.label}</span><b>{pct}%</b></div>
                <div className="prep-bar"><div style={{ width: `${pct}%` }} className={pct === 100 ? 'done' : ''} /></div>
                <span className="field-hint">{p.done} of {p.total}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Flags ── */}
      <div className="card">
        <div className="card-header">
          <h2>Needs attention</h2>
          <span className="count-pill">{prep.flags.reduce((s, f) => s + f.rows.length, 0)}</span>
          {prep.flags.length > 0 && <div className="cos-header-actions"><button className="btn-sm" onClick={exportAll}>Export all</button></div>}
        </div>
        {prep.flags.length === 0 && <p className="success">Nothing flagged — everything is on track.</p>}
        <div className="prep-flags">
          {prep.flags.map(f => (
            <div key={f.id} className={`prep-flag sev-${f.severity}`}>
              <button className="prep-flag-head" onClick={() => toggle(f.id)}>
                <span className="prep-count">{f.rows.length}</span>
                <span className="prep-flag-title">{f.title}{f.hint && <span className="field-hint"> — {f.hint}</span>}</span>
                <span className="prep-caret">{open.has(f.id) ? '▾' : '▸'}</span>
              </button>
              {open.has(f.id) && (
                <div className="prep-flag-body">
                  <div className="cos-table-wrap">
                    <table className="cos-table">
                      <thead><tr>{f.columns.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
                      <tbody>{f.rows.map((r, i) => <tr key={i}>{f.columns.map((_, j) => <td key={j}>{r[j]}</td>)}</tr>)}</tbody>
                    </table>
                  </div>
                  <div className="prep-flag-actions">
                    <button className="btn-sm cos-btn-accent" onClick={() => onGoto(...f.goto)}>Go fix →</button>
                    <button className="btn-sm" onClick={() => exportFlag(f)}>Export list</button>
                    <button className="btn-sm" onClick={() => navigator.clipboard?.writeText(f.rows.map(r => r[0]).join('\n'))}>Copy names</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ── Your sizes vs recommended ── */}
      <div className="card">
        <div className="card-header">
          <h2>Your sizes vs recommended</h2>
          {prep.sizing.rows.length > 0 && <div className="cos-header-actions">
            <button className="btn-sm" onClick={() => downloadText('size_choices_vs_recommended.csv', toCSV(
              ['Dancer', 'Routine', 'Recommended', 'Your size', 'Difference', 'Why', 'Note'],
              prep.sizing.rows.map(r => [r.dancer, r.routine, r.rec, r.chosen, r.label, r.locked ? 'Locked earlier; recommendation changed' : 'Chosen by you', r.note]),
            ))}>Export</button>
          </div>}
        </div>
        {prep.sizing.withRec === 0 ? <p className="empty">No recommendations yet — add size charts and measurements.</p> : (
          <>
            <div className="prep-size-stats">
              <div><span className="cos-stat-value">{prep.sizing.following}</span><span className="cos-stat-label">Same as recommended</span></div>
              <div><span className="cos-stat-value up">▲ {prep.sizing.up}</span><span className="cos-stat-label">Sized up</span></div>
              <div><span className="cos-stat-value down">▼ {prep.sizing.down}</span><span className="cos-stat-label">Sized down</span></div>
              <div><span className="cos-stat-value">{prep.sizing.withRec ? Math.round((prep.sizing.following / prep.sizing.withRec) * 100) : 0}%</span><span className="cos-stat-label">Agree with recommended</span></div>
            </div>
            {prep.sizing.rows.length > 0 && (
              <div className="cos-table-wrap prep-size-table">
                <table className="cos-table">
                  <thead><tr><th>Dancer</th><th>Routine</th><th>Recommended</th><th>Your size</th><th>Difference</th><th>Note</th></tr></thead>
                  <tbody>
                    {prep.sizing.rows.map(r => (
                      <tr key={`${r.routine}|${r.dancer}`}>
                        <td>{r.dancer}</td><td>{r.routine}</td><td><b>{r.rec}</b></td><td><b>{r.chosen}</b></td>
                        <td><span className={`cos-diff ${r.diff > 0 ? 'up' : 'down'}`}>{r.diff > 0 ? '▲' : '▼'} {r.label}</span>{r.locked && <span className="field-hint"> (rec. changed after locking)</span>}</td>
                        <td className="field-hint">{r.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      <div className="prep-two">
        {/* ── Tights ── */}
        <div className="card">
          <h2>Tights to order</h2>
          {prep.tights.length === 0 ? <p className="empty">No costumes need tights yet.</p> : (
            <table className="cos-table">
              <thead><tr><th>Tights</th><th className="num">Pairs</th><th className="num">Dancers</th></tr></thead>
              <tbody>
                {prep.tights.map(t => (
                  <tr key={`${t.color}${t.style}`} title={t.routines.join(', ')}>
                    <td><b>{t.color}</b> {t.style}</td><td className="num">{t.pairs}</td><td className="num">{t.dancers.size}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="field-hint prep-note"><b>Pairs</b> = one per dancer per costume. <b>Dancers</b> = one pair each, if dancers reuse the same tights across numbers.</p>
        </div>

        {/* ── Accessories ── */}
        <div className="card">
          <h2>Accessories</h2>
          {prep.accessories.length === 0 ? <p className="empty">No accessories added yet.</p> : (
            <table className="cos-table">
              <thead><tr><th>Accessory</th><th className="num">Qty</th><th>Routines</th></tr></thead>
              <tbody>
                {prep.accessories.map(a => (
                  <tr key={a.name}><td>{a.name}</td><td className="num">{a.qty}</td><td className="field-hint">{a.routines.join(', ')}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="prep-two">
        {/* ── Teachers ── */}
        <div className="card">
          <h2>Teacher progress</h2>
          {!users ? <p className="empty">Loading…</p> : prep.teachers.length === 0 ? <p className="empty">No staff yet — add them under Studio → Staff Logins.</p> : (
            <table className="cos-table">
              <thead><tr><th>Teacher</th><th className="num">Classes</th><th>Costumes added</th><th className="num">Photos</th></tr></thead>
              <tbody>
                {prep.teachers.map(t => (
                  <tr key={t.name}>
                    <td>{t.name}</td><td className="num">{t.classes}</td>
                    <td><MiniBar done={t.uploaded} total={t.routines} /></td>
                    <td className="num">{t.photos}/{t.routines}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* ── Costs ── */}
        <div className="card">
          <h2>Costs</h2>
          {staffMode ? <p className="empty">Hidden in Staff view.</p> : prep.costs.total === 0 ? <p className="empty">No costs entered yet (Costumes &amp; Sizes).</p> : (
            <>
              <div className="prep-cost-top">
                <div><span className="cos-stat-value">{money(prep.costs.total)}</span><span className="cos-stat-label">Total</span></div>
                <div><span className="cos-stat-value">{money(prep.costs.avgPerDancer)}</span><span className="cos-stat-label">Avg per dancer</span></div>
              </div>
              <h3 className="cos-h3">By vendor</h3>
              {prep.costs.byVendor.map(([v, c]) => <CostRow key={v} label={v} value={c} max={prep.costs.byVendor[0][1]} />)}
              <h3 className="cos-h3">By class</h3>
              {prep.costs.byClass.map(x => <CostRow key={x.key} label={x.key} value={x.cost} max={prep.costs.byClass[0].cost} />)}
              <details className="prep-details">
                <summary>Per dancer ({prep.costs.perDancer.length})</summary>
                <table className="cos-table">
                  <tbody>{prep.costs.perDancer.map(([d, c]) => <tr key={d}><td>{d}</td><td className="num">{money(c)}</td></tr>)}</tbody>
                </table>
                <button className="btn-sm" onClick={() => downloadText('costume_cost_per_dancer.csv', toCSV(['Dancer', 'Costume cost'], prep.costs.perDancer.map(([d, c]) => [d, c.toFixed(2)])))}>Export</button>
              </details>
            </>
          )}
        </div>
      </div>

      {/* ── Per class ── */}
      <div className="card">
        <h2>By class</h2>
        <div className="cos-table-wrap">
          <table className="cos-table prep-class-table">
            <thead><tr><th>Class</th><th>Measured</th><th>Costume added</th><th>Sized</th><th>Ordered</th><th>Received</th><th>Picked up</th></tr></thead>
            <tbody>
              {prep.perClass.map(c => (
                <tr key={c.key}>
                  <td className="cos-dancer">{c.key}</td>
                  <td><MiniBar done={c.measured} total={c.dancers} /></td>
                  <td><MiniBar done={c.uploaded} total={c.routines} /></td>
                  <td><MiniBar done={c.sized} total={c.pairs} /></td>
                  <td><MiniBar done={c.ordered} total={c.routines} /></td>
                  <td><MiniBar done={c.received} total={c.pairs} /></td>
                  <td><MiniBar done={c.pickedUp} total={c.bags} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function MiniBar({ done, total }) {
  const pct = total ? (done / total) * 100 : 0;
  return (
    <div className="mini-bar" title={`${done} of ${total}`}>
      <div className="mini-bar-track"><div style={{ width: `${pct}%` }} className={pct === 100 ? 'done' : ''} /></div>
      <span>{done}/{total}</span>
    </div>
  );
}

function CostRow({ label, value, max }) {
  return (
    <div className="cost-row">
      <span className="cost-label">{label}</span>
      <div className="mini-bar-track"><div style={{ width: `${(value / max) * 100}%` }} /></div>
      <span className="cost-val">{money(value)}</span>
    </div>
  );
}
