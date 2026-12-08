// localStorage persistence for the Costumes feature.
// All costume data lives under one key so it can be backed up / restored / reset as a unit.
const COSTUMES_KEY = 'dance_costumes';

/**
 * Shape of the stored costume data.
 *
 * measurements: { [dancerName]: { girth, chest, waist, hips, height, inseam, notes } }  — inches, as entered
 * sizeCharts:   [{ id, name, vendor, fields: string[], rows: [{ size, [field]: '22-23.5' }] }]
 * costumes:     { [routineTitle]: { name, vendor, chartId, styleNumber, color, accessories, notes,
 *                                unitCost, extraCost, status, orderNumber, orderDate } }
 * assignments:  { [routineTitle]: { [dancerName]: { size, received } } }   size '' = use recommended
 * pickups:      { [bagKey]: { pickedUp, by, date } }                     bagKey = classKey::dancer
 * settings:     { staffMode, pin, labelTemplate }
 */
export function defaultCostumeData() {
  return {
    measurements: {},
    sizeCharts: [],
    costumes: {},
    assignments: {},
    pickups: {},
    dancerInfo: {},   // dancer name → { gender: 'F' | 'M' | '' }
    settings: { staffMode: false, pin: '', labelTemplate: '5163' },
  };
}

export function loadCostumeData() {
  try {
    const stored = JSON.parse(localStorage.getItem(COSTUMES_KEY));
    if (!stored) return defaultCostumeData();
    // Merge with defaults so data saved by an older version still has every section
    const d = defaultCostumeData();
    return { ...d, ...stored, settings: { ...d.settings, ...(stored.settings || {}) } };
  } catch {
    return defaultCostumeData();
  }
}

export function saveCostumeData(data) {
  localStorage.setItem(COSTUMES_KEY, JSON.stringify(data));
}
