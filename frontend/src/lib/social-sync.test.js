import { describe, expect, it } from 'vitest'
import {
  syncSharedState, applySharedSchedule, unfollowSharedSchedule, localizeSharedRoutine,
  payloadForRoutine, adoptSharedRoutine, convertRoutine,
} from './social-sync.js'

const ID = 'sr_aaaaaaaaaaaaaaaa'
const remote = (over = {}) => ({
  id: ID, rev: 1, createdAt: 10, updatedAt: 10,
  createdBy: { id: 'u_a', name: 'Anna' },
  members: [{ id: 'u_a', name: 'Anna' }, { id: 'u_b', name: 'Ben' }],
  payload: { name: 'Push', emoji: '💪', ex: [{ id: 'bench', sets: 3, reps: 8, weight: 100 }] },
  ...over,
})
const state = (over = {}) => ({ unit: 'kg', routines: [], customEx: [], week: {}, ...over })

describe('shared routine mirrors', () => {
  it('adds a mirror and converts the server kg into the profile unit', () => {
    const S = state({ unit: 'lb' })
    const events = {}
    syncSharedState(S, { routines: [remote()], schedules: [] }, 100, events)
    expect(events.changed).toBe(true)
    expect(S.routines[0].id).toBe(ID)
    expect(S.routines[0].shared).toEqual({ id: ID, rev: 1 })
    expect(S.routines[0].ex[0].weight).toBeCloseTo(220.462, 3)
  })

  it('replaces a mirror when the server revision is newer, preserving fav and folder', () => {
    const S = state({ routines: [{ id: ID, shared: { id: ID, rev: 1 }, name: 'Old', fav: true, folder: 'Push', ex: [] }] })
    syncSharedState(S, { routines: [remote({ rev: 2, payload: { name: 'New', ex: [{ id: 'row' }] } })], schedules: [] }, 100)
    expect(S.routines[0].payload).toBeUndefined()
    expect(S.routines[0].name).toBe('New')
    expect(S.routines[0].fav).toBe(true)
    expect(S.routines[0].folder).toBe('Push')
    expect(S.routines[0].shared.rev).toBe(2)
  })

  it('does not overwrite a mirror with unsaved edits', () => {
    const S = state({ routines: [{ id: ID, shared: { id: ID, rev: 1, dirty: true }, name: 'Mine', ex: [] }] })
    syncSharedState(S, { routines: [remote({ rev: 2 })], schedules: [] }, 100)
    expect(S.routines[0].name).toBe('Mine')
  })

  it('turns a mirror the server no longer returns into a personal copy and moves pointers', () => {
    const S = state({
      routines: [{ id: ID, shared: { id: ID, rev: 1 }, name: 'Push', ex: [{ id: 'bench' }] }],
      week: { 1: [ID], 2: ['personal'] }, dayPlan: { '2026-12-02': ID }, queue: { ids: [ID] }, rotation: { sequence: [ID] },
    })
    syncSharedState(S, { routines: [], schedules: [] }, 100)
    expect(S.routines).toHaveLength(1)
    expect(S.routines[0].shared).toBeUndefined()
    expect(S.routines[0].id).not.toBe(ID)
    expect(S.week[1]).toEqual([S.routines[0].id])
    expect(S.week[2]).toEqual(['personal'])
    expect(S.dayPlan['2026-12-02']).toBe(S.routines[0].id)
    expect(S.queue.ids).toEqual([S.routines[0].id])
    expect(S.rotation.sequence).toEqual([S.routines[0].id])
    expect(S.deleted.routines[ID]).toBe(100)
  })

  it('adopts a local routine as a mirror and moves every pointer', () => {
    const S = state({ routines: [{ id: 'local', name: 'Push', ex: [{ id: 'bench' }] }], week: { 1: ['local'] } })
    adoptSharedRoutine(S, 'local', remote({ rev: 1 }))
    expect(S.week[1]).toEqual([ID])
    expect(S.routines[0].id).toBe(ID)
    expect(S.routines[0].shared.rev).toBe(1)
    expect(S.routines[0].name).toBe('Push')
  })
})

describe('followed schedules', () => {
  it('adds the shared entries to a day and leaves personal routines alone', () => {
    const S = state({ routines: [{ id: ID, shared: { id: ID, rev: 1 }, ex: [] }], week: { 1: ['personal'], 2: ['other'] } })
    applySharedSchedule(S, { id: 'sc_aaaaaaaaaaaaaaaa', rev: 1, name: 'Week', week: { 1: [ID] } }, 100)
    expect(S.week[1]).toEqual(['personal', ID])
    expect(S.week[2]).toEqual(['other'])
    expect(S.socialSchedule.days[1]).toEqual([ID])
    expect(S.scheduleMode).toBe('week')
  })

  it('moves the shared entry when the schedule changes, keeping the personal one', () => {
    const S = state({ routines: [{ id: ID, shared: { id: ID, rev: 1 }, ex: [] }], week: { 1: ['personal', ID] }, socialSchedule: { id: 'sc_aaaaaaaaaaaaaaaa', rev: 1, days: { 1: [ID] } } })
    applySharedSchedule(S, { id: 'sc_aaaaaaaaaaaaaaaa', rev: 2, week: { 2: [ID] } }, 100)
    expect(S.week[1]).toEqual(['personal'])
    expect(S.week[2]).toEqual([ID])
    expect(S.socialSchedule.rev).toBe(2)
  })

  it('stops following without taking a personal routine', () => {
    const S = state({ routines: [{ id: ID, shared: { id: ID, rev: 1 }, ex: [] }], week: { 1: ['personal', ID], 2: ['other'] }, socialSchedule: { id: 'sc_aaaaaaaaaaaaaaaa', rev: 1, days: { 1: [ID] } } })
    unfollowSharedSchedule(S)
    expect(S.week[1]).toEqual(['personal'])
    expect(S.week[2]).toEqual(['other'])
    expect(S.socialSchedule).toBe(null)
  })
})

describe('payloads and units', () => {
  it('sends personal fields nowhere and converts lb to kg', () => {
    const S = state({ unit: 'lb', customEx: [{ id: 'c1', n: 'Landmine press' }] })
    const r = { id: 'r', name: 'Push', fav: true, folder: 'Push', shared: { id: 'sr', rev: 1 }, ex: [{ id: 'c1', weight: 135, inc: 5 }] }
    const p = payloadForRoutine(r, S)
    expect(p.fav).toBeUndefined()
    expect(p.folder).toBeUndefined()
    expect(p.shared).toBeUndefined()
    expect(p.ex[0].weight).toBeCloseTo(61.235, 3)
    expect(p.ex[0].inc).toBe(2.5) // 5 lb is the usual 2.5 kg step, not 2.268
    expect(p.customEx[0].n).toBe('Landmine press')
  })

  it('converts only weights, not sets or reps', () => {
    const e = convertRoutine({ ex: [{ id: 'bench', sets: 3, reps: 8, weight: 100, topW: 100 }] }, 'kg', 'lb')
    expect(e.ex[0].sets).toBe(3)
    expect(e.ex[0].reps).toBe(8)
    expect(e.ex[0].weight).toBeCloseTo(220.462, 3)
  })
})
