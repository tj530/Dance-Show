import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth, isConfigured } from './firebase';
import { getProfile, loadAdminData } from './cloud';
import Login from './components/auth/Login';
import StaffApp from './components/staff/StaffApp';
import App from './App';

/**
 * Decides what to show: setup instructions, the sign-in screen,
 * the owner (admin) app, or the staff app.
 */
export default function Root() {
  const [state, setState] = useState({ status: 'loading' });

  useEffect(() => {
    if (!isConfigured) return undefined;
    return onAuthStateChanged(auth, async user => {
      if (!user) { setState({ status: 'signed-out' }); return; }
      setState({ status: 'loading' });
      try {
        const profile = await getProfile(user.uid);
        if (!profile) { setState({ status: 'no-profile', email: user.email }); return; }
        if (profile.role === 'admin') {
          const cloud = await loadAdminData();
          setState({ status: 'admin', profile, cloud });
        } else {
          setState({ status: 'staff', profile });
        }
      } catch (err) {
        setState({ status: 'error', message: err.message });
      }
    });
  }, []);

  const logout = () => signOut(auth);

  if (!isConfigured) return <Message title="Almost there!">This app needs to be connected to Firebase before anyone can sign in. Follow the steps in <b>SETUP.md</b>.</Message>;
  if (state.status === 'loading') return <Message title="Loading…" />;
  if (state.status === 'signed-out') return <Login />;
  if (state.status === 'no-profile') return <Message title="Account not set up" action={<button className="btn-secondary" onClick={logout}>Sign out</button>}>
    {state.email} can sign in but hasn't been given access yet. Ask the studio owner to add you on the Staff tab.</Message>;
  if (state.status === 'error') return <Message title="Something went wrong" action={<button className="btn-secondary" onClick={logout}>Sign out</button>}>{state.message}</Message>;
  if (state.status === 'staff') return <StaffApp profile={state.profile} onSignOut={logout} />;
  return <App profile={state.profile} cloud={state.cloud} onSignOut={logout} />;
}

function Message({ title, children, action }) {
  return (
    <div className="login-page">
      <div className="card login-card">
        <div className="login-brand"><div className="logo-mark">DS</div><span>Dance Studio</span></div>
        <h2>{title}</h2>
        {children && <p className="field-hint login-msg">{children}</p>}
        {action}
      </div>
    </div>
  );
}
