import { describe, expect, it } from 'vitest'
import { addSharedWorkout, previewShareWorkout } from './social-share.js'

const share = (over = {}) => ({
  id: 'sw_aaaaaaaaaaaaaaaa',
  from: { id: 'u_anna', name: 'Anna' },
  unit: 'lb',
  workout: {
    d: '2026-12-01', name: 'Push', start: 1000, end: 2000, unit: 'lb',
    entries: [{ id: '0025', target: { mode: 'reps', dbLoad: 'each', sets: 3, reps: 8, weight: 135 }, sets: [{ w: 135, r: 8, done: true }] }],
  },
  ...over,
})
const state = (over = {}) => ({ unit: 'kg', workouts: [], customEx: [], exWeights: {}, ...over })

describe('a shared workout in the recipient history', () => {
  it('converts the sender lb to this profile kg and computes its records', () => {
    const S = state()
    const res = addSharedWorkout(S, share(), 5000)
    expect(res.duplicate).toBe(false)
    expect(S.workouts).toHaveLength(1)
    const w = S.workouts[0]
    expect(w.entries[0].sets[0].w).toBeCloseTo(61.235, 3)
    expect(w.entries[0].sets[0].r).toBe(8)
    expect(w.prs).toEqual(['0025'])
    expect(w._by).toEqual({ kind: 'social', id: 'u_anna', name: 'Anna', at: 5000 })
    expect(w.origin).toEqual({ kind: 'social', id: 'sw_aaaaaaaaaaaaaaaa', by: 'Anna', at: 5000 })
    expect(S.exWeights['0025'].w).toBeCloseTo(61.235, 3)
    expect(S.exWeights['0025'].d).toBe('2026-12-01')
  })

  it('does not add the same share twice', () => {
    const S = state()
    addSharedWorkout(S, share(), 5000)
    const again = addSharedWorkout(S, share(), 6000)
    expect(again.duplicate).toBe(true)
    expect(S.workouts).toHaveLength(1)
  })

  it('carries a custom exercise definition into the profile', () => {
    const S = state()
    const s = share({ workout: { ...share().workout, entries: [{ id: 'c1', sets: [{ w: 10, r: 10, done: true }] }], customEx: [{ id: 'c1', n: 'Landmine press' }] } })
    addSharedWorkout(S, s, 1)
    expect(S.customEx.find(c => c.id === 'c1').n).toBe('Landmine press')
    expect(S.customEx.find(c => c.id === 'c1').origin.kind).toBe('social')
  })

  it('previews in the recipient unit without touching the profile', () => {
    const S = state({ unit: 'lb' })
    const p = previewShareWorkout(S, share())
    expect(p.unit).toBe('lb')
    expect(p.entries[0].sets[0].w).toBe(135)
    expect(S.workouts).toHaveLength(0)
  })
})
