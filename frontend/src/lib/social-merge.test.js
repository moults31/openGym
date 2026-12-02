import { describe, expect, it } from 'vitest'
import { mergeStates } from './sync-merge.js'

const mirror = (rev, name, ts) => ({
  id: 'sr_aaaaaaaaaaaaaaaa', name, ex: [{ id: 'bench', sets: 3, reps: 8 }],
  shared: { id: 'sr_aaaaaaaaaaaaaaaa', rev }, _ts: ts,
})
const state = (over = {}) => ({ unit: 'kg', _ts: 1, routines: [], week: {}, ...over })

describe('a shared routine mirror', () => {
  it('keeps the higher shared.rev even when the other copy is newer as a whole', () => {
    const a = state({ _ts: 200, routines: [mirror(1, 'Old', 200)] })
    const b = state({ _ts: 100, routines: [mirror(3, 'New', 100)] })
    expect(mergeStates(a, b).routines[0].name).toBe('New')
    expect(mergeStates(a, b).routines[0].shared.rev).toBe(3)
  })

  it('still merges ordinary routines by their own stamps', () => {
    const a = state({ _ts: 200, routines: [{ id: 'local', name: 'A', ex: [], _ts: 200 }] })
    const b = state({ _ts: 100, routines: [{ id: 'local', name: 'B', ex: [], _ts: 100 }] })
    expect(mergeStates(a, b).routines[0].name).toBe('A')
  })
})

describe('the followed schedule marker', () => {
  it('takes the copy that changed it last', () => {
    const a = state({ socialSchedule: { id: 'sc_a', rev: 1, days: {} }, edited: { socialSchedule: 20 }, _ts: 20 })
    const b = state({ socialSchedule: { id: 'sc_b', rev: 1, days: {} }, edited: { socialSchedule: 10 }, _ts: 10 })
    expect(mergeStates(a, b).socialSchedule.id).toBe('sc_a')
    expect(mergeStates(b, a).socialSchedule.id).toBe('sc_a')
  })
})
