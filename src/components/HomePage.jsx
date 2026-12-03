import React from 'react';
import { costumeStatus } from '../utils/costumes';
import { hrefFor } from '../utils/routes';

/** Owner home page: one card per part of the site, with a quick status. */
export default function HomePage({ routines, lineup, data, users }) {
  const inShow = lineup.filter(e => e.type === 'routine').length;
  const statuses = routines.map(r => costumeStatus(data, r).key);
  const setUp = statuses.filter(k => k !== 'none').length;
  const ordered = statuses.filter(k => k !== 'none' && k !== 'not-ordered').length;
  const received = statuses.filter(k => k === 'received').length;
  const staff = users ? users.filter(u => u.role === 'staff').length : null;
  const empty = routines.length === 0;

  return (
    <div className="home">
      <div className="home-hero">
        <h1>Welcome back</h1>
        <p>{empty ? 'Start by importing your class roster from Dance Studio Pro.' : 'Choose what you want to work on.'}</p>
        {empty && <a className="btn-link-primary" href={hrefFor('import')}>Import roster →</a>}
      </div>

      <div className="home-cards">
        <a className="home-card" href={hrefFor('lineup')}>
          <span className="home-card-icon">🎭</span>
          <h2>Show Lineup</h2>
          <p>Routines, running order and quick-change spacing.</p>
          <ul>
            <li><b>{routines.length}</b> routines</li>
            <li><b>{inShow}</b> in the lineup</li>
          </ul>
          <span className="home-card-go">Open Show Lineup →</span>
        </a>

        <a className="home-card" href={hrefFor('overview')}>
          <span className="home-card-icon">👗</span>
          <h2>Costumes</h2>
          <p>Measurements, sizes, orders, labels and pickup.</p>
          <ul>
            <li><b>{setUp}</b> of {routines.length} set up</li>
            <li><b>{ordered}</b> ordered · <b>{received}</b> received</li>
          </ul>
          <span className="home-card-go">Open Costumes →</span>
        </a>

        <a className="home-card" href={hrefFor('staff')}>
          <span className="home-card-icon">🏫</span>
          <h2>Studio</h2>
          <p>Staff logins, roster import and data reset.</p>
          <ul>
            <li><b>{staff ?? '–'}</b> staff logins</li>
          </ul>
          <span className="home-card-go">Open Studio →</span>
        </a>
      </div>
    </div>
  );
}
