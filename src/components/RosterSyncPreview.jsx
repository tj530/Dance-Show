import React, { useState } from 'react';

/**
 * Review screen for a roster sync: shows exactly what will change before anything is applied.
 */
export default function RosterSyncPreview({ diff, onApply, onCancel }) {
  const [counts, setCounts] = useState(() => Object.fromEntries(diff.newClasses.map(c => [c.title, 1])));
  const [removeMissing, setRemoveMissing] = useState(new Set());
  const changed = diff.classChanges.filter(c => c.added.length || c.removed.length);
  const unchanged = diff.classChanges.length - changed.length;
  const nothing = changed.length === 0 && diff.newClasses.length === 0 && diff.missingClasses.length === 0;

  const toggleRemove = key => setRemoveMissing(prev => {
    const n = new Set(prev);
    if (n.has(key)) n.delete(key); else n.add(key);
    return n;
  });

  return (
    <div className="import-panel card sync-preview">
      <h2>Roster sync — review changes</h2>

      <div className="sync-summary">
        <span className="sync-pill add">+{diff.newStudents.length} new student{diff.newStudents.length === 1 ? '' : 's'}</span>
        <span className="sync-pill remove">−{diff.goneStudents.length} no longer enrolled</span>
        <span className="sync-pill">{changed.length} class{changed.length === 1 ? '' : 'es'} changed</span>
        <span className="sync-pill">{diff.newClasses.length} new class{diff.newClasses.length === 1 ? '' : 'es'}</span>
        <span className="sync-pill muted">{unchanged} unchanged</span>
      </div>
      <p className="hint">Costumes, sizes, measurements, lineup order and pickups are all kept. New students will be flagged on Costumes → Overview until they're measured.</p>

      {nothing && <p className="success">Everything already matches Dance Studio Pro. Nothing to change.</p>}

      {changed.length > 0 && (
        <section className="sync-section">
          <h3>Classes with roster changes</h3>
          {changed.map(c => (
            <div key={c.key} className="sync-class">
              <strong>{c.key}</strong>
              <div className="sync-names">
                {c.added.map(s => <span key={`a${s}`} className="sync-name add">+ {s}</span>)}
                {c.removed.map(s => <span key={`r${s}`} className="sync-name remove">− {s}</span>)}
              </div>
            </div>
          ))}
        </section>
      )}

      {diff.newClasses.length > 0 && (
        <section className="sync-section">
          <h3>New classes — how many numbers does each perform?</h3>
          <div className="dsp-class-list">
            {diff.newClasses.map(c => (
              <div key={c.title} className="dsp-class-row">
                <span className="dsp-class-name">{c.title}</span>
                <span className="dsp-student-count">{c.students.length} students</span>
                <div className="btn-group">
                  {[0, 1, 2, 3].map(n => (
                    <button key={n} className={counts[c.title] === n ? 'active' : ''} title={n === 0 ? "Don't add this class" : ''}
                      onClick={() => setCounts(p => ({ ...p, [c.title]: n }))}>{n === 0 ? 'Skip' : n}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {diff.missingClasses.length > 0 && (
        <section className="sync-section">
          <h3>In the app but not in this export</h3>
          <p className="field-hint">These are kept unless you tick them (e.g. a class that was cancelled). Leave combined or special numbers unticked.</p>
          {diff.missingClasses.map(c => (
            <label key={c.key} className="cos-inline-check sync-missing">
              <input type="checkbox" checked={removeMissing.has(c.key)} onChange={() => toggleRemove(c.key)} />
              Remove <b>{c.key}</b> <span className="field-hint">({c.routines.length} routine{c.routines.length === 1 ? '' : 's'}, {c.dancers.length} dancers)</span>
            </label>
          ))}
        </section>
      )}

      {diff.newStudents.length > 0 && (
        <details className="sync-section">
          <summary>New students ({diff.newStudents.length})</summary>
          <p className="field-hint">{diff.newStudents.join(', ')}</p>
        </details>
      )}
      {diff.goneStudents.length > 0 && (
        <details className="sync-section">
          <summary>No longer in any class ({diff.goneStudents.length})</summary>
          <p className="field-hint">{diff.goneStudents.join(', ')} — their measurements are kept; any costume already sized or ordered for them will be flagged on Costumes → Overview.</p>
        </details>
      )}

      <div className="import-actions">
        <button className="btn-primary" disabled={nothing} onClick={() => onApply(counts, removeMissing)}>Apply changes</button>
        <button className="btn-secondary" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
