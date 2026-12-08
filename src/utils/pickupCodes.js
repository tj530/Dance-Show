import QRCode from 'qrcode';

// Garment bag QR codes. Each bag gets a short code (a fingerprint of its class and
// dancer), so the code printed on the bag doesn't spell out the child's name.
// Scanning it — with the Pickup scanner or a phone's own camera — opens Pickup for that bag.

function fnv(str, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(36).padStart(7, '0');
}

/** Short, stable code for a bag key ("Class::Dancer"). */
export function bagCode(key) {
  return fnv(key, 2166136261) + fnv(key, 0x9e3779b9);
}

/** The link a bag's QR code holds. */
export function scanUrl(code, origin = window.location.origin) {
  return `${origin}/#/costumes/pickup?bag=${code}`;
}

/** Pull the bag code out of a scanned QR (the full link, or just the code). */
export function codeFromScan(text) {
  const m = String(text).match(/[?&]bag=([a-z0-9]+)/i);
  if (m) return m[1].toLowerCase();
  return /^[a-z0-9]{10,16}$/i.test(text.trim()) ? text.trim().toLowerCase() : null;
}

/** QR code as an SVG string (black squares, no background) for printing on labels. */
export function qrSvg(text) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const n = modules.size, q = 2, size = n + q * 2;
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) if (modules.get(r, c)) d += `M${c + q} ${r + q}h1v1h-1z`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
