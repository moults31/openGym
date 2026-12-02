// Taking a workout someone shared into this profile's history (docs/SOCIAL.md).
//
// It is a normal workout once accepted: it counts in volume, its best loads update exWeights,
// and its PRs are worked out against the history this profile already had. The share is a
// snapshot; later edits to the sender's workout do not travel. The copy is labelled with who it
// came from and the share id, which is also the guard against adding the same share twice.
import { uid, todayISO } from './format.js'
import { convertExact, convertStep, mapEntryWeights } from './units.js'
import { beatsWeight, betterWeight } from './exercises.js'
import { isWarmupRow } from './workout-model.js'
import { sessionPrs } from './finish-workout.js'
import { insertChronological } from './backfill.js'

const clone = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)))
const list = v => (Array.isArray(v) ? v : [])
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)

const shareIdOf = w => (w?.origin?.kind === 'social' && typeof w.origin.id === 'string' ? w.origin.id : null)

/** The share's workout converted to this profile's unit, without adding anything to S. Used by
 *  the review sheet so the recipient edits the numbers they will keep. */
export function previewShareWorkout(S, share) {
  const from = share?.workout?.unit === 'lb' ? 'lb' : 'kg'
  const to = S?.unit === 'lb' ? 'lb' : 'kg'
  const c = (v, prev) => (v == null ? prev : convertExact(v, from, to))
  const cInc = (v, prev) => (v == null ? prev : convertStep(v, from, to))
  return {
    ...clone(share?.workout),
    unit: to,
    entries: list(share?.workout?.entries).filter(isMap).map(e => mapEntryWeights(e, c, e, cInc)),
  }
}

/** A share's workout in this profile's unit, with its custom exercise definitions added if the
 *  profile does not have them yet. */
export function workoutFromShare(S, share) {
  const from = share?.workout?.unit === 'lb' ? 'lb' : 'kg'
  const to = S?.unit === 'lb' ? 'lb' : 'kg'
  const c = (v, prev) => (v == null ? prev : convertExact(v, from, to))
  const cInc = (v, prev) => (v == null ? prev : convertStep(v, from, to))
  const entries = list(share?.workout?.entries)
    .filter(isMap)
    .map(e => mapEntryWeights(e, c, e, cInc))
  for (const def of list(share?.workout?.customEx)) {
    if (!isMap(def) || typeof def.id !== 'string') continue
    S.customEx = list(S.customEx)
    if (S.customEx.some(x => x && x.id === def.id)) continue
    S.customEx.push({ ...clone(def), origin: { kind: 'social', id: share.id, by: share.from?.name || '', at: Date.now() } })
  }
  return entries
}

/** Add one accepted share to the profile, computing its records as the app does for a workout
 *  logged on this device. Returns { workout, duplicate }. */
export function addSharedWorkout(S, share, now = Date.now()) {
  const existing = list(S.workouts).find(w => shareIdOf(w) === share?.id)
  if (existing) return { workout: existing, duplicate: true }
  const entries = workoutFromShare(S, share)
  const d = share?.workout?.d && /^\d{4}-\d{2}-\d{2}$/.test(share.workout.d) ? share.workout.d : todayISO()
  const start = Number(share?.workout?.start) || Date.parse(d + 'T12:00:00Z')
  const end = Math.max(start, Number(share?.workout?.end) || start)
  const { prs } = sessionPrs({ ...S, workouts: list(S.workouts) }, entries)
  const w = {
    id: uid(), d, name: share?.workout?.name || 'Workout', start, end, entries, prs,
    ...(share?.workout?.routineId ? { routineId: share.workout.routineId } : {}),
    ...(Array.isArray(share?.workout?.routineIds) ? { routineIds: share.workout.routineIds } : {}),
    _by: { kind: 'social', id: share?.from?.id || '', name: share?.from?.name || '', at: now },
    origin: { kind: 'social', id: share?.id || '', by: share?.from?.name || '', at: now },
    _ts: now,
  }
  S.workouts = insertChronological(list(S.workouts), w)
  // The best load per exercise, the same way log-workout.js keeps exWeights: larger for an
  // ordinary lift, smaller on an assistance machine.
  S.exWeights = isMap(S.exWeights) ? S.exWeights : {}
  for (const e of entries) {
    const loads = list(e.sets).filter(s => s.done !== false && !isWarmupRow(s)).map(s => s.w).filter(x => x > 0)
    if (!loads.length) continue
    const mx = loads.reduce((a, b) => betterWeight(e.id, a, b))
    if (beatsWeight(e.id, mx, S.exWeights[e.id]?.w || 0)) S.exWeights[e.id] = { w: mx, d }
  }
  return { workout: w, duplicate: false }
}
