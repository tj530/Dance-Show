import React, { useState } from 'react';
import {
  costumeStatus, costumeCost, effectiveSize, money, FIELD_LABEL, slotMap,
  FIT_TYPES, defaultFitType, diffLabel, formatInches,
} from '../../utils/costumes';
import CostumeEditor from '../shared/CostumeEditor';
import { CostumeCard } from '../staff/StaffApp';
import CostumePhoto from '../shared/CostumePhoto';
import { tightsText } from '../../utils/costumeText';

/**
 * Costumes & Sizes — pick a class on the left, then for each of its routines enter the
 * costume details and confirm every dancer's size. Sizes are suggested from the dancer's
 * measurements and the costume's vendor size chart; any size can be overridden by hand.
 */
export default function CostumeSetup({ classes, lineup, data, api, staff, sharedByTitle, profile }) {
  const [selected, setSelected] = useState(classes[0]?.key);
  const [search, setSearch] = useState('');
  const cls = classes.find(c => c.key === selected) || classes[0];
  const slots = slotMap(lineup);

  const filtered = classes.filter(c =>
    c.key.toLowerCase().includes(search.toLowerCase()) ||
    c.dancers.some(d => d.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="cos-two-col cos-setup">
      <div className="cos-side">
      <div className="card cos-class-list">
        <div className="card-header"><h2>Classes</h2><span className="count-pill">{classes.length}</span></div>
        <input className="search-input" placeholder="Search class or dancer…" value={search} onChange={e => setSearch(e.target.value)} />
        <ul>
          {filtered.map(c => (
            <li key={c.key}>
              <button className={`cos-class-btn ${cls?.key === c.key ? 'active' : ''}`} onClick={() => setSelected(c.key)}>
                <CostumePhoto costume={sharedByTitle[c.routines[0]?.title]} className="cos-class-thumb" emptyText="" plain />
                <span className="cos-class-text">
                <span className="cos-class-name">{c.key}</span>
                <span className="cos-class-meta">
                  {c.dancers.length} dancers
                  {c.routines.map(r => {
                    const st = costumeStatus(data, r);
                    return <span key={r.id} className={`cos-dot st-${st.key}`} title={`${r.title}: ${st.label}`} />;
                  })}
                </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="cos-legend">
          <span><i className="cos-dot st-none" />Not set up</span>
          <span><i className="cos-dot st-not-ordered" />Not ordered</span>
          <span><i className="cos-dot st-ordered" />Ordered</span>
          <span><i className="cos-dot st-partial" />Partly in</span>
          <span><i className="cos-dot st-received" />Received</span>
        </div>
      </div>

      {/* Stays on screen while you scroll through the dancers, so you can see what you're sizing */}
      {cls && (
        <div className="card cos-now">
          <h3>Now working on</h3>
          {cls.routines.map(r => {
            const sh = sharedByTitle[r.title];
            return (
              <div key={r.id} className="cos-now-item">
                <CostumePhoto costume={sh} className="cos-now-photo" emptyText={sh ? 'No photo yet' : 'No costume added yet'} />
                <div className="cos-now-text">
                  {cls.routines.length > 1 && <span className="tag tag-style">{r.title}</span>}
                  <strong>{sh?.name || cls.key}</strong>
                  {sh && <span className="field-hint">{[sh.vendor, tightsText(sh)].filter(Boolean).join(' · ')}</span>}
                  {sh?.accessories?.length > 0 && <span className="field-hint">+ {sh.accessories.map(a => a.name).join(', ')}</span>}
                </div>
              </div>
            );
          })}
          <p className="field-hint">Click the photo to see it full size.</p>
        </div>
      )}
      </div>

      <div className="cos-detail">
        {cls && cls.routines.map(r => (
          <RoutineCostume key={r.id} routine={r} classKey={cls.key} slot={slots[r.id]} data={data} api={api} staff={staff}
            multiple={cls.routines.length > 1} shared={sharedByTitle[r.title]} profile={profile} />
        ))}
      </div>
    </div>
  );
}

function RoutineCostume({ routine, classKey, slot, data, api, staff, multiple, shared, profile }) {
  const [editingShared, setEditingShared] = useState(false);
  const c = data.costumes[routine.title] || {};
  const chart = c.chartId ? data.sizeCharts.find(x => x.id === c.chartId) : null;
  const st = costumeStatus(data, routine);
  const set = (k, v) => api.updateCostume(routine.title, { [k]: v });
  const sizes = chart ? chart.rows.map(r => r.size) : [];

  const growth = Number(data.settings?.growthAllowance) || 0;
  const effs = Object.fromEntries(routine.students.map(d => [d, effectiveSize(data, routine.title, d)]));
  const missingSizes = routine.students.filter(d => !effs[d].size).length;
  const changed = routine.students.filter(d => effs[d].source !== 'chart' && effs[d].diff).length;
  const [why, setWhy] = useState(null); // dancer whose sizing explanation is open

  function lockAll() {
    api.lockSizes(routine, Object.fromEntries(routine.students.map(d => [d, effs[d].rec.size])));
  }

  return (
    <div className="card cos-routine">
      <div className="cos-routine-head">
        {/* With several numbers in a class, show each one's photo by its title (the side panel shows them all) */}
        {multiple && shared?.hasPhoto && <CostumePhoto costume={shared} className="cos-head-photo" />}
        <div className="cos-head-text">
          <h2>{routine.title}{slot ? <span className="cos-slot">#{slot} in show</span> : null}</h2>
          {shared?.name && <p className="cos-head-costume">{shared.name}{shared.vendor ? <span className="field-hint"> · {shared.vendor}</span> : null}</p>}
          {multiple && <p className="field-hint">This class performs more than once — all its costumes go in the same garment bag.</p>}
        </div>
        <span className={`cos-status st-${st.key}`}>{st.label}</span>
      </div>

      <div className="cos-shared">
        <div className="cos-shared-head">
          <h3>Costume <span className="field-hint">— shared with staff</span></h3>
          {shared && !editingShared && <button className="btn-sm btn-edit" onClick={() => setEditingShared(true)}>Edit</button>}
        </div>
        {editingShared ? (
          <CostumeEditor compact classes={[{ name: classKey, routines: [routine.title] }]}
            fixed={{ classKey, routineTitle: routine.title }} costume={shared || null}
            prefill={shared ? null : { name: c.name, vendor: c.vendor }}
            user={{ uid: profile?.uid, name: profile?.name || 'Owner' }}
            onDone={() => setEditingShared(false)} />
        ) : shared ? (
          <div className="cos-shared-card">
            <CostumeCard costume={shared} />
            <p className="field-hint">Added by {shared.createdByName || 'unknown'}{shared.updatedByName && shared.updatedByName !== shared.createdByName ? ` · last changed by ${shared.updatedByName}` : ''}</p>
          </div>
        ) : (
          <div className="cos-shared-empty">
            <span>{c.name ? <>“{c.name}” — not shared with staff yet.</> : 'No costume added yet — staff assigned to this class can add it, or add it yourself.'}</span>
            <button className="btn-sm cos-btn-accent" onClick={() => setEditingShared(true)}>{c.name ? 'Add photo & details' : 'Add costume'}</button>
          </div>
        )}
      </div>

      <h3 className="cos-h3">Ordering details <span className="field-hint">— only you see these</span></h3>
      <div className="cos-form">
        <Field label="Size chart">
          <select value={c.chartId || ''} onChange={e => set('chartId', e.target.value)}>
            <option value="">— none —</option>
            {data.sizeCharts.map(ch => <option key={ch.id} value={ch.id}>{ch.vendor ? `${ch.vendor} — ` : ''}{ch.name}</option>)}
          </select>
        </Field>
        <Field label="Style / item #">
          <input value={c.styleNumber || ''} onChange={e => set('styleNumber', e.target.value)} />
        </Field>
        <Field label="Color">
          <input value={c.color || ''} onChange={e => set('color', e.target.value)} />
        </Field>
        <Field label="Other items for the label" wide>
          <input value={c.accessories || ''} placeholder="anything not listed as an accessory above (shown on the label)" onChange={e => set('accessories', e.target.value)} />
        </Field>
        {chart && (
          <Field label="Kind of costume">
            <select value={c.fitType || defaultFitType(chart)} onChange={e => set('fitType', e.target.value)} title="Decides which measurements pick the size">
              {Object.entries(FIT_TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
            </select>
          </Field>
        )}
        {chart && chart.fields.includes('girth') && (
          <Field label="Growth room">
            <label className="cos-inline-check cos-growth">
              <input type="checkbox" checked={!c.noGrowth} onChange={e => set('noGrowth', !e.target.checked)} />
              {growth ? `Add ${formatInches(growth)}" to girth` : 'None set (Size Charts tab)'}
            </label>
          </Field>
        )}
        <Field label="Order status">
          <select value={c.status || 'not-ordered'} onChange={e => {
            // Ordering freezes every size, so a later measurement update can't silently change an order
            if (e.target.value === 'ordered') lockAll();
            set('status', e.target.value);
          }}>
            <option value="not-ordered">Not ordered</option>
            <option value="ordered">Ordered</option>
          </select>
        </Field>
        <Field label="Order #">
          <input value={c.orderNumber || ''} onChange={e => set('orderNumber', e.target.value)} />
        </Field>
        <Field label="Order date">
          <input type="date" value={c.orderDate || ''} onChange={e => set('orderDate', e.target.value)} />
        </Field>
        {!staff && <>
          <Field label="My cost per costume">
            <input type="number" min="0" step="0.01" value={c.unitCost ?? ''} placeholder="0.00" onChange={e => set('unitCost', e.target.value)} />
          </Field>
          <Field label="Shipping / other fees">
            <input type="number" min="0" step="0.01" value={c.extraCost ?? ''} placeholder="0.00" onChange={e => set('extraCost', e.target.value)} />
          </Field>
          <Field label="Total cost">
            <div className="cos-total">{money(costumeCost(c, routine.students.length))}<span className="field-hint"> for {routine.students.length}</span></div>
          </Field>
        </>}
        <Field label="Notes" wide>
          <input value={c.notes || ''} onChange={e => set('notes', e.target.value)} />
        </Field>
      </div>

      <div className="cos-dancer-head">
        <h3>Dancers &amp; sizes</h3>
        <div className="cos-dancer-head-actions">
          {missingSizes > 0 && <span className="cos-warn">{missingSizes} without a size</span>}
          {changed > 0 && <span className="cos-diff-count" title="Your size differs from the recommended size">{changed} differ from recommended</span>}
          {chart && <button className="btn-sm" onClick={lockAll} title="Freeze the recommended sizes so later measurement changes don't change them (happens automatically when marked Ordered)">Lock in sizes</button>}
          {chart && <button className="btn-sm" onClick={() => { if (window.confirm('Clear every chosen and locked size for this costume and go back to the recommendations?')) api.resetSizes(routine); }}>Reset to recommended</button>}
          <button className="btn-sm" onClick={() => api.setAllReceived(routine, true)}>Mark all received</button>
          <button className="btn-sm" onClick={() => api.setAllReceived(routine, false)}>Clear received</button>
        </div>
      </div>
      {!chart && <p className="field-hint cos-hint">Choose a size chart above to get size recommendations from each dancer's measurements. You can still type sizes by hand.</p>}

      <div className="cos-table-wrap">
        <table className="cos-table">
          <thead>
            <tr>
              <th>Dancer</th>
              {chart && chart.fields.map(f => <th key={f} className="num">{FIELD_LABEL[f]}</th>)}
              <th>Recommended</th>
              <th>Your size</th>
              <th>vs recommended</th>
              <th className="center">Received</th>
            </tr>
          </thead>
          <tbody>
            {routine.students.map(d => {
              const a = data.assignments[routine.title]?.[d] || {};
              const eff = effs[d];
              const rec = eff.rec;
              const m = data.measurements[d] || {};
              const cols = (chart ? chart.fields.length : 0) + 5;
              return (
                <React.Fragment key={d}>
                  <tr className={a.received ? 'row-done' : ''}>
                    <td className="cos-dancer">{d}</td>
                    {chart && chart.fields.map(f => {
                      const used = rec.perField?.some(p => p.field === f);
                      return (
                        <td key={f} className={`num ${rec.drivenBy === f ? 'cos-driver' : ''} ${chart && !used ? 'cos-unused' : ''}`}
                          title={!used ? "Not used for this kind of costume" : ''}>{m[f] || <span className="cos-missing">—</span>}</td>
                      );
                    })}
                    <td>
                      {rec.size ? (
                        <button className={`cos-rec-btn fit-${fitClass(rec)}`} onClick={() => setWhy(why === d ? null : d)} title="Why this size?">
                          {rec.size}<span className="cos-fit">{fitWord(rec)}</span>
                        </button>
                      ) : <span className="cos-missing">{chart ? 'No measurements' : '—'}</span>}
                    </td>
                    <td>
                      <SizePicker sizes={sizes} value={a.size || ''} locked={Boolean(a.accepted)} suggested={rec.size}
                        onChange={v => api.updateAssignment(routine.title, d, { size: v, accepted: false })} />
                    </td>
                    <td>
                      {eff.source === 'chart' && <span className="cos-missing">Using recommended</span>}
                      {eff.source && eff.source !== 'chart' && eff.diff !== null && (
                        <span className={`cos-diff ${eff.diff > 0 ? 'up' : eff.diff < 0 ? 'down' : 'same'}`}
                          title={eff.source === 'locked' && eff.diff ? 'Locked earlier — the recommendation has changed since (new measurements?)' : ''}>
                          {eff.diff > 0 ? '▲ ' : eff.diff < 0 ? '▼ ' : '✓ '}{diffLabel(eff.diff)}
                          {eff.source === 'locked' && eff.diff !== 0 && ' · rec. changed'}
                        </span>
                      )}
                      {eff.source === 'manual' && eff.diff !== 0 && eff.diff !== null && (
                        <input className="cos-note-input" placeholder="Why? (optional)" value={a.sizeNote || ''}
                          onChange={e => api.updateAssignment(routine.title, d, { sizeNote: e.target.value })} />
                      )}
                    </td>
                    <td className="center">
                      <input type="checkbox" className="cos-check" checked={!!a.received}
                        onChange={e => api.updateAssignment(routine.title, d, { received: e.target.checked })} />
                    </td>
                  </tr>
                  {why === d && rec.size && (
                    <tr className="cos-why-row">
                      <td colSpan={cols}>
                        <div className="cos-why">
                          <div className="cos-why-fields">
                            {rec.perField.map(p => (
                              <span key={p.field} className={`cos-why-chip ${p.field === rec.drivenBy ? 'driver' : ''}`}>
                                {FIELD_LABEL[p.field]} {formatInches(p.value)}"{p.used !== p.value ? ` (+growth = ${formatInches(p.used)}")` : ''} → <b>{p.size}{p.over ? '+' : ''}</b>
                              </span>
                            ))}
                          </div>
                          <p>Recommended <b>{rec.size}</b> because {FIELD_LABEL[rec.drivenBy].toLowerCase()} needs it — the largest size any measurement calls for ({FIT_TYPES[rec.fitType].label.toLowerCase()}; between sizes → size up).</p>
                          {rec.notes.map((n, i) => <p key={i} className="cos-warn">{n}</p>)}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function fitClass(rec) {
  if (rec.over) return 'over';
  if (rec.mixed) return 'mixed';
  if (rec.snug) return 'snug';
  if (rec.missing?.length) return 'partial';
  return 'good';
}
function fitWord(rec) {
  return { over: 'over chart', mixed: 'check', snug: 'snug', partial: 'partial', good: 'good fit' }[fitClass(rec)];
}

/** Dropdown of chart sizes ("Use suggested" by default) or a free-text box when there is no chart. */
function SizePicker({ sizes, value, suggested, locked, onChange }) {
  if (sizes.length === 0) {
    return <input className="cos-size-input" value={value} placeholder="Size" onChange={e => onChange(e.target.value)} />;
  }
  const options = value && !sizes.includes(value) ? [...sizes, value] : sizes;
  return (
    <select className={`cos-size-select ${value ? (locked ? 'locked' : 'manual') : ''}`} value={value} onChange={e => onChange(e.target.value)}
      title={locked ? 'Locked in (recommended size when ordered). Pick another size to change it.' : ''}>
      <option value="">{suggested ? `Use recommended (${suggested})` : '— choose —'}</option>
      {options.map(s => <option key={s} value={s}>{s}</option>)}
    </select>
  );
}

function Field({ label, wide, children }) {
  return (
    <div className={`field-row ${wide ? 'cos-wide' : ''}`}>
      <label>{label}</label>
      {children}
    </div>
  );
}
