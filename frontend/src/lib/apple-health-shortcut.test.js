// Apple Health from the web app: a finished workout as the JSON text for a user-made Shortcuts
// "Log Workout" action, and the shortcuts:// URL that runs it (lib/apple-health-shortcut.js).
import { describe, expect, it } from 'vitest'
import {
  APPLE_HEALTH_SHORTCUT_NAME, APPLE_HEALTH_ACTIVITY,
  appleHealthActivity, appleHealthPayload, appleHealthShortcutUrl, appleHealthShortcutAvailable, isIosBrowser,
} from './apple-health-shortcut.js'

const T0 = Date.UTC(2026, 10, 20, 17, 30)
const state = { unit: 'kg', cardioBy: {}, bodyweight: [] }
const strength = (over = {}) => ({
  id: 'w_1', d: '2026-11-20', start: T0, end: T0 + 45 * 60000, name: 'Push day',
  entries: [{ id: '0025', target: { mode: 'reps' }, sets: [{ w: 60, r: 8, done: true }, { w: 60, r: 8, done: true }] }],
  ...over,
})
const run = (over = {}) => ({
  id: 'w_2', d: '2026-11-20', start: T0, end: T0 + 30 * 60000, name: 'Run',
  entries: [{ id: '0685', target: { mode: 'cardio' }, sets: [{ min: 30, speed: 10, done: true }] }],
  ...over,
})

describe('the Apple Health Shortcut payload', () => {
  it('strength: Traditional Strength Training with start, minutes and name; no distance', () => {
    const p = appleHealthPayload(strength({ bw: 80 }), { state: { ...state, bodyweight: [{ d: '2026-11-20', w: 80 }] }, now: T0 + 3600000 })
    expect(p).toMatchObject({ activity: 'Traditional Strength Training', start: new Date(T0).toISOString(), durationMin: 45, name: 'Push day' })
    expect(p.kcal).toBeGreaterThan(0)
    expect(p.distanceKm).toBeUndefined()
  })

  it('cardio: the Health type and its distance', () => {
    const p = appleHealthPayload(run(), { state, now: T0 + 3600000 })
    expect(p).toMatchObject({ activity: 'Running', durationMin: 30, distanceKm: 5 })
    expect(appleHealthActivity(run())).toBe('Running')
    expect(appleHealthActivity(strength())).toBe(APPLE_HEALTH_ACTIVITY.strength_training)
  })

  it('refuses what Health would refuse: no real end, or older than HealthKit can hold', () => {
    expect(appleHealthPayload(strength({ end: T0 }), { state })).toBeNull()
    expect(appleHealthPayload(strength({ start: 0, end: 60000 }), { state })).toBeNull()
    expect(appleHealthActivity({ id: 'bad', start: 0, end: 0, entries: [] })).toBe('Other')
  })

  it('builds a shortcuts:// URL carrying the JSON as text', () => {
    const url = appleHealthShortcutUrl(run(), { state, now: T0 + 3600000 })
    expect(url.startsWith('shortcuts://run-shortcut?name=' + encodeURIComponent(APPLE_HEALTH_SHORTCUT_NAME) + '&input=text&text=')).toBe(true)
    const text = JSON.parse(decodeURIComponent(url.split('&text=')[1]))
    expect(text).toMatchObject({ activity: 'Running', durationMin: 30, distanceKm: 5 })
    expect(appleHealthShortcutUrl({ id: 'none', start: 0, end: 0 }, { state })).toBeNull()
  })

  it('is offered on an iPhone browser only, never in the phone app', () => {
    const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1' }
    const ipad = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', maxTouchPoints: 5 }
    const mac = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', maxTouchPoints: 0 }
    expect(isIosBrowser(iphone)).toBe(true)
    expect(isIosBrowser(ipad)).toBe(true)
    expect(isIosBrowser(mac)).toBe(false)
    expect(appleHealthShortcutAvailable(run(), { state, mobile: false, nav: iphone, now: T0 + 3600000 })).toBe(true)
    expect(appleHealthShortcutAvailable(run(), { state, mobile: true, nav: iphone, now: T0 + 3600000 })).toBe(false)
  })
})
