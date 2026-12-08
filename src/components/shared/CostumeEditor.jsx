import React, { useEffect, useState } from 'react';
import { saveCostume, deleteCostume, compressImage, getPhoto, costumeIdFor, newVersionId, accessoryPhotoId } from '../../cloud';
import { TIGHTS_COLORS, TIGHTS_STYLES, friendly } from '../../utils/costumeText';

/**
 * Add / edit form for a shared costume (name, vendor, tights, photo, accessories).
 * Used by staff on their page and by the owner on the Costumes tab.
 *
 * classes:   [{ name, routines: [title] }] the user may choose from
 * costume:   existing costume doc when editing, else null
 * fixed:     { classKey, routineTitle, versionId? } to lock the class (owner's inline editor);
 *            versionId 'new' adds another costume version to a number that already has one
 * takenIds:  Set of costume ids that already exist. Adding a costume to a number that already
 *            has one makes it an extra version (e.g. girls' and boys' costumes).
 */
export default function CostumeEditor({ classes, costume, fixed, takenIds, user, onDone, compact, prefill }) {
  const editing = Boolean(costume);
  const [classKey, setClassKey] = useState(fixed?.classKey || costume?.classKey || '');
  const [routineTitle, setRoutineTitle] = useState(fixed?.routineTitle || costume?.routineTitle || '');
  const [versionLabel, setVersionLabel] = useState(costume?.versionLabel || '');
  const [f, setF] = useState({
    name: costume?.name || prefill?.name || '',
    vendor: costume?.vendor || prefill?.vendor || '',
    tightsNeeded: costume?.tightsNeeded || '',
    tightsColor: costume?.tightsColor || '',
    tightsStyle: costume?.tightsStyle || '',
  });
  const [photo, setPhoto] = useState(undefined);       // undefined = unchanged, null = removed, string = new
  const [existingPhoto, setExistingPhoto] = useState(null);
  // Accessories: { id, name, hadPhoto, photo (undefined = unchanged, null = removed, string = new) }
  const [accessories, setAccessories] = useState(() => (costume?.accessories || []).map(a => ({ id: a.id, name: a.name, hadPhoto: a.hasPhoto })));
  const [accPhotos, setAccPhotos] = useState({}); // id → existing photo data, loaded below
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (costume?.hasPhoto) getPhoto(costume.id).then(setExistingPhoto).catch(() => {});
  }, [costume?.id, costume?.hasPhoto]);

  useEffect(() => {
    if (!costume) return;
    (costume.accessories || []).filter(a => a.hasPhoto).forEach(a => {
      getPhoto(accessoryPhotoId(costume.id, a.id)).then(data => setAccPhotos(p => ({ ...p, [a.id]: data }))).catch(() => {});
    });
  }, [costume?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const setAcc = (id, patch) => setAccessories(list => list.map(a => (a.id === id ? { ...a, ...patch } : a)));
  const addAcc = () => setAccessories(list => [...list, { id: Math.random().toString(36).slice(2, 9), name: '', hadPhoto: false }]);
  const removeAcc = id => setAccessories(list => list.filter(a => a.id !== id));

  async function pickAccPhoto(id, e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setBusy('Preparing photo…');
    try { setAcc(id, { photo: await compressImage(file, 900) }); }
    catch (err) { setError(err.message); }
    setBusy('');
  }

  const cls = classes.find(c => c.name === classKey);
  const routines = cls?.routines || [];
  // When a class performs once, the routine is the class — pick it automatically
  const effectiveRoutine = fixed?.routineTitle || (routines.length === 1 ? routines[0] : routineTitle);
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }));
  // A new costume for a number that already has one becomes an extra version of it
  const mainTaken = Boolean(effectiveRoutine) && (fixed?.versionId === 'new' || takenIds?.has(costumeIdFor(effectiveRoutine)));
  const addingVersion = !editing && mainTaken;
  const isVersion = addingVersion || Boolean(costume?.versionId);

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
  if (accessories.some(a => !a.name.trim())) missing.push('accessory name (or remove the empty accessory)');
  if (isVersion && !versionLabel.trim()) missing.push('who wears this costume (e.g. Boys)');

  async function save() {
    if (missing.length) { setError(`Please fill in: ${missing.join(', ')}.`); return; }
    setBusy('Saving…');
    setError('');
    try {
      const fields = { ...f, name: f.name.trim(), vendor: f.vendor.trim() };
      if (fields.tightsNeeded === 'no') { fields.tightsColor = ''; fields.tightsStyle = ''; }
      // Moving a costume to another class/number = save under the new one, remove the old
      const versionId = editing ? (costume.versionId || '') : (addingVersion ? newVersionId() : '');
      const newId = costumeIdFor(effectiveRoutine, versionId);
      const moved = editing && costume.id !== newId;
      const carryPhoto = photo !== undefined ? photo : (moved && existingPhoto ? existingPhoto : undefined);
      // When moving, accessory photos must be re-saved under the new costume
      const accOut = accessories.map(a => ({
        ...a,
        photo: a.photo !== undefined ? a.photo : (moved && a.hadPhoto ? accPhotos[a.id] || undefined : undefined),
      }));
      const keptIds = new Set(accessories.map(a => a.id));
      const removed = moved ? [] : (costume?.accessories || []).filter(a => !keptIds.has(a.id));
      await saveCostume({
        classKey, routineTitle: effectiveRoutine, versionId, versionLabel, fields, photo: carryPhoto, user,
        isNew: !editing || moved, accessories: accOut, removedAccessories: removed,
      });
      if (moved) await deleteCostume(costume.id, costume.accessories);
      onDone?.('saved');
    } catch (err) {
      setError(friendly(err));
      setBusy('');
    }
  }

  async function remove() {
    if (!window.confirm(`Delete the costume "${costume.name}"? This can't be undone.`)) return;
    setBusy('Deleting…');
    try { await deleteCostume(costume.id, costume.accessories); onDone?.('deleted'); }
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
                  const taken = !editing && takenIds?.has(costumeIdFor(t));
                  return <option key={t} value={t}>{t}{taken ? ' (has a costume — this adds another)' : ''}</option>;
                })}
              </select>
            </div>
          )}
          {addingVersion && (
            <p className="ce-warn">This number already has a costume. Saving adds <b>another</b> costume for it — use this when some dancers wear something different (e.g. boys, a soloist). To change the existing costume, edit it instead.</p>
          )}
          {(isVersion || editing) && (
            <div className="field-row">
              <label>Who wears this? <span className="field-hint">{isVersion ? 'required for a second costume' : 'optional — e.g. Girls'}</span></label>
              <input value={versionLabel} placeholder="e.g. Girls, Boys, Soloist" onChange={e => setVersionLabel(e.target.value)} maxLength={60} />
            </div>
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

          <div className="field-row">
            <label>Accessories <span className="field-hint">headpiece, gloves, props… if any</span></label>
            {accessories.length === 0 && <span className="field-hint">No accessories.</span>}
            <div className="ce-acc-list">
              {accessories.map(a => {
                const shown = a.photo === undefined ? (a.hadPhoto ? accPhotos[a.id] : null) : a.photo;
                return (
                  <div key={a.id} className="ce-acc">
                    <label className="ce-acc-photo" title={shown ? 'Change photo' : 'Add photo'}>
                      {shown ? <img src={shown} alt={a.name} /> : <span>+ Photo</span>}
                      <input type="file" accept="image/*" hidden onChange={e => pickAccPhoto(a.id, e)} />
                    </label>
                    <input className="ce-acc-name" value={a.name} placeholder="e.g. Feather headpiece" onChange={e => setAcc(a.id, { name: e.target.value })} />
                    {shown && <button type="button" className="btn-sm" onClick={() => setAcc(a.id, { photo: null })}>Remove photo</button>}
                    <button type="button" className="btn-sm btn-delete" onClick={() => removeAcc(a.id)} title="Remove accessory">✕</button>
                  </div>
                );
              })}
            </div>
            <button type="button" className="btn-sm ce-acc-add" onClick={addAcc}>+ Add accessory</button>
          </div>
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
