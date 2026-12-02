// The bridge between the server's canonical social objects and this profile (docs/SOCIAL.md).
//
// A shared routine lives once on the server; each member's S.routines carries a mirror with the
// same id and `shared: { id, rev }`. That keeps Plan, Home, the calendar feed, the watch and the
// schedule reading the one array they already know. The server's payload is in kilograms; a
// mirror is in the member's own unit, converted here.
//
// A followed schedule is applied, not resolved: `S.week` stays the one schedule every reader
// uses, and S.socialSchedule remembers which entries belonged to the shared schedule so the next
// change can take exactly those out again and leave the member's own routines alone.
import { uid } from './format.js'
import { convertExact, convertStep, mapTargetWeights } from './units.js'

const clone = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)))
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])
const mediaKey = /^(?:.*)(?:photo|video|media|img|image|gif|sound|audio)$/i

export const sharedIdOf = r => (r?.shared && typeof r.shared.id === 'string' ? r.shared.id : null)
export const sharedRevOf = r => Number(r?.shared?.rev) || 0
export const isMirror = r => !!sharedIdOf(r)

/** A routine payload converted between units, weights exactly (a lb value comes home as typed). */
export function convertRoutine(routine, from, to) {
  const out = clone(routine) || {}
  if (from === to) return out
  const c = (v, prev) => (v == null ? prev : convertExact(v, from, to))
  const cInc = (v, prev) => (v == null ? prev : convertStep(v, from, to))
  out.ex = list(out.ex).map(e => (isMap(e) ? mapTargetWeights(e, c, e, cInc) : e))
  return out
}

/** The payload sent to the server: shared fields only, kg weights, and the custom definitions
 *  this routine's entries need. `fav`/`folder` are personal and never travel. */
export function payloadForRoutine(routine, S) {
  const out = clone(routine) || {}
  for (const k of ['id', '_ts', '_f', '_u', '_by', 'origin', 'shared', 'fav', 'folder', 'customEx']) delete out[k]
  out.ex = list(out.ex).map(e => {
    const x = { ...e }
    for (const k of ['_ts', '_f', '_u', '_by', 'origin', 'shared', 'fav', 'folder']) delete x[k]
    return x
  })
  const refs = new Set(out.ex.map(e => String(e?.id)))
  const customs = list(S?.customEx).filter(c => c && refs.has(String(c.id))).map(c => {
    const x = clone(c)
    for (const k of ['_ts', '_f', '_u', '_by', 'origin', 'shared']) delete x[k]
    if (x.n == null && x.name != null) x.n = x.name
    for (const k of Object.keys(x)) if (mediaKey.test(k)) delete x[k]
    return x
  })
  if (customs.length) out.customEx = customs
  return convertRoutine(out, S?.unit === 'lb' ? 'lb' : 'kg', 'kg')
}

/** The mirror for a canonical routine, in this profile's unit, preserving personal fav/folder. */
export function mirrorOf(remote, S, existing) {
  const payload = convertRoutine(remote.payload, 'kg', S?.unit === 'lb' ? 'lb' : 'kg')
  return {
    ...payload,
    id: remote.id,
    shared: { id: remote.id, rev: Number(remote.rev) || 1 },
    ...(existing?.fav ? { fav: existing.fav } : {}),
    ...(existing?.folder ? { folder: existing.folder } : {}),
    _ts: Number(remote.updatedAt) || Date.now(),
  }
}

/** Adds any custom exercise definitions a shared routine carries that this profile lacks. */
function addCustoms(S, remote, now) {
  for (const c of list(remote?.payload?.customEx)) {
    if (!c || typeof c.id !== 'string' || list(S.customEx).some(x => x && x.id === c.id)) continue
    S.customEx = list(S.customEx)
    S.customEx.push({ ...clone(c), origin: { kind: 'social', id: remote.id, by: remote.createdBy?.name || '', at: now } })
  }
}

/** Every reader of a plan points at `oldId`: move them all to `newId` when a mirror becomes the
 *  member's own copy. Past workouts keep the id they were logged with (their name is a snapshot),
 *  and a followed schedule keeps the shared id in its `days` so it can still be removed later. */
export function replaceRoutineId(S, oldId, newId) {
  if (!oldId || !newId || oldId === newId) return
  for (const r of list(S.routines)) if (r?.id === oldId) r.id = newId
  for (const [d, v] of Object.entries(isMap(S.week) ? S.week : {})) {
    if (!list(v).includes(oldId)) continue
    S.week[d] = list(v).map(x => (x === oldId ? newId : x))
  }
  for (const [iso, id] of Object.entries(isMap(S.dayPlan) ? S.dayPlan : {})) if (id === oldId) S.dayPlan[iso] = newId
  if (isMap(S.queue) && list(S.queue.ids).includes(oldId)) S.queue.ids = list(S.queue.ids).map(x => (x === oldId ? newId : x))
  if (isMap(S.rotation) && list(S.rotation.sequence).includes(oldId)) S.rotation.sequence = list(S.rotation.sequence).map(x => (x === oldId ? newId : x))
  for (const p of Object.values(isMap(S.programmes) ? S.programmes : {})) {
    if (!isMap(p)) continue
    if (isMap(p.days)) for (const d of Object.keys(p.days)) p.days[d] = list(p.days[d]).map(x => (x === oldId ? newId : x))
    if (Array.isArray(p.sequence)) p.sequence = p.sequence.map(x => (x === oldId ? newId : x))
  }
  const saved = S.programme?.saved
  if (isMap(saved)) {
    if (isMap(saved.week)) for (const d of Object.keys(saved.week)) saved.week[d] = list(saved.week[d]).map(x => (x === oldId ? newId : x))
    if (isMap(saved.rotation) && Array.isArray(saved.rotation.sequence)) saved.rotation.sequence = saved.rotation.sequence.map(x => (x === oldId ? newId : x))
  }
  if (isMap(S.active)) {
    for (const e of list(S.active.entries)) if (e && e.rid === oldId) e.rid = newId
    if (Array.isArray(S.active.routineIds)) S.active.routineIds = S.active.routineIds.map(x => (x === oldId ? newId : x))
  }
}

/** A shared routine that is gone (left, removed, archived) becomes this member's own copy, with
 *  every schedule pointer moved to it. The old shared id is tombstoned so a stale device cannot
 *  bring the mirror back through the ordinary merge. Returns the new routine. */
export function localizeSharedRoutine(S, local, now = Date.now()) {
  if (!isMirror(local)) return local
  const oldId = local.id
  const newId = uid()
  replaceRoutineId(S, oldId, newId)
  const at = list(S.routines).findIndex(r => r?.id === newId)
  const copy = at >= 0 ? { ...S.routines[at] } : { ...clone(local), id: newId }
  delete copy.shared
  copy.origin = { kind: 'social', id: sharedIdOf(local), by: '', at: now }
  copy._ts = now
  if (at >= 0) S.routines[at] = copy
  else S.routines = [...list(S.routines), copy]
  if (!isMap(S.deleted)) S.deleted = {}
  if (!isMap(S.deleted.routines)) S.deleted.routines = {}
  S.deleted.routines[oldId] = now
  return copy
}

/** Turn a local routine into a shared one after the server accepted it: keep its place, move
 *  every pointer to the server's id, and replace it with the mirror in this profile's unit. */
export function adoptSharedRoutine(S, localId, remote) {
  const at = S.routines.findIndex(r => r?.id === localId)
  const local = at >= 0 ? S.routines[at] : null
  replaceRoutineId(S, localId, remote.id)
  const mirror = mirrorOf(remote, S, local)
  const idx = S.routines.findIndex(r => r?.id === remote.id)
  if (idx >= 0) S.routines[idx] = mirror
  else if (at >= 0) S.routines[at] = mirror
  else S.routines = [...list(S.routines), mirror]
  return mirror
}

/** The applied days of a schedule: only routines this profile can actually resolve. */
function appliedDays(S, schedule) {
  const known = new Set(list(S.routines).filter(r => isMirror(r)).map(r => r.id))
  const days = {}
  for (let d = 0; d < 7; d++) {
    const ids = list(schedule.week?.[d]).filter(id => known.has(id))
    if (ids.length) days[d] = ids
  }
  return days
}

/** Follow or update a shared schedule: take the old shared entries out of S.week, leave every
 *  personal entry where it is, then add the new ones. */
export function applySharedSchedule(S, schedule, now = Date.now()) {
  const old = isMap(S.socialSchedule) ? S.socialSchedule : null
  const nextDays = appliedDays(S, schedule)
  for (let d = 0; d < 7; d++) {
    const current = list(S.week?.[d])
    const oldIds = list(old?.days?.[d])
    const next = list(nextDays[d])
    if (!current.length && !oldIds.length && !next.length) continue
    const kept = current.filter(id => !oldIds.includes(id))
    const merged = [...kept]
    for (const id of next) if (!merged.includes(id)) merged.push(id)
    if (merged.length) {
      if (!isMap(S.week)) S.week = {}
      S.week[d] = merged
    } else if (isMap(S.week)) delete S.week[d]
  }
  S.socialSchedule = { id: schedule.id, rev: Number(schedule.rev) || 1, days: nextDays }
  S.scheduleMode = 'week'
  return true
}

/** Stop following: take only the entries the shared schedule put there. */
export function unfollowSharedSchedule(S) {
  const old = isMap(S.socialSchedule) ? S.socialSchedule : null
  if (!old) return false
  for (let d = 0; d < 7; d++) {
    const ids = list(old.days?.[d])
    if (!ids.length) continue
    const current = list(S.week?.[d]).filter(id => !ids.includes(id))
    if (current.length) S.week[d] = current; else if (isMap(S.week)) delete S.week[d]
  }
  S.socialSchedule = null
  return true
}

/**
 * Fold a full `GET /api/social/state` answer into a profile draft:
 *  - add new mirrors, replace a mirror when the server's rev is newer, add their custom exercises;
 *  - localize a mirror the server no longer returns (left, removed, archived);
 *  - apply a newer version of the followed schedule.
 * `events` collects what the caller may toast: { localized: [names], schedule: name|null, unfollowed }.
 */
export function syncSharedState(S, remote, now = Date.now(), events = {}) {
  const mark = () => { events.changed = true }
  const routines = list(remote?.routines)
  const byId = new Map(routines.filter(r => r && typeof r.id === 'string').map(r => [r.id, r]))
  if (!Array.isArray(S.routines)) S.routines = []
  // Add or refresh.
  for (const r of routines) {
    if (!r || typeof r.id !== 'string' || !isMap(r.payload)) continue
    const at = S.routines.findIndex(x => sharedIdOf(x) === r.id)
    if (at < 0) {
      S.routines.push(mirrorOf(r, S, null))
      mark()
    } else if (S.routines[at].shared.dirty || S.routines[at].shared.conflict) {
      // This device has edits the server has not accepted yet. Do not overwrite them; the editor
      // shows the not-saved or conflict bar and resolves it.
    } else if (Number(r.rev) > sharedRevOf(S.routines[at])) {
      S.routines[at] = mirrorOf(r, S, S.routines[at])
      mark()
    }
    const had = list(S.customEx).length
    addCustoms(S, r, now)
    if (list(S.customEx).length !== had) mark()
  }
  // A mirror the server no longer returns: keep it as the member's own copy.
  for (let i = S.routines.length - 1; i >= 0; i--) {
    const local = S.routines[i]
    const id = sharedIdOf(local)
    if (!id || byId.has(id)) continue
    const name = local.name || 'Routine'
    localizeSharedRoutine(S, local, now)
    mark()
    ;(events.localized || (events.localized = [])).push(name)
  }
  // The followed schedule.
  const followed = isMap(S.socialSchedule) ? S.socialSchedule : null
  if (followed) {
    const s = list(remote?.schedules).find(x => x && x.id === followed.id)
    if (!s) {
      unfollowSharedSchedule(S)
      events.unfollowed = true
      mark()
    } else if (Number(s.rev) > Number(followed.rev || 0) || (Object.keys(followed.days || {}).length === 0 && list(s.week && Object.values(s.week).flat()).some(id => S.routines.some(r => r.id === id && r.shared)))) {
      applySharedSchedule(S, s, now)
      events.schedule = s.name || 'Family schedule'
      mark()
    }
  }
  return events
}
