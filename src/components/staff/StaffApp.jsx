import React, { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../firebase';
import { subscribeClasses, subscribeCostumes, getPhoto, accessoryPhotoId } from '../../cloud';
import CostumeEditor from '../shared/CostumeEditor';
import { tightsText } from '../../utils/costumeText';
import '../costumes/costumes.css';
import './staff.css';

/**
 * Staff side — teachers see only the classes the owner assigned them,
 * and add / edit the costume (photo, name, vendor, tights) for each.
 * They never see costs, sizes or measurements.
 */
export default function StaffApp({ profile: initialProfile, onSignOut }) {
  const [profile, setProfile] = useState(initialProfile);
  const [classes, setClasses] = useState([]);
  const [costumes, setCostumes] = useState([]);
  const [editing, setEditing] = useState(null); // null | 'new' | costume
  const [toast, setToast] = useState('');

  // Live profile, so class assignments made by the owner show up right away
  useEffect(() => onSnapshot(doc(db, 'users', profile.uid), s => {
    if (s.exists()) setProfile({ uid: s.id, ...s.data() });
    else onSignOut(); // access removed
  }), [profile.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const classKeys = profile.classes || [];
  const keysSig = JSON.stringify(classKeys);
  useEffect(() => subscribeClasses(classKeys, list => setClasses(list.sort((a, b) => a.name.localeCompare(b.name)))), [keysSig]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => subscribeCostumes(classKeys, setCostumes), [keysSig]); // eslint-disable-line react-hooks/exhaustive-deps

  const takenIds = useMemo(() => new Set(costumes.map(c => c.id)), [costumes]);
  const user = { uid: profile.uid, name: profile.name || profile.email };

  function done(result) {
    setEditing(null);
    if (result === 'saved') flash('Costume saved');
    if (result === 'deleted') flash('Costume deleted');
  }
  function flash(m) { setToast(m); setTimeout(() => setToast(''), 2500); }

  // Classes still missing a costume for one of their numbers
  const todo = classes.flatMap(c => c.routines.filter(t => !costumes.some(x => x.routineTitle === t)).map(t => ({ cls: c.name, title: t })));

  return (
    <div className="app staff-app">
      <header className="site-header">
        <div className="site-top">
          <div className="site-inner site-top-inner">
            <span className="brand">
              <span className="logo-mark">DS</span>
              <span className="brand-name">Costumes</span>
            </span>
            <div className="header-user">
              <span className="header-email">{profile.name}</span>
              <button className="btn-secondary btn-signout" onClick={onSignOut}>Sign out</button>
            </div>
          </div>
        </div>
      </header>
      {toast && <div className="toast">{toast}</div>}

      <main className="app-body staff-body">
        {classKeys.length === 0 ? (
          <div className="card list-empty">
            <p className="empty-heading">No classes assigned yet</p>
            <p className="empty-sub">Ask the studio owner to assign your classes. They'll appear here automatically.</p>
          </div>
        ) : editing ? (
          <div className="card">
            <h2>{editing === 'new' ? 'Add a costume' : `Edit: ${editing.name}`}</h2>
            <CostumeEditor classes={classes} costume={editing === 'new' ? null : editing}
              takenIds={takenIds} user={user} onDone={done} />
          </div>
        ) : (
          <>
            <div className="staff-top">
              <div>
                <h2 className="staff-title">My classes' costumes</h2>
                <p className="field-hint">{costumes.length} added{todo.length ? ` · ${todo.length} still needed` : ' · all done!'}</p>
              </div>
              <button className="btn-primary staff-add" onClick={() => setEditing('new')}>+ Add costume</button>
            </div>

            {todo.length > 0 && (
              <div className="card staff-todo">
                <h3>Still needs a costume</h3>
                <div className="staff-todo-list">
                  {todo.map(t => <span key={t.title} className="cos-size-chip warn">{t.title}</span>)}
                </div>
              </div>
            )}

            {classes.map(c => {
              const list = costumes.filter(x => x.classKey === c.name);
              if (list.length === 0) return null;
              return (
                <section key={c.name} className="staff-class">
                  <h3>{c.name}</h3>
                  <div className="staff-grid">
                    {list.map(x => <CostumeCard key={x.id} costume={x} showRoutine={c.routines.length > 1} onEdit={() => setEditing(x)} />)}
                  </div>
                </section>
              );
            })}
          </>
        )}
      </main>
    </div>
  );
}

export function CostumeCard({ costume, showRoutine, onEdit }) {
  const [loaded, setLoaded] = useState({ id: null, data: null });
  useEffect(() => {
    let live = true;
    if (costume.hasPhoto) getPhoto(costume.id).then(data => live && setLoaded({ id: costume.id, data })).catch(() => {});
    return () => { live = false; };
  }, [costume.id, costume.hasPhoto, costume.updatedAt?.seconds]);
  const photo = costume.hasPhoto && loaded.id === costume.id ? loaded.data : null;

  return (
    <div className="staff-card">
      <div className="staff-card-photo">{photo ? <img src={photo} alt={costume.name} /> : <span>No photo</span>}</div>
      <div className="staff-card-body">
        {(showRoutine || costume.versionLabel) && (
          <span className="staff-card-tags">
            {showRoutine && <span className="tag tag-style">{costume.routineTitle}</span>}
            {costume.versionLabel && <span className="tag tag-version">{costume.versionLabel}</span>}
          </span>
        )}
        <strong>{costume.name}</strong>
        <span className="field-hint">{costume.vendor}</span>
        <span className="staff-tights">{tightsText(costume) || '—'}</span>
        {costume.accessories?.length > 0 && (
          <div className="acc-chips">
            {costume.accessories.map(a => <AccessoryChip key={a.id} costumeId={costume.id} accessory={a} />)}
          </div>
        )}
        {onEdit && <button className="btn-sm btn-edit" onClick={onEdit}>Edit</button>}
      </div>
    </div>
  );
}

function AccessoryChip({ costumeId, accessory }) {
  const [loaded, setLoaded] = useState({ id: null, data: null });
  const pid = accessoryPhotoId(costumeId, accessory.id);
  useEffect(() => {
    let live = true;
    if (accessory.hasPhoto) getPhoto(pid).then(data => live && setLoaded({ id: pid, data })).catch(() => {});
    return () => { live = false; };
  }, [pid, accessory.hasPhoto]);
  const photo = accessory.hasPhoto && loaded.id === pid ? loaded.data : null;
  return (
    <span className={`acc-chip ${accessory.hasPhoto ? '' : 'no-photo'}`}>
      {accessory.hasPhoto && (photo ? <img src={photo} alt="" /> : <span className="acc-noimg" />)}
      {accessory.name}
    </span>
  );
}
