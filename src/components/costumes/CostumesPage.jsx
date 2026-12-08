import React, { useMemo } from 'react';
import CostumeSetup from './CostumeSetup';
import MeasurementsPanel from './MeasurementsPanel';
import SizeChartsPanel from './SizeChartsPanel';
import OrdersPanel from './OrdersPanel';
import LabelsPanel from './LabelsPanel';
import PickupPanel from './PickupPanel';
import DancerLookup from './DancerLookup';
import { buildClasses, mergeSharedCostumes, costumeStatus, routineCost, versionKey, money, bagKey, downloadText } from '../../utils/costumes';
import { defaultCostumeData } from '../../utils/costumeStorage';
import './costumes.css';


/**
 * Costumes tab — track costume orders, pick sizes from parent measurements,
 * print garment-bag labels and check off pickups.
 * All data is kept in `data` (see costumeStorage.js) and saved by App.
 */
export default function CostumesPage({ routines, lineup, showName, data: ownData, setData, showToast, sharedCostumes = [], profile, sub: subProp }) {
  // Which costume page to show — chosen in the site's menu bar
  const sub = subProp || 'setup';
  const classes = useMemo(() => buildClasses(routines), [routines]);
  const staff = ownData.settings.staffMode;

  // Costume name, vendor, tights and photo come from the shared (staff-editable) costume;
  // costs, sizes, order status etc. stay in the owner's private data. Panels see them merged.
  // Keyed like data.costumes: the routine title, or "Title::versionId" for an extra costume version
  const sharedByTitle = useMemo(() => Object.fromEntries(sharedCostumes.map(c => [versionKey(c.routineTitle, c.versionId), c])), [sharedCostumes]);
  const data = useMemo(() => mergeSharedCostumes(ownData, sharedCostumes), [ownData, sharedCostumes]);

  // ── Mutation helpers (all immutable updates) ──────────────────
  const api = {
    updateCostume(routineKey, patch) {
      setData(d => ({ ...d, costumes: { ...d.costumes, [routineKey]: { ...(d.costumes[routineKey] || {}), ...patch } } }));
    },
    updateAssignment(routineKey, dancer, patch) {
      setData(d => {
        const forRoutine = d.assignments[routineKey] || {};
        return { ...d, assignments: { ...d.assignments, [routineKey]: { ...forRoutine, [dancer]: { ...(forRoutine[dancer] || {}), ...patch } } } };
      });
    },
    /** Freeze sizes: every dancer without a chosen size gets the current recommendation, marked "accepted". */
    lockSizes(routine, sizes) {
      setData(d => {
        const forRoutine = { ...(d.assignments[routine.title] || {}) };
        Object.entries(sizes).forEach(([dancer, size]) => {
          if (!forRoutine[dancer]?.size && size) forRoutine[dancer] = { ...(forRoutine[dancer] || {}), size, accepted: true };
        });
        return { ...d, assignments: { ...d.assignments, [routine.title]: forRoutine } };
      });
    },
    /** Clear every chosen/locked size so the costume follows the recommendations again. */
    resetSizes(routine, dancers = null) {
      setData(d => {
        const forRoutine = { ...(d.assignments[routine.title] || {}) };
        Object.keys(forRoutine).filter(x => !dancers || dancers.includes(x)).forEach(dancer => { forRoutine[dancer] = { ...forRoutine[dancer], size: '', accepted: false, sizeNote: '' }; });
        return { ...d, assignments: { ...d.assignments, [routine.title]: forRoutine } };
      });
    },
    setAllReceived(routine, received, dancers = null) {
      setData(d => {
        const forRoutine = { ...(d.assignments[routine.title] || {}) };
        (dancers || routine.students).forEach(s => { forRoutine[s] = { ...(forRoutine[s] || {}), received }; });
        return { ...d, assignments: { ...d.assignments, [routine.title]: forRoutine } };
      });
    },
    setMeasurements(dancer, patch) {
      // Remember when sizes were last measured (notes alone don't count), to flag stale measurements
      const stamp = Object.keys(patch).some(k => k !== 'notes') ? { measuredAt: new Date().toISOString() } : {};
      setData(d => ({ ...d, measurements: { ...d.measurements, [dancer]: { ...(d.measurements[dancer] || {}), ...patch, ...stamp } } }));
    },
    mergeMeasurements(byDancer) {
      setData(d => {
        const m = { ...d.measurements };
        const now = new Date().toISOString();
        Object.entries(byDancer).forEach(([dancer, vals]) => { m[dancer] = { ...(m[dancer] || {}), ...vals, measuredAt: now }; });
        return { ...d, measurements: m };
      });
    },
    saveChart(chart) {
      setData(d => {
        const exists = d.sizeCharts.some(c => c.id === chart.id);
        return { ...d, sizeCharts: exists ? d.sizeCharts.map(c => (c.id === chart.id ? chart : c)) : [...d.sizeCharts, chart] };
      });
    },
    deleteChart(id) {
      setData(d => ({ ...d, sizeCharts: d.sizeCharts.filter(c => c.id !== id) }));
    },
    /** Choose which costume version dancers wear: { dancer: versionId ('' = main) }. Clears sizes picked for another costume. */
    setVersions(routineTitle, byDancer) {
      setData(d => {
        const forRoutine = { ...(d.assignments[routineTitle] || {}) };
        Object.entries(byDancer).forEach(([dancer, version]) => {
          const cur = forRoutine[dancer] || {};
          if ((cur.version || '') === version) return;
          forRoutine[dancer] = { ...cur, version, size: '', accepted: false, sizeNote: '' };
        });
        return { ...d, assignments: { ...d.assignments, [routineTitle]: forRoutine } };
      });
    },
    setGender(dancer, gender) {
      setData(d => ({ ...d, dancerInfo: { ...(d.dancerInfo || {}), [dancer]: { ...(d.dancerInfo?.[dancer] || {}), gender } } }));
    },
    mergeGenders(byDancer) {
      setData(d => {
        const info = { ...(d.dancerInfo || {}) };
        Object.entries(byDancer).forEach(([dancer, gender]) => { if (gender) info[dancer] = { ...(info[dancer] || {}), gender }; });
        return { ...d, dancerInfo: info };
      });
    },
    updatePickup(key, patch) {
      setData(d => ({ ...d, pickups: { ...d.pickups, [key]: { ...(d.pickups[key] || {}), ...patch } } }));
    },
    updateSettings(patch) {
      setData(d => ({ ...d, settings: { ...d.settings, ...patch } }));
    },
  };

  // ── Staff view (hides all costs) ──────────────────────────────
  function toggleStaff() {
    if (!staff) {
      api.updateSettings({ staffMode: true });
      showToast('Staff view on — costs are hidden');
      return;
    }
    if (data.settings.pin) {
      const entered = window.prompt('Enter your PIN to show costs:');
      if (entered === null) return;
      if (entered !== data.settings.pin) { showToast('Incorrect PIN'); return; }
    }
    api.updateSettings({ staffMode: false });
    showToast('Owner view — costs visible');
  }

  function setPin() {
    const pin = window.prompt('Choose a PIN needed to leave Staff view (leave blank for no PIN):', '');
    if (pin === null) return;
    api.updateSettings({ pin: pin.trim() });
    showToast(pin.trim() ? 'PIN saved' : 'PIN removed');
  }

  // ── Backup / restore (costume data only lives in this browser) ─
  function backup() {
    const date = new Date().toISOString().slice(0, 10);
    const copy = staff ? { ...data, costumes: Object.fromEntries(Object.entries(data.costumes).map(([k, c]) => [k, { ...c, unitCost: '', extraCost: '' }])) } : data;
    downloadText(`costumes_backup_${date}.json`, JSON.stringify(copy, null, 2), 'application/json');
    showToast(staff ? 'Backup saved (costs left out in Staff view)' : 'Backup saved');
  }
  function restore(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (typeof parsed !== 'object' || !parsed.costumes) throw new Error('Not a costume backup file');
        if (!window.confirm('Replace all current costume data with this backup?')) return;
        const d = defaultCostumeData();
        setData({ ...d, ...parsed, settings: { ...d.settings, ...parsed.settings, staffMode: staff, pin: data.settings.pin } });
        showToast('Backup restored');
      } catch (err) {
        showToast(`Restore failed: ${err.message}`);
      }
    };
    reader.readAsText(file);
  }

  // ── Summary numbers ───────────────────────────────────────────
  const stats = useMemo(() => {
    let setUp = 0, ordered = 0, receivedRoutines = 0, cost = 0;
    for (const r of routines) {
      const st = costumeStatus(data, r);
      if (st.key !== 'none') setUp++;
      if (['ordered', 'partial', 'received'].includes(st.key)) ordered++;
      if (st.key === 'received') receivedRoutines++;
      cost += routineCost(data, r);
    }
    let bags = 0, picked = 0;
    for (const c of classes) for (const d of c.dancers) {
      bags++;
      if (data.pickups[bagKey(c.key, d)]?.pickedUp) picked++;
    }
    return { setUp, ordered, receivedRoutines, cost, bags, picked };
  }, [routines, classes, data]);

  if (routines.length === 0) {
    return (
      <div className="card list-empty">
        <p className="empty-heading">No classes yet</p>
        <p className="empty-sub">Import your Dance Studio Pro enrollment (Studio → Roster Import) or add routines first —<br />the costume tracker builds its class and dancer lists from them.</p>
      </div>
    );
  }

  const props = { routines, lineup, classes, data, api, staff, showName, showToast, sharedByTitle, profile };

  return (
    <div className="costumes-page">
      <div className="cos-stats">
        <Stat label="Costumes set up" value={`${stats.setUp} / ${routines.length}`} />
        <Stat label="Ordered" value={`${stats.ordered} / ${routines.length}`} />
        <Stat label="Fully received" value={`${stats.receivedRoutines} / ${routines.length}`} />
        <Stat label="Bags picked up" value={`${stats.picked} / ${stats.bags}`} />
        {!staff && <Stat label="My total cost" value={money(stats.cost)} accent />}
        <div className="cos-staff">
          <button className={`btn-staff ${staff ? 'on' : ''}`} onClick={toggleStaff}
            title={staff ? 'Costs are hidden. Click to show them.' : 'Hide all costs before showing this to staff'}>
            {staff ? '🔒 Staff view' : '👁 Owner view'}
          </button>
          {!staff && <button className="btn-link" onClick={setPin}>{data.settings.pin ? 'Change PIN' : 'Set PIN'}</button>}
          <button className="btn-sm" onClick={backup}>Back up</button>
          {!staff && <label className="btn-sm cos-file-btn">Restore<input type="file" accept=".json" onChange={restore} hidden /></label>}
        </div>
      </div>

      {sub === 'setup' && <CostumeSetup {...props} />}
      {sub === 'measurements' && <MeasurementsPanel {...props} />}
      {sub === 'charts' && <SizeChartsPanel {...props} />}
      {sub === 'orders' && <OrdersPanel {...props} />}
      {sub === 'labels' && <LabelsPanel {...props} />}
      {sub === 'pickup' && <PickupPanel {...props} />}
      {sub === 'dancers' && <DancerLookup {...props} />}
    </div>
  );
}

function Stat({ label, value, accent }) {
  return (
    <div className={`cos-stat ${accent ? 'accent' : ''}`}>
      <span className="cos-stat-value">{value}</span>
      <span className="cos-stat-label">{label}</span>
    </div>
  );
}
