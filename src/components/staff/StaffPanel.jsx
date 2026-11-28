import React, { useEffect, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '../../firebase';
import { subscribeUsers, createStaff, updateStaff, removeStaff } from '../../cloud';
import { friendly } from '../../utils/costumeText';

/**
 * Staff tab (owner only) — create staff logins and choose which classes each can see.
 */
export default function StaffPanel({ classes, showToast }) {
  const [users, setUsers] = useState([]);
  const [adding, setAdding] = useState(false);
  const [editingUid, setEditingUid] = useState(null);

  useEffect(() => subscribeUsers(setUsers), []);
  const staff = users.filter(u => u.role === 'staff').sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  const classNames = classes.map(c => c.key);

  // Classes nobody is assigned to
  const unassigned = classNames.filter(c => !staff.some(s => (s.classes || []).includes(c)));

  return (
    <div className="staff-admin">
      <div className="card">
        <div className="card-header">
          <h2>Staff logins</h2>
          <span className="count-pill">{staff.length}</span>
          <div className="cos-header-actions">
            {!adding && <button className="btn-sm cos-btn-accent" onClick={() => setAdding(true)}>+ Add staff member</button>}
          </div>
        </div>
        <p className="field-hint cos-hint">Staff sign in at this same web address. They only see the classes you tick here, and can add/edit the costume
          (photo, name, vendor, tights) for those classes. They never see costs, sizes, measurements or anything else in the app.</p>

        {adding && <StaffForm classNames={classNames} onCancel={() => setAdding(false)} onSave={async v => {
          await createStaff(v);
          setAdding(false);
          showToast(`Login created for ${v.name}`);
        }} />}

        {staff.length === 0 && !adding && <p className="empty">No staff yet.</p>}

        <div className="staff-list">
          {staff.map(s => (
            <div key={s.uid} className="staff-row">
              {editingUid === s.uid ? (
                <StaffForm classNames={classNames} initial={s} onCancel={() => setEditingUid(null)} onSave={async v => {
                  await updateStaff(s.uid, { name: v.name, classes: v.classes });
                  setEditingUid(null);
                  showToast('Staff member updated');
                }} />
              ) : (
                <>
                  <div className="staff-row-info">
                    <strong>{s.name}</strong> <span className="field-hint">{s.email}</span>
                    <div className="tags">
                      {(s.classes || []).length === 0 && <span className="cos-warn">No classes assigned</span>}
                      {(s.classes || []).map(c => (
                        <span key={c} className={`tag ${classNames.includes(c) ? 'tag-level' : 'tag-kiddie'}`} title={classNames.includes(c) ? '' : 'This class no longer exists'}>{c}</span>
                      ))}
                    </div>
                  </div>
                  <div className="routine-actions">
                    <button className="btn-sm btn-edit" onClick={() => setEditingUid(s.uid)}>Edit classes</button>
                    <button className="btn-sm" onClick={async () => {
                      try { await sendPasswordResetEmail(auth, s.email); showToast(`Password reset email sent to ${s.email}`); }
                      catch (err) { showToast(friendly(err)); }
                    }}>Send password reset</button>
                    <button className="btn-sm btn-delete" onClick={async () => {
                      if (!window.confirm(`Remove ${s.name}'s access? Costumes they added are kept.`)) return;
                      await removeStaff(s.uid);
                      showToast('Access removed');
                    }}>Remove access</button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {unassigned.length > 0 && staff.length > 0 && (
        <div className="card">
          <h3>Classes with no staff assigned ({unassigned.length})</h3>
          <div className="tags staff-unassigned">{unassigned.map(c => <span key={c} className="tag tag-muted">{c}</span>)}</div>
        </div>
      )}
    </div>
  );
}

function StaffForm({ classNames, initial, onSave, onCancel }) {
  const [name, setName] = useState(initial?.name || '');
  const [email, setEmail] = useState(initial?.email || '');
  const [password, setPassword] = useState(() => initial ? '' : makePassword());
  const [chosen, setChosen] = useState(new Set(initial?.classes || []));
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const toggle = c => setChosen(prev => { const n = new Set(prev); if (n.has(c)) n.delete(c); else n.add(c); return n; });
  // Keep classes that were assigned but no longer exist visible so they can be unticked
  const all = [...new Set([...classNames, ...(initial?.classes || [])])];
  const shown = all.filter(c => c.toLowerCase().includes(search.toLowerCase()));

  async function submit() {
    if (!name.trim() || (!initial && (!email.trim() || password.length < 6))) {
      setError('Name, email and a password of at least 6 characters are required.');
      return;
    }
    setBusy(true); setError('');
    try {
      await onSave({ name: name.trim(), email: email.trim(), password, classes: [...chosen] });
    } catch (err) {
      const code = err?.code || '';
      setError(code.includes('email-already-in-use')
        ? 'That email already has a login. If they were removed before, use a different email or ask me to help restore them.'
        : friendly(err));
      setBusy(false);
    }
  }

  return (
    <div className="staff-form">
      <div className="cos-form">
        <div className="field-row"><label>Name</label><input value={name} onChange={e => setName(e.target.value)} /></div>
        <div className="field-row"><label>Email</label><input type="email" value={email} disabled={Boolean(initial)} onChange={e => setEmail(e.target.value)} /></div>
        {!initial && (
          <div className="field-row"><label>Temporary password <span className="field-hint">give this to them</span></label>
            <input value={password} onChange={e => setPassword(e.target.value)} /></div>
        )}
      </div>
      <div className="field-row">
        <label>
          Classes they can see ({chosen.size})
          <button type="button" className="btn-link" onClick={() => setChosen(new Set(all))}>All</button>
          <button type="button" className="btn-link" onClick={() => setChosen(new Set())}>None</button>
        </label>
        <input placeholder="Filter classes…" value={search} onChange={e => setSearch(e.target.value)} />
        <div className="cos-class-checks staff-class-checks">
          {shown.map(c => (
            <label key={c} className="cos-inline-check">
              <input type="checkbox" checked={chosen.has(c)} onChange={() => toggle(c)} /> {c}
              {!classNames.includes(c) && <span className="cos-warn"> (removed)</span>}
            </label>
          ))}
          {all.length === 0 && <span className="field-hint">No classes yet — import routines first.</span>}
        </div>
      </div>
      {!initial && <p className="field-hint">They can change this password any time with "Forgot password?" on the sign-in page.</p>}
      {error && <div className="error">{error}</div>}
      <div className="ce-actions">
        <button className="btn-primary ce-save" disabled={busy} onClick={submit}>{busy ? 'Saving…' : initial ? 'Save' : 'Create login'}</button>
        <button className="btn-secondary" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function makePassword() {
  const words = ['tutu', 'plie', 'jete', 'tap', 'jazz', 'spin', 'leap', 'pointe', 'shuffle', 'chasse'];
  const w = () => words[Math.floor(Math.random() * words.length)];
  return `${w()}-${w()}-${Math.floor(100 + Math.random() * 900)}`;
}
