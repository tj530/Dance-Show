import React, { useEffect, useState } from 'react';
import { saveCostume, deleteCostume, compressImage, getPhoto, costumeIdFor } from '../../cloud';
import { TIGHTS_COLORS, TIGHTS_STYLES, friendly } from '../../utils/costumeText';

/**
 * Add / edit form for a shared costume (name, vendor, tights, photo).
 * Used by staff on their page and by the owner on the Costumes tab.
 *
 * classes:   [{ name, routines: [title] }] the user may choose from
 * costume:   existing costume doc when editing, else null
 * fixed:     { classKey, routineTitle } to lock the class (owner's inline editor)
 * takenIds:  Set of costume ids that already exist (a routine has only one costume)
 */
export default function CostumeEditor({ classes, costume, fixed, takenIds, user, onDone, compact, prefill }) {
  const editing = Boolean(costume);
  const [classKey, setClassKey] = useState(fixed?.classKey || costume?.classKey || '');
  const [routineTitle, setRoutineTitle] = useState(fixed?.routineTitle || costume?.routineTitle || '');
  const [f, setF] = useState({
    name: costume?.name || prefill?.name || '',
    vendor: costume?.vendor || prefill?.vendor || '',
    tightsNeeded: costume?.tightsNeeded || '',
    tightsColor: costume?.tightsColor || '',
    tightsStyle: costume?.tightsStyle || '',
  });
  const [photo, setPhoto] = useState(undefined);       // undefined = unchanged, null = removed, string = new
  const [existingPhoto, setExistingPhoto] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (costume?.hasPhoto) getPhoto(costume.id).then(setExistingPhoto).catch(() => {});
  }, [costume?.id, costume?.hasPhoto]);

  const cls = classes.find(c => c.name === classKey);
  const routines = cls?.routines || [];
  // When a class performs once, the routine is the class — pick it automatically
  const effectiveRoutine = routines.length === 1 ? routines[0] : routineTitle;
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }));

  async function pickPhoto(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setBusy('Preparing photo…');
    try { setPhoto(await compressImage(file)); }
    catch (err) { setError(err.message); }
    setBusy('');
  }

  const shownPhoto = photo === undefined ? existingPhoto : photo;

  const missing = [];
  if (!classKey) missing.push('class');
  if (!effectiveRoutine) missing.push('which number');
  if (!f.name.trim()) missing.push('costume name');
  if (!f.vendor.trim()) missing.push('vendor');
  if (!f.tightsNeeded) missing.push('tights yes/no');
  if (f.tightsNeeded === 'yes' && !f.tightsColor) missing.push('tights color');
  if (f.tightsNeeded === 'yes' && !f.tightsStyle) missing.push('tights style');

  async function save() {
    if (missing.length) { setError(`Please fill in: ${missing.join(', ')}.`); return; }
    setBusy('Saving…');
    setError('');
    try {
      const fields = { ...f, name: f.name.trim(), vendor: f.vendor.trim() };
      if (fields.tightsNeeded === 'no') { fields.tightsColor = ''; fields.tightsStyle = ''; }
      // Moving a costume to another class/number = save under the new one, remove the old
      const newId = costumeIdFor(effectiveRoutine);
      const moved = editing && costume.id !== newId;
      const carryPhoto = photo !== undefined ? photo : (moved && existingPhoto ? existingPhoto : undefined);
      await saveCostume({
        classKey, routineTitle: effectiveRoutine, fields, photo: carryPhoto, user,
        isNew: !editing || moved,
      });
      if (moved) await deleteCostume(costume.id);
      onDone?.('saved');
    } catch (err) {
      setError(friendly(err));
      setBusy('');
    }
  }

  async function remove() {
    if (!window.confirm(`Delete the costume "${costume.name}"? This can't be undone.`)) return;
    setBusy('Deleting…');
    try { await deleteCostume(costume.id); onDone?.('deleted'); }
    catch (err) { setError(friendly(err)); setBusy(''); }
  }

  return (
    <div className={`costume-editor ${compact ? 'compact' : ''}`}>
      <div className="ce-grid">
        <div className="ce-photo">
          {shownPhoto
            ? <img src={shownPhoto} alt="Costume" />
            : <div className="ce-photo-empty">No photo</div>}
          <div className="ce-photo-actions">
            <label className="btn-sm ce-file">
              {shownPhoto ? 'Change photo' : 'Add photo'}
              <input type="file" accept="image/*" hidden onChange={pickPhoto} />
            </label>
            {shownPhoto && <button className="btn-sm btn-delete" onClick={() => setPhoto(null)}>Remove</button>}
          </div>
        </div>

        <div className="ce-fields">
          {!fixed && (
            <div className="field-row">
              <label>Class</label>
              <select value={classKey} onChange={e => { setClassKey(e.target.value); setRoutineTitle(''); }}>
                <option value="">— choose a class —</option>
                {classes.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </div>
          )}
          {!fixed && routines.length > 1 && (
            <div className="field-row">
              <label>Which number? <span className="field-hint">this class performs {routines.length} times</span></label>
              <select value={routineTitle} onChange={e => setRoutineTitle(e.target.value)}>
                <option value="">— choose —</option>
                {routines.map(t => {
                  const taken = takenIds?.has(costumeIdFor(t)) && costume?.routineTitle !== t;
                  return <option key={t} value={t} disabled={taken}>{t}{taken ? ' (already has a costume)' : ''}</option>;
                })}
              </select>
            </div>
          )}
          {!fixed && routines.length === 1 && !editing && takenIds?.has(costumeIdFor(routines[0])) && (
            <p className="ce-warn">This class already has a costume — edit that one instead of adding a new one.</p>
          )}

          <div className="field-row">
            <label>Costume name</label>
            <input value={f.name} placeholder="e.g. Pink sequin tutu" onChange={e => set('name', e.target.value)} />
          </div>
          <div className="field-row">
            <label>Vendor</label>
            <input value={f.vendor} placeholder="e.g. Weissman" onChange={e => set('vendor', e.target.value)} />
          </div>

          <div className="field-row">
            <label>Tights needed?</label>
            <Choice value={f.tightsNeeded} onChange={v => set('tightsNeeded', v)} options={[['yes', 'Yes'], ['no', 'No']]} />
          </div>
          {f.tightsNeeded === 'yes' && (
            <div className="ce-tights">
              <div className="field-row">
                <label>Color</label>
                <Choice value={f.tightsColor} onChange={v => set('tightsColor', v)} options={TIGHTS_COLORS} />
              </div>
              <div className="field-row">
                <label>Style</label>
                <Choice value={f.tightsStyle} onChange={v => set('tightsStyle', v)} options={TIGHTS_STYLES} />
              </div>
            </div>
          )}
        </div>
      </div>

      {error && <div className="error">{error}</div>}
      <div className="ce-actions">
        <button className="btn-primary ce-save" disabled={Boolean(busy) || (!editing && !fixed && !classKey)} onClick={save}>{busy || (editing ? 'Save changes' : 'Save costume')}</button>
        {onDone && <button className="btn-secondary" disabled={Boolean(busy)} onClick={() => onDone('cancel')}>Cancel</button>}
        {editing && <button className="btn-danger ce-delete" disabled={Boolean(busy)} onClick={remove}>Delete</button>}
      </div>
      {costume?.updatedByName && (
        <p className="field-hint ce-meta">Added by {costume.createdByName || 'unknown'}{costume.updatedByName !== costume.createdByName ? ` · last changed by ${costume.updatedByName}` : ''}</p>
      )}
    </div>
  );
}

function Choice({ value, onChange, options }) {
  return (
    <div className="btn-group ce-choice">
      {options.map(([k, label]) => (
        <button key={k} type="button" className={value === k ? 'active' : ''} onClick={() => onChange(k)}>{label}</button>
      ))}
    </div>
  );
}
