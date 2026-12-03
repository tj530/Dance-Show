import React, { useState } from 'react';
import { SECTIONS, pageInfo, sectionInfo, hrefFor } from '../utils/routes';

/**
 * Website-style header: brand and main sections on top, the current
 * section's pages underneath. Show Lineup buttons sit on the right of
 * the Show Lineup page bar only.
 */
export default function SiteHeader({ page, brand, profile, onSignOut, saveStatus, counts, showActions }) {
  const current = pageInfo(page);
  const section = sectionInfo(current.section);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="site-header">
      <div className="site-top">
        <div className="site-inner site-top-inner">
          <a className="brand" href="#/" onClick={() => setMenuOpen(false)}>
            <span className="logo-mark">DS</span>
            <span className="brand-name">{brand}</span>
          </a>
          <button className="menu-toggle" onClick={() => setMenuOpen(o => !o)} aria-label="Menu" aria-expanded={menuOpen}>☰</button>
          <nav className={`main-nav ${menuOpen ? 'open' : ''}`} onClick={() => setMenuOpen(false)}>
            <a href="#/" className={current.section === 'home' ? 'active' : ''}>Home</a>
            {SECTIONS.map(s => (
              <a key={s.id} href={hrefFor(s.pages[0].id)} className={current.section === s.id ? 'active' : ''}>{s.label}</a>
            ))}
          </nav>
          <div className="header-user">
            <span className={`save-status ${saveStatus}`} title={saveStatus === 'error' ? 'Could not save online — check your connection. Your work is still kept in this browser.' : ''}>
              {saveStatus === 'saving' ? 'Saving…' : saveStatus === 'error' ? 'Not saved!' : 'All changes saved'}
            </span>
            <span className="header-email" title={profile?.email}>{profile?.name || profile?.email}</span>
            <button className="btn-secondary btn-signout" onClick={onSignOut}>Sign out</button>
          </div>
        </div>
      </div>

      {section && (
        <div className="site-sub">
          <div className="site-inner site-sub-inner">
            <nav className="sub-nav">
              {section.pages.map(p => (
                <a key={p.id} href={hrefFor(p.id)} className={page === p.id ? 'active' : ''}>
                  {p.label}
                  {p.id === 'routines' && counts.routines > 0 && <span className="badge">{counts.routines}</span>}
                  {p.id === 'lineup' && counts.lineup > 0 && <span className="badge">{counts.lineup}</span>}
                </a>
              ))}
            </nav>
            {section.id === 'show' && <div className="sub-actions">{showActions}</div>}
          </div>
        </div>
      )}
    </header>
  );
}
