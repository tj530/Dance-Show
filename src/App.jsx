import React, { useState, useEffect, useRef, useMemo } from 'react';
import SettingsPanel from './components/SettingsPanel';
import RoutineForm from './components/RoutineForm';
import RoutineList from './components/RoutineList';
import LineupView from './components/LineupView';
import ImportPanel from './components/ImportPanel';
import EditRoutineModal from './components/EditRoutineModal';
import AddRoutineModal from './components/AddRoutineModal';
import VisualizationPanel from './components/VisualizationPanel';
import CostumesPage from './components/costumes/CostumesPage';
import StaffPanel from './components/staff/StaffPanel';
import { loadCostumeData, saveCostumeData, defaultCostumeData } from './utils/costumeStorage';
import { buildClasses, mergeSharedCostumes, printHtml } from './utils/costumes';
import { applyRoster } from './utils/rosterSync';
import { runSheetDocument } from './utils/runSheet';
import PrepDashboard from './components/prep/PrepDashboard';
import { saveAdminDoc, syncClasses, subscribeCostumes, subscribeUsers } from './cloud';
import './components/staff/staff.css';
import { generateLineup } from './utils/generator';
import {
  loadRoutines, saveRoutines,
  loadLineup, saveLineup,
  loadSettings, saveSettings,
  defaultSettings,
} from './utils/storage';
import './App.css';

/**
 * The owner (admin) app.
 * cloud: data loaded from Firestore at sign-in. Anything missing there (first sign-in) is taken
 * from this browser's saved data, so existing work is copied up to the online account automatically.
 */
export default function App({ profile, cloud = {}, onSignOut }) {
  // Core data — saved to Firestore (and this browser as a backup) by the effects below
  const [routines, setRoutines]         = useState(() => cloud.routines    ?? loadRoutines());
  const [lineup, setLineup]             = useState(() => cloud.lineup      ?? loadLineup());
  const [settings, setSettings]         = useState(() => cloud.settings    ?? loadSettings());
  const [costumeData, setCostumeData]   = useState(() => {
    const d = defaultCostumeData();
    const c = cloud.costumeData ?? loadCostumeData();
    return { ...d, ...c, settings: { ...d.settings, ...(c.settings || {}) } };
  });

  // Costumes added by staff (and by you) — shared, live from Firestore
  const [sharedCostumes, setSharedCostumes] = useState([]);
  useEffect(() => subscribeCostumes(null, setSharedCostumes), []);
  const costumeView = useMemo(() => mergeSharedCostumes(costumeData, sharedCostumes), [costumeData, sharedCostumes]);

  // Staff profiles, for teacher progress on Show Prep (null until loaded)
  const [users, setUsers] = useState(null);
  useEffect(() => subscribeUsers(setUsers), []);

  // Costumes sub-tab lives here so Show Prep flags can jump straight to the right screen
  const [costumesSub, setCostumesSub] = useState('setup');

  const saveStatus = useCloudSaves({ routines, lineup, settings, costumeData });

  // Score log from the last optimizer run — fed into the Analytics charts
  const [scoreLog, setScoreLog]         = useState([]);

  // UI state
  const [editingRoutine, setEditingRoutine] = useState(null);  // routine open in the edit modal
  const [showAddToLineup, setShowAddToLineup] = useState(false);
  const [activeTab, setActiveTab]       = useState('routines');
  const [toast, setToast]               = useState('');

  // Live optimize — re-runs the optimizer automatically whenever routines or settings change
  const [liveOptimize, setLiveOptimize] = useState(false);
  const liveOptimizeRef = useRef(liveOptimize); // ref so the debounce timeout can read the latest value
  const debounceRef     = useRef(null);

  // ── Persistence effects ───────────────────────────────────────
  useEffect(() => { saveRoutines(routines); }, [routines]);
  useEffect(() => { saveLineup(lineup); },   [lineup]);
  useEffect(() => { saveSettings(settings); }, [settings]);
  useEffect(() => { saveCostumeData(costumeData); }, [costumeData]);

  // Publish the class list so staff can choose a class (debounced)
  useEffect(() => {
    const t = setTimeout(() => { syncClasses(buildClasses(routines)).catch(err => console.error('Class sync failed', err)); }, 1500);
    return () => clearTimeout(t);
  }, [routines]);
  useEffect(() => { liveOptimizeRef.current = liveOptimize; }, [liveOptimize]);

  // ── Live optimize effect ──────────────────────────────────────
  // Debounced so rapid changes (e.g. editing settings) don't fire the optimizer on every keystroke
  useEffect(() => {
    if (!liveOptimize || routines.length === 0) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      // Check the ref, not the state — the state may be stale inside this closure
      if (!liveOptimizeRef.current) return;
      const { lineup: newLineup, scoreLog: log } = generateLineup(routines, settings);
      setLineup(newLineup);
      setScoreLog(log);
    }, 600);
    return () => clearTimeout(debounceRef.current);
  }, [routines, settings, liveOptimize]); // eslint-disable-line react-hooks/exhaustive-deps

  // Show a temporary notification at the bottom of the screen
  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }

  // ── Routines ──────────────────────────────────────────────────

  function addRoutine(r) {
    setRoutines(prev => [...prev, r]);
    showToast(`Added "${r.title}"`);
  }

  function deleteRoutine(id) {
    // Remove the routine and any lineup entries that reference it
    setRoutines(prev => prev.filter(r => r.id !== id));
    setLineup(prev => prev.filter(e => e.routineId !== id));
    showToast('Routine removed');
  }

  function saveEditedRoutine(updated) {
    // Costume data is keyed by routine title, so carry it over if the title changed
    const old = routines.find(r => r.id === updated.id);
    if (old && old.title !== updated.title) {
      setCostumeData(d => {
        const move = obj => {
          if (!(old.title in obj)) return obj;
          const { [old.title]: val, ...rest } = obj;
          return { ...rest, [updated.title]: val };
        };
        return { ...d, costumes: move(d.costumes), assignments: move(d.assignments) };
      });
    }
    setRoutines(prev => prev.map(r => r.id === updated.id ? updated : r));
    // Keep the lineup entry's display label in sync with the new title
    setLineup(prev => prev.map(e =>
      e.routineId === updated.id ? { ...e, label: updated.title } : e
    ));
    setEditingRoutine(null);
    showToast('Routine updated');
  }

  /** Roster sync from a Dance Studio Pro export — updates students in place (see rosterSync.js). */
  function handleSync(diff, newClassCounts, removeMissing) {
    const { routines: next, removedIds } = applyRoster(routines, diff, newClassCounts, removeMissing);
    setRoutines(next);
    if (removedIds.size) setLineup(prev => prev.filter(e => !removedIds.has(e.routineId)));
    setCostumeData(d => ({
      ...d,
      rosterLog: { syncedAt: new Date().toISOString(), newStudents: diff.newStudents, goneStudents: diff.goneStudents },
    }));
    showToast(`Roster synced — ${diff.newStudents.length} new, ${diff.goneStudents.length} no longer enrolled`);
  }

  /** Jump to a tab (and Costumes sub-tab) — used by Show Prep's "Go fix" buttons. */
  function goto(tab, sub) {
    setActiveTab(tab);
    if (sub) setCostumesSub(sub);
    window.scrollTo(0, 0);
  }

  function handleImport(imported, mode) {
    if (mode === 'replace') {
      // Replace all clears the existing lineup so stale entries don't remain
      setRoutines(imported);
      setLineup([]);
    } else {
      setRoutines(prev => [...prev, ...imported]);
    }
    showToast(`Imported ${imported.length} routine(s)`);
  }

  // ── Lock position ─────────────────────────────────────────────

  /**
   * Lock a routine to a special position (opening or finale).
   * Only one routine can hold each position — if another routine already holds it,
   * that one's position is cleared first.
   */
  function handleLockPosition(routineId, position) {
    setRoutines(prev => prev.map(r => {
      if (r.id !== routineId) return r;
      return { ...r, position: position || null };
    }));
    if (position === 'opening' || position === 'finale') {
      // Clear the same position from any other routine that currently holds it
      setRoutines(prev => prev.map(r => {
        if (r.id === routineId) return { ...r, position };
        if (r.position === position) return { ...r, position: null };
        return r;
      }));
    }
    showToast(position ? `Locked as ${position}` : 'Position unlocked');
  }

  // ── Add to lineup ─────────────────────────────────────────────

  function handleAddToLineup(routine, isNew) {
    // If creating a brand-new routine, add it to the routines list too
    if (isNew) setRoutines(prev => [...prev, routine]);
    const entry = {
      id: `entry-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      type: 'routine',
      routineId: routine.id,
      label: routine.title,
      act: routine.act || 1,
    };
    setLineup(prev => [...prev, entry]);
    setShowAddToLineup(false);
    showToast(`Added "${routine.title}" to lineup`);
  }

  // ── Live optimize toggle ──────────────────────────────────────

  function toggleLiveOptimize() {
    setLiveOptimize(prev => {
      const next = !prev;
      if (next && routines.length > 0) {
        // Run immediately on enable, then the useEffect takes over for future changes
        const { lineup: newLineup, scoreLog: log } = generateLineup(routines, settings);
        setLineup(newLineup);
        setScoreLog(log);
        showToast('Live optimize ON — lineup will auto-update');
        setActiveTab('lineup');
      } else {
        showToast('Live optimize OFF — drag to arrange manually');
      }
      return next;
    });
  }

  // ── Manual optimize ───────────────────────────────────────────

  function handleGenerate() {
    if (routines.length === 0) { showToast('Add some routines first!'); return; }
    const { lineup: newLineup, scoreLog: log } = generateLineup(routines, settings);
    setLineup(newLineup);
    setScoreLog(log);
    setActiveTab('lineup');
    showToast('Lineup optimized!');
  }

  // ── Lineup helpers ────────────────────────────────────────────

  function addIntermission() {
    setLineup(prev => [...prev, {
      id: `entry-${Date.now()}`,
      type: 'intermission',
      routineId: null,
      label: 'Intermission',
      act: 1,
    }]);
  }

  function removeEntry(id) {
    setLineup(prev => prev.filter(e => e.id !== id));
  }

  function renameIntermission(id, label) {
    setLineup(prev => prev.map(e => e.id === id ? { ...e, label } : e));
  }

  function clearLineup() {
    if (window.confirm('Clear the entire lineup?')) {
      setLineup([]);
      showToast('Lineup cleared');
    }
  }

  /**
   * Export the current lineup as a CSV file and trigger a browser download.
   * Includes both routine entries and intermissions, in display order.
   */
  function exportLineup() {
    const routineMap = Object.fromEntries(routines.map(r => [r.id, r]));
    const headers = ['order', 'type', 'title', 'students', 'act', 'position', 'style', 'level', 'kiddie'];
    const rows = lineup.map((entry, i) => {
      if (entry.type === 'intermission') {
        return { order: i + 1, type: 'intermission', title: entry.label, students: '', act: '', position: '', style: '', level: '', kiddie: '' };
      }
      const r = routineMap[entry.routineId] || {};
      return {
        order: i + 1, type: 'routine',
        title: r.title || '',
        students: (r.students || []).join('; '),
        act: r.act || '', position: r.position || '',
        style: r.style || '', level: r.level || '',
        kiddie: r.kiddie ? 'true' : '',
      };
    });
    const csv = [headers.join(','), ...rows.map(row =>
      headers.map(h => `"${String(row[h]).replace(/"/g, '""')}"`).join(',')
    )].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url;
    a.download = `${settings.showName.replace(/\s+/g, '_')}_lineup.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Lineup exported!');
  }

  /**
   * Export a dancer report — one row per dancer showing every routine they appear in,
   * listed in lineup order with their slot number.
   * Format: Dancer | Number of routines | Slot 1 title | Slot 2 title | …
   */
  function exportDancers() {
    const routineMap = Object.fromEntries(routines.map(r => [r.id, r]));

    // Walk the lineup in order, collecting slot number + title for each dancer
    const dancerMap = new Map(); // name → [{ slot, title }]
    let slot = 1;
    for (const entry of lineup) {
      if (entry.type === 'intermission') continue;
      const r = routineMap[entry.routineId];
      if (!r) continue;
      for (const dancer of r.students) {
        if (!dancerMap.has(dancer)) dancerMap.set(dancer, []);
        dancerMap.get(dancer).push({ slot, title: r.title });
      }
      slot++;
    }

    // Sort dancers alphabetically
    const sorted = [...dancerMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));

    // Find the maximum number of routines any dancer has (to set column count)
    const maxRoutines = sorted.reduce((m, [, entries]) => Math.max(m, entries.length), 0);

    const headers = [
      'Dancer',
      'Number of Routines',
      ...Array.from({ length: maxRoutines }, (_, i) => `Routine ${i + 1}`),
    ];

    const rows = sorted.map(([name, entries]) => [
      name,
      entries.length,
      ...entries.map(e => `#${e.slot} ${e.title}`),
    ]);

    const escape = v => `"${String(v).replace(/"/g, '""')}"`;
    const csv = [
      headers.map(escape).join(','),
      ...rows.map(row => row.map(escape).join(',')),
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url;
    a.download = `${settings.showName.replace(/\s+/g, '_')}_dancers.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Dancer list exported!');
  }

  const lineupRoutineIds = new Set(lineup.map(e => e.routineId).filter(Boolean));
  const ALL_TABS = ['routines', 'lineup', 'analytics', 'costumes', 'prep', 'staff', 'import', 'reset'];
  const TAB_LABELS = { routines: 'Routines', lineup: 'Lineup', analytics: 'Analytics', costumes: 'Costumes', prep: 'Show Prep', staff: 'Staff', import: 'Import', reset: 'Reset' };

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-left">
          <div className="logo-mark">DS</div>
          <h1>{settings.showName}</h1>
        </div>
        <nav className="tabs">
          {ALL_TABS.map(tab => (
            <button key={tab} className={activeTab === tab ? 'active' : ''} onClick={() => setActiveTab(tab)}>
              {TAB_LABELS[tab]}
              {tab === 'routines' && routines.length > 0 && <span className="badge">{routines.length}</span>}
              {tab === 'lineup'   && lineup.length   > 0 && <span className="badge">{lineup.filter(e => e.type === 'routine').length}</span>}
            </button>
          ))}
        </nav>
        <div className="header-actions">
          <button
            className={`btn-live-optimize ${liveOptimize ? 'active' : ''}`}
            onClick={toggleLiveOptimize}
            title={liveOptimize ? 'Auto-optimize is on — click to turn off' : 'Turn on auto-optimize'}>
            {liveOptimize ? 'Auto: On' : 'Auto-Optimize'}
            {liveOptimize && <span className="live-pulse" />}
          </button>
          <button className="btn-generate" onClick={handleGenerate}>Optimize Lineup</button>
          <div className="user-menu">
            <span className={`save-status ${saveStatus}`} title={saveStatus === 'error' ? 'Could not save online — check your connection. Your work is still kept in this browser.' : ''}>
              {saveStatus === 'saving' ? 'Saving…' : saveStatus === 'error' ? 'Not saved!' : 'Saved'}
            </span>
            <button className="btn-sm" onClick={onSignOut} title={profile?.email}>Sign out</button>
          </div>
        </div>
      </header>

      {toast && <div className="toast">{toast}</div>}

      <main className="app-body">
        {activeTab === 'routines' && (
          <div className="two-col">
            <div className="col-left">
              <SettingsPanel settings={settings} onChange={setSettings} />
              <RoutineForm onAdd={addRoutine} numActs={settings.numActs} />
            </div>
            <div className="col-right">
              <RoutineList routines={routines} onDelete={deleteRoutine} onEdit={setEditingRoutine} />
            </div>
          </div>
        )}

        {activeTab === 'lineup' && (
          <div className="lineup-page">
            <div className="lineup-toolbar">
              <button className="btn-primary btn-add-routine" onClick={() => setShowAddToLineup(true)}>Add Routine</button>
              <button className="btn-secondary" onClick={clearLineup}>Clear</button>
              {lineup.length > 0 && <button className="btn-secondary" onClick={exportLineup}>Export Lineup</button>}
              {lineup.length > 0 && <button className="btn-secondary" onClick={exportDancers}>Export Dancers</button>}
              {lineup.length > 0 && <button className="btn-secondary" onClick={() => printHtml(runSheetDocument({ lineup, routines, costumes: costumeView.costumes, showName: settings.showName }))}
                title="Show order with costumes, tights, accessories and quick changes">Print Backstage Sheet</button>}
            </div>
            <LineupView
              lineup={lineup} routines={routines} settings={settings}
              onLineupChange={setLineup} onAddIntermission={addIntermission}
              onRemoveEntry={removeEntry} onRenameIntermission={renameIntermission}
              onEditRoutine={setEditingRoutine} onLockPosition={handleLockPosition}
              liveOptimize={liveOptimize}
              costumes={costumeView.costumes}
            />
          </div>
        )}

        {activeTab === 'analytics' && (
          <VisualizationPanel
            lineup={lineup} routines={routines}
            settings={settings} scoreLog={scoreLog}
          />
        )}

        {activeTab === 'costumes' && (
          <CostumesPage
            routines={routines} lineup={lineup} showName={settings.showName}
            data={costumeData} setData={setCostumeData} showToast={showToast}
            sharedCostumes={sharedCostumes} profile={profile}
            sub={costumesSub} setSub={setCostumesSub}
          />
        )}

        {activeTab === 'prep' && (
          <PrepDashboard routines={routines} lineup={lineup} data={costumeView} users={users}
            staffMode={costumeData.settings.staffMode} onGoto={goto} />
        )}

        {activeTab === 'staff' && (
          <StaffPanel classes={buildClasses(routines)} showToast={showToast} />
        )}

        {activeTab === 'import' && (
          <div className="import-page">
            <ImportPanel onImport={handleImport} routines={routines} onSync={handleSync} />
          </div>
        )}

        {activeTab === 'reset' && (
          <div className="reset-page">
            <div className="reset-card card">
              <h2>Reset Data</h2>
              <p className="reset-desc">Remove data from the app. These actions cannot be undone.</p>

              <div className="reset-actions">
                <div className="reset-row">
                  <div className="reset-row-info">
                    <strong>Clear lineup</strong>
                    <span>Removes all entries from the lineup. Routines are kept.</span>
                  </div>
                  <button className="btn-danger" onClick={() => {
                    if (window.confirm('Clear the lineup? Routines will not be deleted.')) {
                      setLineup([]); showToast('Lineup cleared');
                    }
                  }}>Clear Lineup</button>
                </div>

                <div className="reset-row">
                  <div className="reset-row-info">
                    <strong>Remove all routines</strong>
                    <span>Deletes every routine and clears the lineup.</span>
                  </div>
                  <button className="btn-danger" onClick={() => {
                    if (window.confirm('Delete all routines and clear the lineup?')) {
                      setRoutines([]); setLineup([]); showToast('All routines removed');
                    }
                  }}>Remove All Routines</button>
                </div>

                <div className="reset-row">
                  <div className="reset-row-info">
                    <strong>Clear costume data</strong>
                    <span>Deletes costumes, sizes, measurements, size charts and pickups. Routines are kept.</span>
                  </div>
                  <button className="btn-danger" disabled={costumeData.settings.staffMode} title={costumeData.settings.staffMode ? 'Switch to Owner view on the Costumes tab first' : ''} onClick={() => {
                    if (window.confirm('Delete ALL costume data (costumes, sizes, measurements, size charts, pickups)? Consider using "Back up" on the Costumes tab first.')) {
                      setCostumeData(d => ({ ...defaultCostumeData(), settings: d.settings })); showToast('Costume data cleared');
                    }
                  }}>Clear Costume Data</button>
                </div>

                <div className="reset-row reset-row-destructive">
                  <div className="reset-row-info">
                    <strong>Reset everything</strong>
                    <span>Deletes all routines, clears the lineup, and resets show settings to defaults.</span>
                  </div>
                  <button className="btn-danger" onClick={() => {
                    if (window.confirm('Reset everything? This will delete all routines, clear the lineup, and restore default settings.')) {
                      setRoutines([]); setLineup([]); setSettings(defaultSettings());
                      showToast('Everything reset');
                    }
                  }}>Reset Everything</button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Edit modal — opens when a routine's Edit button is clicked */}
      {editingRoutine && (
        <EditRoutineModal routine={editingRoutine} numActs={settings.numActs}
          onSave={saveEditedRoutine} onClose={() => setEditingRoutine(null)} />
      )}

      {/* Add-to-lineup modal — pick an existing routine or create a new one */}
      {showAddToLineup && (
        <AddRoutineModal routines={routines} lineupRoutineIds={lineupRoutineIds}
          numActs={settings.numActs} onAdd={handleAddToLineup}
          onClose={() => setShowAddToLineup(false)} />
      )}
    </div>
  );
}

/**
 * Save each piece of owner data to Firestore ~1s after it stops changing.
 * Returns 'saved' | 'saving' | 'error' for the header indicator.
 */
function useCloudSaves({ routines, lineup, settings, costumeData }) {
  const [pending, setPending] = useState({});
  const [failed, setFailed] = useState(false);
  const report = { setPending, setFailed };
  useCloudSave('routines', routines, report);
  useCloudSave('lineup', lineup, report);
  useCloudSave('settings', settings, report);
  useCloudSave('costumeData', costumeData, report);

  // Warn before closing the tab with unsaved changes
  const anyPending = Object.values(pending).some(Boolean);
  useEffect(() => {
    if (!anyPending) return undefined;
    const h = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [anyPending]);

  if (failed) return 'error';
  return anyPending ? 'saving' : 'saved';
}

function useCloudSave(name, value, { setPending, setFailed }) {
  const timer = useRef(null);
  useEffect(() => {
    setPending(p => (p[name] ? p : { ...p, [name]: true }));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      saveAdminDoc(name, value)
        .then(() => { setFailed(false); setPending(p => ({ ...p, [name]: false })); })
        .catch(err => { console.error('Save failed', name, err); setFailed(true); });
    }, 1000);
  }, [name, value, setPending, setFailed]);
}
