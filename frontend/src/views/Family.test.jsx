// @vitest-environment happy-dom
// Family is a door, not a data layer: a mount check that the feed, the shared plans and the
// pending shares render without reaching the real API.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Family from './Family.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useSocial } from '../store/useSocial.js'

vi.mock('../lib/social-api.js', () => ({
  socialOn: () => true,
  socialPeople: vi.fn(async () => ({ people: [{ id: 'u_a', name: 'Anna' }, { id: 'u_b', name: 'Ben' }] })),
  socialFeed: vi.fn(async () => ({ items: [{ user: { id: 'u_b', name: 'Ben' }, workoutId: 'w1', d: '2026-12-01', name: 'Legs', sets: 3, exercises: ['squat'], prs: [], start: 1 }], next: null })),
  socialState: vi.fn(async () => ({ rev: 0, routines: [], schedules: [], shares: [] })),
  shareWorkout: vi.fn(), answerShare: vi.fn(),
  createRoutine: vi.fn(), saveRoutine: vi.fn(), routineMembers: vi.fn(), leaveRoutine: vi.fn(), archiveRoutine: vi.fn(), routineHistory: vi.fn(),
  createSchedule: vi.fn(), saveSchedule: vi.fn(), scheduleMembers: vi.fn(), leaveSchedule: vi.fn(), archiveSchedule: vi.fn(), scheduleHistory: vi.fn(),
}))
vi.mock('../sheets.jsx', () => ({ confirmSheet: vi.fn() }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, container

beforeEach(() => { localStorage.clear() })
afterEach(() => {
  if (root) act(() => root.unmount())
  if (container) container.remove()
  root = null; container = null
  useSocial.setState({ on: false, rev: 0, routines: [], schedules: [], shares: [], people: [], feed: [], feedNext: null, loaded: false, error: null })
})

describe('Family screen', () => {
  it('renders the feed, the shared routine and the people', async () => {
    useStore.setState({ S: { ...structuredClone(DEF), socialFeed: true }, user: { id: 'u_a', name: 'Anna' }, config: { social: { on: true } } })
    useSocial.setState({
      on: true, rev: 1, loaded: true, error: null,
      people: [{ id: 'u_a', name: 'Anna' }, { id: 'u_b', name: 'Ben' }],
      routines: [{ id: 'sr_aaaaaaaaaaaaaaaa', rev: 1, members: [{ id: 'u_a', name: 'Anna' }, { id: 'u_b', name: 'Ben' }], createdBy: { id: 'u_a', name: 'Anna' }, payload: { name: 'Push', ex: [{ id: 'bench' }] } }],
      schedules: [],
      shares: [],
      feed: [{ user: { id: 'u_b', name: 'Ben' }, workoutId: 'w1', d: '2026-12-01', name: 'Legs', sets: 3, exercises: ['squat'], prs: [], start: 1 }],
      feedNext: null,
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => { root.render(<MemoryRouter><Family /></MemoryRouter>) })
    expect(container.textContent).toContain('Family feed')
    expect(container.textContent).toContain('Shared plans')
    expect(container.textContent).toContain('Push')
    expect(container.textContent).toContain('Legs')
    expect(container.textContent).toContain('Ben')
  })
})
