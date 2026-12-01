/**
 * Built-in vendor size charts — added from the charts the studio sends.
 * Each entry appears under "Add from vendor library" on the Size Charts tab.
 *
 * Shape: { libraryId, vendor, name, fields: ['girth','chest',…], fitType?, rows: [{ size, girth: '40-43', … }] }
 * Cells are inches as "min-max" (or just the upper limit). Keep rows smallest → largest.
 */
export const VENDOR_CHARTS = [];
