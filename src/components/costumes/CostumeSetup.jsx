import React, { useState } from 'react';
import {
  costumeStatus, costumeCost, effectiveSize, money, FIELD_LABEL, slotMap,
} from '../../utils/costumes';
import CostumeEditor from '../shared/CostumeEditor';
import { CostumeCard } from '../staff/StaffApp';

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
    <div className="cos-two-col">
      <div className="card cos-class-list">
        <div className="card-header"><h2>Classes</h2><span className="count-pill">{classes.length}</span></div>
        <input className="search-input" placeholder="Search class or dancer…" value={search} onChange={e => setSearch(e.target.value)} />
        <ul>
          {filtered.map(c => (
            <li key={c.key}>
              <button className={`cos-class-btn ${cls?.key === c.key ? 'active' : ''}`} onClick={() => setSelected(c.key)}>
                <span className="cos-class-name">{c.key}</span>
                <span className="cos-class-meta">
                  {c.dancers.length} dancers
                  {c.routines.map(r => {
                    const st = costumeStatus(data, r);
                    return <span key={r.id} className={`cos-dot st-${st.key}`} title={`${r.title}: ${st.label}`} />;
                  })}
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

  // Every size the chart offers, plus any manual size already typed for a dancer
  const missingSizes = routine.students.filter(d => !effectiveSize(data, routine.title, d).size).length;

  return (
    <div className="card cos-routine">
      <div className="cos-routine-head">
        <div>
          <h2>{routine.title}{slot ? <span className="cos-slot">#{slot} in show</span> : null}</h2>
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
        <Field label="Order status">
          <select value={c.status || 'not-ordered'} onChange={e => set('status', e.target.value)}>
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
          <button className="btn-sm" onClick={() => api.setAllReceived(routine, true)}>Mark all received</button>
          <button className="btn-sm" onClick={() => api.setAllReceived(routine, false)}>Clear received</button>
        </div>
      </div>
      {!chart && <p className="field-hint cos-hint">Choose a size chart above to get size suggestions from each dancer's measurements. You can still type sizes by hand.</p>}

      <div className="cos-table-wrap">
        <table className="cos-table">
          <thead>
            <tr>
              <th>Dancer</th>
              {chart && chart.fields.map(f => <th key={f} className="num">{FIELD_LABEL[f]}</th>)}
              <th>Suggested</th>
              <th>Size to order</th>
              <th className="center">Received</th>
            </tr>
          </thead>
          <tbody>
            {routine.students.map(d => {
              const a = data.assignments[routine.title]?.[d] || {};
              const eff = effectiveSize(data, routine.title, d);
              const m = data.measurements[d] || {};
              return (
                <tr key={d} className={a.received ? 'row-done' : ''}>
                  <td className="cos-dancer">{d}</td>
                  {chart && chart.fields.map(f => (
                    <td key={f} className={`num ${eff.rec.drivenBy === f ? 'cos-driver' : ''}`}>{m[f] || <span className="cos-missing">—</span>}</td>
                  ))}
                  <td>
                    {eff.rec.size
                      ? <span className={`cos-rec ${eff.rec.over ? 'over' : ''}`} title={eff.rec.over ? 'A measurement is bigger than the largest size on this chart' : `Driven by ${FIELD_LABEL[eff.rec.drivenBy]}`}>
                          {eff.rec.size}{eff.rec.over ? ' ⚠' : ''}
                        </span>
                      : <span className="cos-missing">{chart ? 'No measurements' : '—'}</span>}
                    {eff.rec.size && eff.rec.missing?.length > 0 && <span className="cos-missing" title={`Missing: ${eff.rec.missing.map(f => FIELD_LABEL[f]).join(', ')}`}> (partial)</span>}
                  </td>
                  <td>
                    <SizePicker sizes={sizes} value={a.size || ''} suggested={eff.rec.size}
                      onChange={v => api.updateAssignment(routine.title, d, { size: v })} />
                  </td>
                  <td className="center">
                    <input type="checkbox" className="cos-check" checked={!!a.received}
                      onChange={e => api.updateAssignment(routine.title, d, { received: e.target.checked })} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Dropdown of chart sizes ("Use suggested" by default) or a free-text box when there is no chart. */
function SizePicker({ sizes, value, suggested, onChange }) {
  if (sizes.length === 0) {
    return <input className="cos-size-input" value={value} placeholder="Size" onChange={e => onChange(e.target.value)} />;
  }
  const options = value && !sizes.includes(value) ? [...sizes, value] : sizes;
  return (
    <select className={`cos-size-select ${value ? 'manual' : ''}`} value={value} onChange={e => onChange(e.target.value)}>
      <option value="">{suggested ? `Use suggested (${suggested})` : '— choose —'}</option>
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
