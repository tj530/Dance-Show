import React, { useMemo, useState } from 'react';
import {
  bagKey, bagContents, effectiveSize, costumeStatus, fitClass, fitWord, diffLabel,
  MEASUREMENT_FIELDS, FIELD_LABEL, costumeVersions,
} from '../../utils/costumes';
import { tightsText } from '../../utils/costumeText';
import { hrefFor } from '../../utils/routes';
import useHashParam from '../../useHashParam';
import CostumePhoto from '../shared/CostumePhoto';

/**
 * Dancer Lookup — search a name and see everything for that dancer in one place:
 * measurements (editable), every class and number, costume, size, received and pickup.
 * The chosen dancer is kept in the address bar (?d=Name) so other pages can link here.
 */
export default function DancerLookup({ classes, data, api, sharedByTitle }) {
  const [selected, setSelected] = useHashParam('d');
  const [search, setSearch] = useState('');

  // Every dancer with their classes and a quick status for the list
  const dancers = useMemo(() => {
    const map = new Map();
    for (const c of classes) for (const d of c.dancers) {
      if (!map.has(d)) map.set(d, { name: d, classes: [] });
      map.get(d).classes.push(c);
    }
    return [...map.values()].map(x => {
      const bags = x.classes.map(c => ({ cls: c, key: bagKey(c.key, x.name), contents: bagContents(data, c, x.name) }));
      const picked = bags.filter(b => data.pickups[b.key]?.pickedUp).length;
      const measured = Boolean(data.measurements[x.name] && MEASUREMENT_FIELDS.some(f => data.measurements[x.name][f.key]));
      const status = picked === bags.length ? 'done' : bags.every(b => b.contents.ready) ? 'ready' : !measured ? 'missing' : 'open';
      return { ...x, bags, picked, measured, status };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [classes, data]);

  const q = search.trim().toLowerCase();
  const shown = q ? dancers.filter(d => d.name.toLowerCase().includes(q) || d.classes.some(c => c.key.toLowerCase().includes(q))) : dancers;
  const current = dancers.find(d => d.name === selected) || null;

  return (
    <div className="cos-two-col dl">
      <div className="card dl-list">
        <div className="card-header">
          <h2>Dancers</h2>
          <span className="count-pill">{dancers.length}</span>
        </div>
        <input className="search-input" autoFocus placeholder="Search a dancer or class…" value={search}
          onChange={e => setSearch(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && shown[0]) setSelected(shown[0].name); }} />
        <div className="dl-names">
          {shown.map(d => (
            <button key={d.name} className={`dl-name ${current?.name === d.name ? 'active' : ''}`} onClick={() => setSelected(d.name)}>
              <span className={`dl-dot ${d.status}`} title={STATUS_TEXT[d.status]} />
              <span className="dl-name-text">{d.name}</span>
              <span className="field-hint">{d.classes.length} class{d.classes.length === 1 ? '' : 'es'}</span>
            </button>
          ))}
          {shown.length === 0 && <p className="empty">No dancers match.</p>}
        </div>
        <div className="dl-legend">
          {Object.entries(STATUS_TEXT).map(([k, v]) => <span key={k}><span className={`dl-dot ${k}`} /> {v}</span>)}
        </div>
      </div>

      {current
        ? <DancerProfile dancer={current} data={data} api={api} sharedByTitle={sharedByTitle} />
        : <div className="card list-empty"><p className="empty-heading">Pick a dancer</p><p className="empty-sub">Search a name on the left to see their measurements, sizes, costumes and bags.</p></div>}
    </div>
  );
}

const STATUS_TEXT = { missing: 'No measurements', open: 'In progress', ready: 'All costumes in', done: 'All bags picked up' };

function DancerProfile({ dancer, data, api, sharedByTitle }) {
  const m = data.measurements[dancer.name] || {};
  const gender = data.dancerInfo?.[dancer.name]?.gender || '';
  const routinesCount = dancer.bags.reduce((n, b) => n + b.contents.items.length, 0);

  return (
    <div className="dl-profile">
      <div className="card">
        <div className="dl-head">
          <div>
            <h2 className="dl-title">{dancer.name}</h2>
            <p className="field-hint">
              {dancer.classes.length} class{dancer.classes.length === 1 ? '' : 'es'} · {routinesCount} number{routinesCount === 1 ? '' : 's'} ·
              {' '}{dancer.picked} of {dancer.bags.length} bag{dancer.bags.length === 1 ? '' : 's'} picked up
            </p>
          </div>
          <label className="dl-gender">
            Gender
            <select value={gender} onChange={e => api.setGender(dancer.name, e.target.value)} title="Used to pick girls' or boys' costumes when a number has both">
              <option value="">—</option>
              <option value="F">Girl</option>
              <option value="M">Boy</option>
            </select>
          </label>
        </div>

        <h3 className="dl-sub">Measurements <span className="field-hint">inches{m.measuredAt ? ` · measured ${new Date(m.measuredAt).toLocaleDateString()}` : ''}</span></h3>
        <div className="dl-measure">
          {MEASUREMENT_FIELDS.map(f => (
            <label key={f.key} className="dl-field">
              <span>{f.label}</span>
              <input inputMode="decimal" value={m[f.key] || ''} placeholder="—"
                onChange={e => api.setMeasurements(dancer.name, { [f.key]: e.target.value })} />
            </label>
          ))}
          <label className="dl-field dl-notes">
            <span>Notes</span>
            <input value={m.notes || ''} placeholder="e.g. sizes up quickly"
              onChange={e => api.setMeasurements(dancer.name, { notes: e.target.value })} />
          </label>
        </div>
      </div>

      {dancer.bags.map((b, i) => {
        const pickup = data.pickups[b.key] || {};
        return (
          <div key={b.key} className="card dl-bag">
            <div className="dl-bag-head">
              <div>
                <h3 className="dl-bag-title">{b.cls.key}</h3>
                <span className="field-hint">Bag {i + 1} of {dancer.bags.length}{b.contents.accessories.length ? ` · Includes: ${b.contents.accessories.join(', ')}` : ''}</span>
              </div>
              <label className={`dl-pickup ${pickup.pickedUp ? 'done' : ''}`}>
                <input type="checkbox" className="cos-check" checked={!!pickup.pickedUp}
                  onChange={e => api.updatePickup(b.key, e.target.checked ? { pickedUp: true, date: new Date().toISOString() } : { pickedUp: false, date: '' })} />
                {pickup.pickedUp ? `Picked up${pickup.date ? ` ${new Date(pickup.date).toLocaleDateString()}` : ''}${pickup.by ? ` by ${pickup.by}` : ''}` : 'Not picked up'}
              </label>
            </div>

            {b.contents.items.map(({ routine, key, costume, received }) => {
              const eff = effectiveSize(data, routine.title, dancer.name);
              const versions = costumeVersions(data, routine.title);
              const rec = eff.rec;
              const st = costumeStatus(data, routine);
              return (
                <div key={routine.id} className="dl-item">
                  <CostumePhoto costume={sharedByTitle[key]} className="dl-photo" emptyText="No photo" />
                  <div className="dl-item-body">
                    <div className="dl-item-top">
                      <strong>{costume.name || <span className="cos-missing">No costume added yet</span>}</strong>
                      <span className={`cos-status st-${st.key}`}>{st.key === 'partial' ? 'Partly received' : st.label}</span>
                    </div>
                    <div className="field-hint">
                      {[routine.title !== b.cls.key ? routine.title : '', costume.vendor, tightsText(costume)].filter(Boolean).join(' · ')}
                    </div>
                    {versions.length > 1 && (
                      <label className="dl-version">
                        Wears
                        <select value={versions.find(v => v.key === key)?.versionId ?? ''}
                          onChange={e => api.setVersions(routine.title, { [dancer.name]: e.target.value })}>
                          {versions.map(v => <option key={v.key} value={v.versionId}>{v.label}{v.costume.name ? ` — ${v.costume.name}` : ''}</option>)}
                        </select>
                      </label>
                    )}
                    <div className="dl-size-row">
                      <span>Size: <b className="dl-size">{eff.size || '—'}</b></span>
                      {rec.size && (
                        <span className={`cos-rec-btn fit-${fitClass(rec)} dl-rec`} title={rec.drivenBy ? `Set by ${FIELD_LABEL[rec.drivenBy]?.toLowerCase()}` : ''}>
                          rec. {rec.size}<span className="cos-fit">{fitWord(rec)}</span>
                        </span>
                      )}
                      {!rec.size && eff.chart && <span className="cos-missing">No recommendation — measurements missing</span>}
                      {!eff.chart && <span className="cos-missing">No size chart picked</span>}
                      {eff.source && eff.source !== 'chart' && eff.diff !== null && eff.diff !== 0 && (
                        <span className={`cos-diff ${eff.diff > 0 ? 'up' : 'down'}`}>{eff.diff > 0 ? '▲' : '▼'} {diffLabel(eff.diff)}</span>
                      )}
                      {eff.source === 'locked' && <span className="field-hint">🔒 ordered</span>}
                    </div>
                    <label className="cos-inline-check">
                      <input type="checkbox" checked={received} onChange={e => api.updateAssignment(routine.title, dancer.name, { received: e.target.checked })} />
                      Received
                    </label>
                  </div>
                </div>
              );
            })}
            <a className="dl-edit-link" href={hrefFor('setup')}>Change sizes on Costumes &amp; Sizes →</a>
          </div>
        );
      })}
    </div>
  );
}
