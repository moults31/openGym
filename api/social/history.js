/* A shared routine's or schedule's change log, worked out on the server from the old and the new
 * object. The client turns ids into names; this module deliberately knows no exercise catalogue.
 *
 * Changes are structured and small:
 *   { k: 'name', from, to }                     a top-level field, `field` says which
 *   { k: 'add', ex, at } / { k: 'remove', ex, at }
 *   { k: 'replace', at, from, to }
 *   { k: 'move', ex, from, to }
 *   { k: 'field', ex, field, from, to }
 *   { k: 'day', day, from: [...], to: [...] }   a schedule's weekday
 * A client that does not know a key shows "changed something" rather than breaking. */
const MAX = 50;
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
const clone = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const TOP = new Set(['name', 'emoji', 'prog', 'why', 'excludeFromProgression']);
const SKIP = new Set(['id', 'ex', 'customEx', 'history', '_ts', '_f', '_u', 'shared', 'fav', 'folder', 'origin', '_by']);

function fields(before, after, exId = null, at = null) {
  const out = [];
  const keys = new Set([...Object.keys(isMap(before) ? before : {}), ...Object.keys(isMap(after) ? after : {})]);
  for (const k of keys) {
    if (SKIP.has(k) || (exId == null && !TOP.has(k))) continue;
    if (same(before?.[k], after?.[k])) continue;
    out.push({ k: 'field', ...(exId != null ? { ex: exId } : {}), ...(at != null ? { at } : {}), field: k, from: clone(before?.[k]), to: clone(after?.[k]) });
  }
  return out;
}

function idsOf(r) {
  return (Array.isArray(r?.ex) ? r.ex : []).map(e => (e && e.id != null ? String(e.id) : ''));
}

function occurrences(list) {
  const m = new Map();
  for (let i = 0; i < list.length; i++) {
    const id = list[i];
    if (!m.has(id)) m.set(id, []);
    m.get(id).push(i);
  }
  return m;
}

/** The structural changes between two routines, then the field changes on the entries that are
 *  still the same slot in the new one. Good enough for a human log; not a patch format. */
export function diffRoutine(before, after) {
  const out = [];
  for (const c of fields(before, after)) out.push({ k: c.field, from: c.from, to: c.to });
  const a = idsOf(before), b = idsOf(after);
  const sameList = a.length === b.length && a.every((id, i) => id === b[i]);
  if (!sameList) {
    const sortedA = [...a].sort();
    const sortedB = [...b].sort();
    const sameBag = sortedA.length === sortedB.length && sortedA.every((id, i) => id === sortedB[i]);
    if (sameBag) {
      const seen = new Set();
      for (let i = 0; i < b.length; i++) {
        const id = b[i];
        if (a[i] === id || seen.has(id)) continue;
        const from = a.indexOf(id);
        if (from >= 0) { out.push({ k: 'move', ex: id, from, to: i }); seen.add(id); }
      }
    } else {
      const max = Math.max(a.length, b.length);
      for (let i = 0; i < max; i++) {
        if (a[i] === b[i]) continue;
        if (a[i] == null) out.push({ k: 'add', ex: b[i], at: i });
        else if (b[i] == null) out.push({ k: 'remove', ex: a[i], at: i });
        else { out.push({ k: 'replace', at: i, from: a[i], to: b[i] }); }
      }
    }
  }
  // Fields of entries whose slot still holds the same exercise (moves aside: compare by the
  // exercise's new position and its old one when both ids occur once).
  const aPos = occurrences(a), bPos = occurrences(b);
  for (const [id, ats] of bPos) {
    const oldAts = aPos.get(id);
    if (!oldAts) continue;
    for (let n = 0; n < Math.min(ats.length, oldAts.length); n++) {
      const oldE = before.ex[oldAts[n]], newE = after.ex[ats[n]];
      if (!isMap(oldE) || !isMap(newE)) continue;
      for (const c of fields(oldE, newE, id, ats[n])) out.push(c);
    }
  }
  if (out.length > MAX) {
    const extra = out.length - MAX;
    out.length = MAX;
    out.push({ k: 'more', n: extra });
  }
  return out;
}

export function diffSchedule(before, after) {
  const out = [];
  if (!same(before?.name, after?.name)) out.push({ k: 'name', from: clone(before?.name), to: clone(after?.name) });
  for (let day = 0; day < 7; day++) {
    const a = [].concat(before?.week?.[day] || []);
    const b = [].concat(after?.week?.[day] || []);
    if (same(a, b)) continue;
    out.push({ k: 'day', day, from: a, to: b });
  }
  return out.slice(0, MAX);
}

/** Appends one entry, keeping the log bounded. */
export function pushHistory(list, entry, max = 100) {
  const next = Array.isArray(list) ? list.slice() : [];
  next.push(entry);
  return next.slice(-max);
}
