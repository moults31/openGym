/* The social mode's one document: DATA_DIR/social/state.json (docs/SOCIAL.md).
 *
 * One small file for the shared routines, the shared schedules and the pending workout shares.
 * It is the source of truth for the canonical objects; each member's profile carries a mirror of
 * the routines and a followed week, applied by the app. Writes are temp-then-rename with a .bak,
 * like org.json, so a host reset cannot leave a half-written file.
 *
 * `rev` moves once per mutation. The app polls it; a change to any object is one revision, not a
 * per-object revision. Each routine and schedule also carries its own `rev` for If-Match saves. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { atomicWrite } from '../durable.js';

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567'; // base32, no 0/1/8/9
const DAY = 86400000;
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);

/** `sr_…`, `sc_…`, `sw_…`: 16 base32 characters, the same shape as a library item id. */
export function newSocialId(prefix, rand = crypto.randomBytes) {
  const b = rand(16);
  let s = '';
  for (let i = 0; i < 16; i++) s += ID_ALPHABET[b[i] & 31];
  return prefix + s;
}

const empty = () => ({ v: 1, rev: 0, routines: [], schedules: [], shares: [] });

export function createSocialStore({ file, now = Date.now, cfg, log = console } = {}) {
  let doc = load();
  const dir = path.dirname(file);

  function fill(v) {
    if (!isMap(v)) return empty();
    const out = { v: 1, rev: Number.isInteger(v.rev) && v.rev >= 0 ? v.rev : 0, routines: [], schedules: [], shares: [] };
    for (const k of ['routines', 'schedules', 'shares']) if (Array.isArray(v[k])) out[k] = v[k].filter(isMap);
    return out;
  }

  function load() {
    if (!file) return empty();
    let raw;
    try { raw = fs.readFileSync(file, 'utf8'); }
    catch (e) { if (e.code === 'ENOENT') return empty(); throw e; }
    try { return fill(JSON.parse(raw)); }
    catch (err) {
      try { fs.copyFileSync(file, `${file}.unreadable-${now()}`); } catch { /* the original stays */ }
      log.error('social state cannot be read (' + err.message + '); trying the .bak copy');
      try { return fill(JSON.parse(fs.readFileSync(file + '.bak', 'utf8'))); }
      catch { log.error('social state: no readable .bak either; starting empty'); return empty(); }
    }
  }

  function save() {
    if (!file) return;
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const text = JSON.stringify(doc);
    atomicWrite(file, text, 0o600);
    try { atomicWrite(file + '.bak', text, 0o600); } catch (e) { log.error('social state .bak could not be written', e.message); }
  }

  /** Every change goes through here. A throw leaves the in-memory copy as it was, and the revision
   *  moves only when the document actually changed. */
  function mutate(fn) {
    const before = JSON.stringify(doc);
    try {
      const out = fn(doc);
      if (JSON.stringify(doc) !== before) {
        doc.rev = (Number(doc.rev) || 0) + 1;
        save();
      }
      return out;
    } catch (e) {
      doc = JSON.parse(before);
      throw e;
    }
  }

  /** Drops old pending shares and enforces the caps. Called on reads that could create work and
   *  after a share. Returns whether anything changed. */
  function prune() {
    const t = now();
    let changed = false;
    const keep = doc.shares.filter(s => !(Number(s.createdAt) > 0 && Number(s.createdAt) < t - (cfg?.shareDays || 30) * DAY));
    if (keep.length !== doc.shares.length) { doc.shares = keep; changed = true; }
    if (doc.shares.length > (cfg?.maxShares || 200)) { doc.shares = doc.shares.slice(-(cfg?.maxShares || 200)); changed = true; }
    if (doc.routines.length > (cfg?.maxRoutines || 50)) { doc.routines = doc.routines.slice(-(cfg?.maxRoutines || 50)); changed = true; }
    if (doc.schedules.length > (cfg?.maxSchedules || 10)) { doc.schedules = doc.schedules.slice(-(cfg?.maxSchedules || 10)); changed = true; }
    return changed;
  }

  /** Removes a person from every social object. Called by removeAccount(). */
  function removeUser(uid) {
    return mutate(d => {
      const mine = d.routines.filter(r => (r.members || []).includes(uid));
      const removedRoutineIds = new Set();
      // Routines: transfer ownership, or drop the object when nobody is left. History keeps the
      // person's id but loses the name, the same choice share-log.js makes.
      d.routines = d.routines.filter(r => {
        if (!Array.isArray(r.members) || !r.members.includes(uid)) return true;
        r.members = r.members.filter(x => x !== uid);
        if (r.createdBy === uid) r.createdBy = r.members[0] || null;
        if (!r.members.length) { removedRoutineIds.add(r.id); return false; }
        return true;
      });
      d.schedules = d.schedules.filter(s => {
        if (!Array.isArray(s.members) || !s.members.includes(uid)) return true;
        s.members = s.members.filter(x => x !== uid);
        if (s.createdBy === uid) s.createdBy = s.members[0] || null;
        return s.members.length > 0;
      });
      // The person may have left (or been removed from) an object long before the account was
      // deleted; their name still rides in that object's history. Clear every history entry, not
      // only the objects they are still a member of.
      for (const r of d.routines) for (const h of Array.isArray(r.history) ? r.history : []) if (h.by?.id === uid) h.by = { id: uid, name: '' };
      for (const s of d.schedules) for (const h of Array.isArray(s.history) ? s.history : []) if (h.by?.id === uid) h.by = { id: uid, name: '' };
      // A routine that went away takes its days out of every schedule.
      if (removedRoutineIds.size) {
        for (const s of d.schedules) {
          let touched = false;
          for (const [day, ids] of Object.entries(isMap(s.week) ? s.week : {})) {
            const next = [].concat(ids || []).filter(id => !removedRoutineIds.has(id));
            if (next.length === [].concat(ids || []).length) continue;
            touched = true;
            if (next.length) s.week[day] = next; else delete s.week[day];
          }
          if (touched) {
            s.rev = (Number(s.rev) || 0) + 1;
            s.updatedAt = now();
            (s.history || (s.history = [])).push({ rev: s.rev, by: { id: uid, name: '' }, at: now(), changes: [{ k: 'routine-removed' }] });
          }
        }
      }
      d.shares = d.shares.filter(s => s.to !== uid && s.from?.id !== uid);
      return { routines: mine.length, removed: removedRoutineIds.size };
    });
  }

  return {
    get: () => doc,
    mutate,
    save,
    removeUser,
    prune,
    /** Drop old shares / enforce caps without writing when nothing changed. */
    tidy() {
      const before = JSON.stringify(doc);
      if (!prune()) return false;
      if (JSON.stringify(doc) === before) return false;
      doc.rev = (Number(doc.rev) || 0) + 1;
      save();
      return true;
    },
    file,
  };
}
