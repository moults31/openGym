// @vitest-environment happy-dom
// Home's Family card is the second card, right under today's plan (docs/SOCIAL.md): at the
// bottom of the page it was too easy to miss.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEF, useStore } from '../store/useStore.js'
import { useSocial } from '../store/useSocial.js'
import Home from './Home.jsx'

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../sheets.jsx', () => ({
  starterPlanSheet: vi.fn(), bwSheet: vi.fn(), goalSheet: vi.fn(), dayOverrideSheet: vi.fn(),
  calendarSheet: vi.fn(), startFlow: vi.fn(), bwDeltaColor: () => '', weighInsSheet: vi.fn(),
  workoutDetailSheet: vi.fn(),
}))
vi.mock('../lib/social-api.js', () => ({
  socialOn: () => true,
  socialFeed: vi.fn(async () => ({ items: [], next: null })),
  socialPeople: vi.fn(async () => ({ people: [] })),
  socialState: vi.fn(async () => ({ rev: 0, routines: [], schedules: [], shares: [] })),
}))

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  useStore.setState(s => ({
    S: { ...structuredClone(DEF), routines: [{ id: 'r1', name: 'Push', ex: [] }], workouts: [], week: {}, dayPlan: {}, active: null },
    user: { id: 'u_a', name: 'Anna' },
    config: { social: { on: true } },
    ready: true,
  }))
  useSocial.setState({ on: true, feed: [], feedNext: null, shares: [], people: [], routines: [], schedules: [], loaded: true, error: null })
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useSocial.setState({ on: false, feed: [], shares: [] })
})

describe('Home: the Family card', () => {
  it('is the second card on the page', () => {
    act(() => root.render(<Home />))
    const cards = [...host.querySelectorAll('.card')]
    expect(cards.length).toBeGreaterThan(1)
    expect(cards[0].textContent).toContain('Today')
    expect(cards[1].textContent).toContain('Family')
    expect(cards[1].textContent).toContain('Training together')
  })
})
