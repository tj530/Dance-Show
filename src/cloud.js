import {
  doc, getDoc, setDoc, deleteDoc, collection, query, where, onSnapshot,
  writeBatch, serverTimestamp, getDocs,
} from 'firebase/firestore';
import { db, createLoginWithoutSwitching } from './firebase';

/*
 * Firestore layout
 *   meta/bootstrap            — exists once the first (owner) admin account has been created
 *   users/{uid}               — { name, email, role: 'admin'|'staff', classes: [classKey] }
 *   adminData/{name}          — owner-only app data (routines, lineup, settings, costume costs …) as JSON
 *   classes/{id}              — { name, routines: [routineTitle] }   published by the admin for staff
 *   costumes/{id}             — shared costume info staff can edit (no costs!)
 *   costumePhotos/{id}        — { classKey, data: 'data:image/jpeg;base64,…' }  one per costume
 * Who may read/write what is enforced in firestore.rules.
 */

/** Stable Firestore-safe id from any text (routine/class titles can contain "/" etc). */
export function idFor(text) {
  let h = 5381;
  for (const ch of String(text)) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0;
  const base = String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  return `${base || 'x'}-${h.toString(36)}`;
}

// Live listeners stop if access is refused (e.g. a class was just unassigned) — log instead of throwing
const onListenError = what => err => console.warn(`Live updates for ${what} stopped:`, err.code || err.message);

const chunks = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

// ── Accounts ────────────────────────────────────────────────────

export async function getProfile(uid) {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? { uid, ...snap.data() } : null;
}

export async function adminExists() {
  const snap = await getDoc(doc(db, 'meta', 'bootstrap'));
  return snap.exists();
}

/** Make the signed-in user the studio owner. Only works once (enforced by the rules). */
export async function bootstrapAdmin(uid, name, email) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid), { name, email, role: 'admin', classes: [] });
  batch.set(doc(db, 'meta', 'bootstrap'), { adminUid: uid, createdAt: serverTimestamp() });
  await batch.commit();
}

export function subscribeUsers(cb) {
  return onSnapshot(collection(db, 'users'), snap => {
    cb(snap.docs.map(d => ({ uid: d.id, ...d.data() })));
  }, onListenError('users'));
}

export async function createStaff({ name, email, password, classes }) {
  const uid = await createLoginWithoutSwitching(email, password);
  await setDoc(doc(db, 'users', uid), { name, email, role: 'staff', classes });
  return uid;
}

export function updateStaff(uid, patch) {
  return setDoc(doc(db, 'users', uid), patch, { merge: true });
}

/** Removing the profile removes all access (the login itself stays but can see nothing). */
export function removeStaff(uid) {
  return deleteDoc(doc(db, 'users', uid));
}

// ── Owner-only data ─────────────────────────────────────────────

export const ADMIN_DOCS = ['routines', 'lineup', 'settings', 'costumeData'];

export async function loadAdminData() {
  const out = {};
  await Promise.all(ADMIN_DOCS.map(async name => {
    const snap = await getDoc(doc(db, 'adminData', name));
    out[name] = snap.exists() ? JSON.parse(snap.data().json) : undefined;
  }));
  return out;
}

export function saveAdminDoc(name, value) {
  return setDoc(doc(db, 'adminData', name), { json: JSON.stringify(value), updatedAt: serverTimestamp() });
}

// ── Classes published to staff ──────────────────────────────────

/** Mirror the admin's class list (from routines) so staff can pick a class. */
export async function syncClasses(classes) {
  const existing = await getDocs(collection(db, 'classes'));
  const want = new Map(classes.map(c => [idFor(c.key), { name: c.key, routines: c.routines.map(r => r.title) }]));
  const batch = writeBatch(db);
  let changes = 0;
  existing.docs.forEach(d => {
    if (!want.has(d.id)) { batch.delete(d.ref); changes++; return; }
    const w = want.get(d.id);
    const cur = d.data();
    if (cur.name === w.name && JSON.stringify(cur.routines) === JSON.stringify(w.routines)) want.delete(d.id);
  });
  want.forEach((v, id) => { batch.set(doc(db, 'classes', id), v); changes++; });
  if (changes) await batch.commit();
}

/** Classes visible to this user. classKeys = null means all (admin). */
export function subscribeClasses(classKeys, cb) {
  if (classKeys === null) {
    return onSnapshot(collection(db, 'classes'), s => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))), onListenError('classes'));
  }
  return subscribeChunked('classes', 'name', classKeys, cb);
}

// ── Shared costumes ─────────────────────────────────────────────

/** Fields staff and admin both see and edit. Costs never go here. */
export const SHARED_COSTUME_FIELDS = ['name', 'vendor', 'tightsNeeded', 'tightsColor', 'tightsStyle'];

/** Accessory photos are stored next to the costume photo, one document each. */
export function accessoryPhotoId(costumeId, accessoryId) {
  return `${costumeId}--acc-${accessoryId}`;
}

export function subscribeCostumes(classKeys, cb) {
  if (classKeys === null) {
    return onSnapshot(collection(db, 'costumes'), s => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))), onListenError('costumes'));
  }
  return subscribeChunked('costumes', 'classKey', classKeys, cb);
}

/** Firestore "in" queries take at most 30 values, so split and merge. */
function subscribeChunked(coll, field, values, cb) {
  if (values.length === 0) { cb([]); return () => {}; }
  const parts = chunks(values, 30);
  const results = parts.map(() => []);
  const unsubs = parts.map((part, i) => onSnapshot(query(collection(db, coll), where(field, 'in', part)), s => {
    results[i] = s.docs.map(d => ({ id: d.id, ...d.data() }));
    cb(results.flat());
  }, onListenError(coll)));
  return () => unsubs.forEach(u => u());
}

/**
 * A routine's main costume id comes from its title. Extra versions (when dancers in one
 * number wear different costumes, e.g. girls and boys) add their version id.
 */
export function costumeIdFor(routineTitle, versionId = '') {
  return idFor(versionId ? `${routineTitle}::${versionId}` : routineTitle);
}

/** A short random id for a new costume version. */
export function newVersionId() {
  return Math.random().toString(36).slice(2, 8);
}

/**
 * Create or update the shared costume for a routine.
 * photo: data URL to set, null to remove, undefined to leave unchanged.
 * accessories: [{ id, name, photo (same meaning as above), hadPhoto }] — the full new list.
 * removedAccessories: [{ id, hasPhoto }] that were deleted, so their photos are cleaned up.
 * (We don't read the doc first: staff aren't allowed to read a costume that doesn't exist yet.)
 */
export async function saveCostume({ classKey, routineTitle, versionId = '', versionLabel = '', fields, photo, user, isNew, accessories, removedAccessories = [] }) {
  const id = costumeIdFor(routineTitle, versionId);
  const ref = doc(db, 'costumes', id);
  const clean = {};
  SHARED_COSTUME_FIELDS.forEach(k => { if (k in fields) clean[k] = fields[k] ?? ''; });
  const base = isNew
    ? { name: '', vendor: '', createdBy: user.uid, createdByName: user.name, createdAt: serverTimestamp() }
    : {};
  const photoPatch = photo === undefined ? {} : { hasPhoto: Boolean(photo) };

  let accPatch = {};
  if (accessories) {
    for (const a of accessories) {
      const pid = accessoryPhotoId(id, a.id);
      if (a.photo) { await setDoc(doc(db, 'costumePhotos', pid), { classKey, data: a.photo }); photoCache.set(pid, a.photo); }
      if (a.photo === null) { await deleteDoc(doc(db, 'costumePhotos', pid)).catch(() => {}); photoCache.delete(pid); }
    }
    accPatch = {
      accessories: accessories.map(a => ({
        id: a.id,
        name: String(a.name || '').trim().slice(0, 100),
        hasPhoto: a.photo === undefined ? Boolean(a.hadPhoto) : Boolean(a.photo),
      })),
    };
  }

  if (photo) { await setDoc(doc(db, 'costumePhotos', id), { classKey, data: photo }); photoCache.set(id, photo); }
  await setDoc(ref, {
    ...base, ...clean, ...photoPatch, ...accPatch, classKey, routineTitle,
    versionId, versionLabel: String(versionLabel || '').trim().slice(0, 60),
    updatedBy: user.uid, updatedByName: user.name, updatedAt: serverTimestamp(),
  }, { merge: true });
  if (photo === null) { await deleteDoc(doc(db, 'costumePhotos', id)).catch(() => {}); photoCache.delete(id); }
  for (const a of removedAccessories) {
    if (a.hasPhoto) await deleteDoc(doc(db, 'costumePhotos', accessoryPhotoId(id, a.id))).catch(() => {});
  }
  return id;
}

/** Delete a costume, its photo and its accessory photos. */
export async function deleteCostume(id, accessories = []) {
  for (const a of accessories) {
    if (a.hasPhoto) await deleteDoc(doc(db, 'costumePhotos', accessoryPhotoId(id, a.id))).catch(() => {});
  }
  await deleteDoc(doc(db, 'costumePhotos', id)).catch(() => {});
  await deleteDoc(doc(db, 'costumes', id));
}

const photoCache = new Map();
export async function getPhoto(id) {
  if (photoCache.has(id)) return photoCache.get(id);
  const snap = await getDoc(doc(db, 'costumePhotos', id));
  const data = snap.exists() ? snap.data().data : null;
  photoCache.set(id, data);
  return data;
}
export function forgetPhoto(id) { photoCache.delete(id); }

// ── Photos ──────────────────────────────────────────────────────

/**
 * Shrink a photo in the browser so it fits in a Firestore document (max ~1 MB).
 * Returns a JPEG data URL, usually 100–300 KB.
 */
export function compressImage(file, maxSide = 1200) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let side = maxSide;
      for (let attempt = 0; attempt < 6; attempt++) {
        const scale = Math.min(1, side / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL('image/jpeg', 0.72);
        if (data.length < 700_000) { resolve(data); return; }
        side = Math.round(side * 0.75);
      }
      reject(new Error('Photo is too large even after shrinking.'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file could not be read as an image.')); };
    img.src = url;
  });
}
