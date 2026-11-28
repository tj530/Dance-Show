import React, { useEffect, useState } from 'react';
import {
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, updateProfile,
} from 'firebase/auth';
import { auth } from '../../firebase';
import { adminExists, bootstrapAdmin } from '../../cloud';

/**
 * Sign-in screen for owner and staff.
 * The very first time (no owner yet) it offers "Create owner account" instead.
 */
export default function Login() {
  const [mode, setMode] = useState('signin'); // signin | setup | reset
  const [firstRun, setFirstRun] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    adminExists().then(exists => { if (!exists) { setFirstRun(true); setMode('setup'); } }).catch(() => {});
  }, []);

  async function submit(e) {
    e.preventDefault();
    setError(''); setMsg(''); setBusy(true);
    try {
      if (mode === 'signin') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else if (mode === 'reset') {
        await sendPasswordResetEmail(auth, email.trim());
        setMsg('Check your email for a link to set a new password.');
        setMode('signin');
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: name.trim() });
        await bootstrapAdmin(cred.user.uid, name.trim(), email.trim());
        window.location.reload(); // reload so the app picks up the new owner profile
      }
    } catch (err) {
      setError(authMessage(err));
    }
    setBusy(false);
  }

  return (
    <div className="login-page">
      <form className="card login-card" onSubmit={submit}>
        <div className="login-brand"><div className="logo-mark">DS</div><span>Dance Studio</span></div>
        <h2>{mode === 'setup' ? 'Create the owner account' : mode === 'reset' ? 'Reset your password' : 'Sign in'}</h2>
        {mode === 'setup' && <p className="field-hint">First-time setup: this account becomes the studio owner (admin). You'll add staff logins from inside the app.</p>}

        {mode === 'setup' && (
          <div className="field-row"><label>Your name</label>
            <input value={name} onChange={e => setName(e.target.value)} required autoComplete="name" /></div>
        )}
        <div className="field-row"><label>Email</label>
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" /></div>
        {mode !== 'reset' && (
          <div className="field-row"><label>Password</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={6}
              autoComplete={mode === 'setup' ? 'new-password' : 'current-password'} /></div>
        )}

        {error && <div className="error">{error}</div>}
        {msg && <div className="success">{msg}</div>}

        <button className="btn-primary" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'setup' ? 'Create owner account' : mode === 'reset' ? 'Send reset email' : 'Sign in'}
        </button>

        <div className="login-links">
          {mode === 'signin' && <button type="button" className="btn-link" onClick={() => setMode('reset')}>Forgot password?</button>}
          {mode !== 'signin' && <button type="button" className="btn-link" onClick={() => setMode('signin')}>Back to sign in</button>}
          {mode === 'signin' && firstRun && <button type="button" className="btn-link" onClick={() => setMode('setup')}>First-time setup</button>}
        </div>
      </form>
    </div>
  );
}

function authMessage(err) {
  const code = err?.code || '';
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) return 'Email or password is incorrect.';
  if (code.includes('email-already-in-use')) return 'That email already has an account — sign in instead.';
  if (code.includes('weak-password')) return 'Password must be at least 6 characters.';
  if (code.includes('too-many-requests')) return 'Too many attempts. Wait a few minutes and try again.';
  if (code.includes('permission-denied')) return 'An owner account already exists. Sign in, or ask the owner for a staff login.';
  return err?.message || String(err);
}
