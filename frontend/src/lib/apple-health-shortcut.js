// Apple Health from the web app (the fork's iOS front end): Safari and a home-screen web app
// cannot call HealthKit, but the Shortcuts app can log a workout to Health. A finished workout
// becomes a small JSON text payload for a user-made Shortcut ("openGym Health") with a single
// "Log Workout" action; frontend/src/lib/apple-health-shortcut.test.js holds the shape.
//
// Nothing here talks to Apple or the network: it builds the shortcuts:// URL and the payload.
// The workout's type, start, duration, calories and distance come from the same rules the native
// iPhone app's Health write uses (lib/health-connect.js, lib/active-energy.js), so the two ways
// into Health file a session under the same activity type.
import { sessionRecord } from './health-connect.js'
import { workoutKcal } from './active-energy.js'
import { distanceKmOf } from './distance.js'
import { speedUnitOf } from './speed.js'
import { hasCompletedWork, modeForEntry } from './workout-model.ts'
import { EXIDX } from './exercises.ts'

export const APPLE_HEALTH_SHORTCUT_NAME = 'openGym Health'

// Health Connect's session types (lib/health-connect.js sessionType) to the names the Shortcuts
// "Log Workout" action offers. Kept to the usual Apple workout names; an unknown kind is Other.
export const APPLE_HEALTH_ACTIVITY = {
  strength_training: 'Traditional Strength Training',
  walking: 'Walking',
  running: 'Running',
  biking_stationary: 'Cycling',
  biking: 'Cycling',
  elliptical: 'Elliptical',
  stair_climbing_machine: 'Stair Climbing',
  rowing: 'Rowing',
  jump_rope: 'Jump Rope',
  hiit: 'High Intensity Interval Training',
  mixed_cardio: 'Other',
  yoga: 'Yoga',
  flexibility: 'Other',
  other_workout: 'Other',
}

/** The "Log Workout" type for a finished workout (one of APPLE_HEALTH_ACTIVITY's values). */
export function appleHealthActivity (w) {
  const rec = sessionRecord(w, { unit: 'kg', nameOf: id => EXIDX[id]?.n || id, speedUnit: 'kmh', kg: null })
  return rec ? APPLE_HEALTH_ACTIVITY[rec.type] || 'Other' : 'Other'
}

/**
 * The JSON text the Shortcut takes: activity, start (ISO), durationMin, name, and kcal or
 * distanceKm when openGym has them. Null for a workout Health would refuse (no real start/end,
 * before 2001, longer than a week) — the same guard the native Health writer uses.
 */
export function appleHealthPayload (w, { state = {}, now = Date.now() } = {}) {
  const rec = sessionRecord(w, {
    unit: state.unit === 'lb' ? 'lb' : 'kg',
    nameOf: id => EXIDX[id]?.n || id,
    speedUnit: speedUnitOf(state),
    kg: null,
    segments: false,
    customEx: state.customEx,
    now,
  })
  if (!rec) return null
  const start = new Date(rec.start)
  const durationMin = Math.max(1, Math.round((rec.end - rec.start) / 60000))
  const out = {
    activity: APPLE_HEALTH_ACTIVITY[rec.type] || 'Other',
    start: start.toISOString(),
    durationMin,
    name: rec.title || 'Workout',
  }
  const kcal = Math.round(Number(workoutKcal(state, w)?.kcal) || 0)
  if (kcal > 0 && kcal <= 20000) out.kcal = kcal
  // Distance only for a card of one cardio kind; a lifting session with a treadmill finisher has
  // a distance Apple's strength type ignores. Cardio minutes + speed (or a logged distance).
  if (rec.type !== 'strength_training') {
    let km = 0
    for (const e of w.entries || []) {
      if (modeForEntry(e) !== 'cardio' && modeForEntry(e) !== 'distance') continue
      for (const s of e.sets || []) if (hasCompletedWork(s)) km += distanceKmOf(s)
    }
    if (km > 0) out.distanceKm = Math.round(km * 100) / 100
  }
  return out
}

/** The Shortcuts URL that runs `name` with the workout JSON as its text input, or null. */
export function appleHealthShortcutUrl (w, { state = {}, now = Date.now(), name = APPLE_HEALTH_SHORTCUT_NAME } = {}) {
  const payload = appleHealthPayload(w, { state, now })
  if (!payload) return null
  const text = JSON.stringify(payload)
  return 'shortcuts://run-shortcut?name=' + encodeURIComponent(name) + '&input=text&text=' + encodeURIComponent(text)
}

/** Whether this browser is an iPhone/iPad browser (where the Shortcuts app can run). */
export function isIosBrowser (nav = globalThis.navigator) {
  try {
    if (!nav) return false
    const ua = String(nav.userAgent || '')
    if (/iPhone|iPad|iPod/i.test(ua)) return true
    // iPadOS asks for desktop sites and says Macintosh; touch is what tells an iPad from a Mac.
    return /Macintosh/i.test(ua) && Number(nav.maxTouchPoints) > 1
  } catch { return false }
}

/** "Safari / home-screen tab" style callers: the button shows on an iPhone browser, not in the app. */
export function appleHealthShortcutAvailable (w, { state = {}, mobile = false, nav = globalThis.navigator, now = Date.now() } = {}) {
  return !mobile && isIosBrowser(nav) && !!appleHealthShortcutUrl(w, { state, now })
}
