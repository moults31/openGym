/* Validation for the social routes. The canonical objects are small and the people on the
 * instance are trusted with each other's training, but nothing a client sends is trusted to be
 * well-formed: every routine is cleaned by the same code a trainer's assigned routine goes
 * through, every schedule day is checked against the routine list, and a shared workout is
 * rebuilt from a whitelist so notes, photos and other profile data never travel by accident. */
import { routineCopy, customCopy } from '../trainers/ops.js';

export class SocialError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const bad = (code, msg) => new SocialError(400, code, msg);
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, '').trim().slice(0, n) : '');
const finite = (v, lo, hi) => Number.isFinite(+v) && +v >= lo && +v <= hi;
const idOk = v => typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,80}$/.test(v);
const bool = v => v === true || v === false;
const oneOf = (v, list) => (typeof v === 'string' && list.includes(v) ? v : null);
const num = (v, lo, hi, places = 0) => (v != null && finite(v, lo, hi) ? Math.round(+v * 10 ** places) / 10 ** places : null);

// The extra shape a set can carry: a warm-up phase, a drop or rest-pause set, and distance.
// `isWarmupRow` reads phase/warmup, so dropping them would make a warm-up count as a work set
// in the recipient's PR and volume maths.
function cleanDrops(raw) {
  if (!Array.isArray(raw)) return null;
  const out = raw.slice(0, 20).map(d => {
    if (!isMap(d)) return null;
    const w = num(d.w, 0, 2000, 3), r = num(d.r, 0, 1000);
    return w == null && r == null ? null : { ...(w != null ? { w } : {}), ...(r != null ? { r } : {}) };
  }).filter(Boolean);
  return out.length ? out : null;
}
function cleanClusters(raw) {
  if (!Array.isArray(raw)) return null;
  const out = raw.slice(0, 20).map(c => {
    if (!isMap(c)) return null;
    const r = num(c.r, 0, 1000), restSec = num(c.restSec, 0, 3600);
    return r == null && restSec == null ? null : { ...(r != null ? { r } : {}), ...(restSec != null ? { restSec } : {}) };
  }).filter(Boolean);
  return out.length ? out : null;
}
function cleanSetExtras(raw, out) {
  if (raw.phase === 'warmup' || raw.phase === 'work') out.phase = raw.phase;
  if (bool(raw.warmup)) out.warmup = raw.warmup;
  if (raw.type === 'dropset' || raw.type === 'restpause') out.type = raw.type;
  const drops = cleanDrops(raw.drops); if (drops) out.drops = drops;
  const clusters = cleanClusters(raw.clusters); if (clusters) out.clusters = clusters;
  if (raw.m != null) { const m = num(raw.m, 0, 100000, 1); if (m != null) out.m = m; }
  if (raw.km != null) { const km = num(raw.km, 0, 1000, 2); if (km != null) out.km = km; }
  if (raw.incline != null) { const v = num(raw.incline, -100, 100, 1); if (v != null) out.incline = v; }
  if (raw.level != null) { const v = num(raw.level, 0, 100, 1); if (v != null) out.level = v; }
  return out;
}

/** A workout target reduced to the fields the history and the share sheet need. No arbitrary keys
 *  from the sender ride through. */
function cleanTarget(raw) {
  if (!isMap(raw)) return null;
  const out = {};
  const mode = oneOf(raw.mode, ['reps', 'time', 'cardio', 'distance']); if (mode) out.mode = mode;
  for (const [k, lo, hi, p] of [['sets', 1, 20, 0], ['reps', 0, 100, 0], ['repsMin', 0, 100, 0], ['repsMax', 0, 100, 0], ['sec', 0, 3600, 0], ['min', 0, 1440, 1], ['speed', 0, 100, 2], ['m', 0, 100000, 1], ['weight', 0, 2000, 3], ['inc', 0, 100, 3], ['warmupSets', 0, 10, 0], ['topW', 0, 2000, 3]]) {
    const v = num(raw[k], lo, hi, p); if (v != null) out[k] = v;
  }
  for (const k of ['bodyweight', 'assisted', 'perSide', 'side']) if (bool(raw[k])) out[k] = raw[k];
  for (const k of ['dbLoad', 'loadKind', 'prog']) if (typeof raw[k] === 'string' && raw[k].length <= 30) out[k] = raw[k];
  return Object.keys(out).length ? out : null;
}
export const socialIdOk = v => typeof v === 'string' && /^(sr|sc|sw)_[a-z2-7]{16}$/.test(v);

/** A routine payload as the server keeps it: kg weights, no personal fields, no media, no notes
 *  on a copied workout. `fav` and `folder` are personal and stay in the member's mirror. */
export function cleanRoutinePayload(raw) {
  if (!isMap(raw)) throw bad('bad-routine', 'a routine must be an object');
  let r;
  try { r = routineCopy(raw); }
  catch (e) { throw new SocialError(e.status || 400, e.code || 'bad-routine', e.message || 'that routine is not valid'); }
  if (!Array.isArray(r.ex) || !r.ex.length) throw bad('empty-routine', 'a routine needs at least one exercise');
  const out = {
    ...r,
    name: text(r.name, 80) || 'Routine',
    ex: r.ex.map(e => {
      const keep = { ...e, id: e.id };
      for (const k of ['_ts', '_f', '_u', '_by', 'origin', 'shared', 'fav', 'folder']) delete keep[k];
      return keep;
    }),
  };
  delete out.id; delete out._ts; delete out._f; delete out._u; delete out._by; delete out.origin; delete out.shared; delete out.fav; delete out.folder;
  // Custom exercises the routine needs. The app resolves an ex id through S.customEx, so the
  // definitions have to travel with the routine, exactly as a trainer-assigned routine does.
  const refs = new Set(out.ex.map(e => String(e.id)));
  const custom = [];
  if (Array.isArray(raw.customEx)) {
    if (raw.customEx.length > 50) throw bad('too-many-custom', 'at most 50 custom exercises');
    for (const c of raw.customEx) {
      if (!isMap(c) || !idOk(c.id)) throw bad('bad-custom', 'every custom exercise needs an id');
      if (!refs.has(String(c.id))) continue;
      if (!text(c.n ?? c.name, 100)) throw bad('bad-custom', 'a custom exercise needs a name');
      const copy = customCopy(c);
      delete copy._ts; delete copy._f; delete copy._u; delete copy._by; delete copy.origin; delete copy.shared;
      copy.n = text(copy.n ?? copy.name, 100);
      custom.push(copy);
    }
  }
  if (custom.length) out.customEx = custom;
  else delete out.customEx;
  if (JSON.stringify(out).length > 100000) throw bad('routine-too-big', 'that routine is too big');
  return out;
}

/** A weekday map of shared routine ids. `0` is Sunday, the state's own order. */
export function cleanWeek(raw) {
  if (raw == null) return {};
  if (!isMap(raw)) throw bad('bad-week', 'the week must be an object');
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    const day = Number(k);
    if (!Number.isInteger(day) || day < 0 || day > 6) throw bad('bad-day', 'day is 0 (Sunday) to 6');
    const list = [].concat(v == null ? [] : v);
    if (list.length > 4) throw bad('too-many-routines', 'a day holds at most four routines');
    const ids = [];
    for (const id of list) {
      if (!socialIdOk(id)) throw bad('bad-routine-id', 'not a shared routine id');
      if (!ids.includes(id)) ids.push(id);
    }
    if (ids.length) out[day] = ids;
  }
  return out;
}

/** The routine ids a schedule names, each once. */
export const weekIds = week => [...new Set(Object.values(isMap(week) ? week : {}).flatMap(v => [].concat(v || [])))];

export function cleanName(v) { return text(v, 80); }

export function cleanMembers(raw, creatorId, userById, cfg) {
  if (!Array.isArray(raw)) throw bad('bad-members', 'members must be a list');
  const ids = [];
  for (const id of [creatorId, ...raw]) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw bad('bad-member', 'bad account id');
    if (ids.includes(id)) continue;
    const u = userById(id);
    if (!u || u.disabled) throw bad('bad-member', 'no such active account');
    ids.push(id);
  }
  if (ids.length > (cfg?.maxMembers || 20)) throw bad('too-many-members', 'too many people');
  return ids;
}

function cleanSide(raw) {
  if (!isMap(raw)) return null;
  const out = {};
  if (raw.w != null && finite(raw.w, 0, 2000)) out.w = Math.round(+raw.w * 1000) / 1000;
  if (raw.r != null && finite(raw.r, 0, 1000)) out.r = Math.round(+raw.r);
  if (raw.sec != null && finite(raw.sec, 0, 3600)) out.sec = Math.round(+raw.sec);
  if (raw.done != null) out.done = !!raw.done;
  if (raw.rir != null && finite(raw.rir, 0, 10)) out.rir = Math.round(+raw.rir * 10) / 10;
  return cleanSetExtras(raw, out);
}

function cleanSet(raw) {
  if (!isMap(raw)) return null;
  const out = {};
  if (raw.w != null && finite(raw.w, 0, 2000)) out.w = Math.round(+raw.w * 1000) / 1000;
  if (raw.r != null && finite(raw.r, 0, 1000)) out.r = Math.round(+raw.r);
  if (raw.sec != null && finite(raw.sec, 0, 3600)) out.sec = Math.round(+raw.sec);
  if (raw.min != null && finite(raw.min, 0, 1440)) out.min = Math.round(+raw.min * 10) / 10;
  if (raw.speed != null && finite(raw.speed, 0, 100)) out.speed = Math.round(+raw.speed * 100) / 100;
  if (raw.done != null) out.done = !!raw.done;
  if (raw.rir != null && finite(raw.rir, 0, 10)) out.rir = Math.round(+raw.rir * 10) / 10;
  if (isMap(raw.sides)) {
    const L = cleanSide(raw.sides.L); const R = cleanSide(raw.sides.R);
    if (L || R) out.sides = { ...(L ? { L } : {}), ...(R ? { R } : {}) };
  }
  return cleanSetExtras(raw, out);
}

/** A finished workout as it travels to somebody else's history. Weights stay in the sender's
 *  unit; the client converts them. No photos, notes, body weight or measurements. */
export function cleanSharedWorkout(w, senderUnit) {
  if (!isMap(w) || typeof w.d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(w.d)) throw bad('bad-workout', 'that workout has no date');
  const entries = (Array.isArray(w.entries) ? w.entries : []).slice(0, 40).map(e => {
    if (!isMap(e) || !idOk(e.id)) throw bad('bad-workout', 'every exercise needs an id');
    const sets = (Array.isArray(e.sets) ? e.sets : []).slice(0, 50).map(cleanSet).filter(Boolean);
    if (!sets.length) return null;
    const target = cleanTarget(e.target);
    return { id: e.id, ...(target ? { target } : {}), sets };
  }).filter(Boolean);
  if (!entries.length) throw bad('empty-workout', 'that workout has nothing to share');
  const start = finite(w.start, 1, 9e15) ? Math.floor(+w.start) : Date.parse(w.d + 'T12:00:00Z');
  const end = finite(w.end, start, 9e15) ? Math.floor(+w.end) : start;
  const out = {
    d: w.d,
    name: text(w.name, 80) || 'Workout',
    start,
    end,
    entries,
    ...(typeof w.routineId === 'string' ? { routineId: w.routineId.slice(0, 80) } : {}),
    ...(Array.isArray(w.routineIds) ? { routineIds: w.routineIds.filter(x => typeof x === 'string').slice(0, 8) } : {}),
    unit: senderUnit === 'lb' ? 'lb' : 'kg',
  };
  if (JSON.stringify(out).length > 120000) throw bad('workout-too-big', 'that workout is too big');
  return out;
}

/** The custom exercise definitions a shared workout's entries need, copied from the sender. */
export function customForWorkout(S, workout) {
  const refs = new Set((workout.entries || []).map(e => String(e.id)));
  const out = [];
  for (const c of Array.isArray(S?.customEx) ? S.customEx : []) {
    if (out.length >= 50) break;
    if (!c || !refs.has(String(c.id)) || !idOk(c.id)) continue;
    const copy = customCopy(c);
    delete copy._ts; delete copy._f; delete copy._u; delete copy._by; delete copy.origin; delete copy.shared;
    copy.n = text(copy.n ?? copy.name, 100);
    if (copy.n) out.push(copy);
  }
  return out;
}

/** One of the sender's own workouts, found by id, or null. */
export function workoutById(S, id) {
  return (Array.isArray(S?.workouts) ? S.workouts : []).find(w => w && String(w.id) === String(id)) || null;
}

export function cleanTargets(raw, senderId, userById, cfg) {
  if (raw == null) return null;
  if (!Array.isArray(raw)) throw bad('bad-targets', 'people must be a list');
  const ids = [];
  for (const id of raw) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw bad('bad-target', 'bad account id');
    if (id === senderId || ids.includes(id)) continue;
    const u = userById(id);
    if (!u || u.disabled) throw bad('bad-target', 'no such active account');
    ids.push(id);
  }
  if (ids.length > (cfg?.maxMembers || 20)) throw bad('too-many-targets', 'too many people');
  return ids;
}
