// @vitest-environment happy-dom
// The shared side of Plan (docs/SOCIAL.md): shared schedules under Schedule → Shared, shared
// routines in their own group under Routines, and New schedule opening the schedule sheet — never
// a route, and never a row's overlay stealing the tap.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEF, useStore } from '../store/useStore.js'
import { useSocial } from '../store/useSocial.js'
import { useUI } from '../store/useUI.js'
import Plan from './Plan.jsx'

vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.nav }))
vi.mock('../sheets.jsx', () => ({
  starterPlanSheet: vi.fn(), dayAssignSheet: vi.fn(), confirmSheet: vi.fn(), menuSheet: vi.fn(),
  planHasRoutines: () => true, exportPlanFile: vi.fn(), printWholePlan: vi.fn(), importPlanFile: vi.fn(),
}))

const mocks = vi.hoisted(() => ({ nav: vi.fn() }))
const SHARED = { id: 'sr_1', name: 'Push', emoji: null, ex: [{ id: '0025' }], shared: { id: 'sr_1', rev: 1 } }
const SOCIAL = { id: 'sr_1', rev: 1, createdBy: { id: 'u_a', name: 'Anna' }, members: [{ id: 'u_a', name: 'Anna' }, { id: 'u_b', name: 'Ben' }], payload: { name: 'Push', ex: [{ id: '0025' }] } }
const SCHEDULE = { id: 'ss_1', rev: 1, name: 'Push week', week: { 1: ['sr_1'] }, members: [{ id: 'u_a', name: 'Anna' }, { id: 'u_b', name: 'Ben' }] }

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  localStorage.setItem('gym_plan_view', 'schedule')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  mocks.nav.mockReset()
  useStore.setState(s => ({
    S: { ...structuredClone(DEF), routines: [SHARED], week: {}, dayPlan: {}, body: null },
    user: { id: 'u_a', name: 'Anna' },
    config: { social: { on: true } },
  }))
  useSocial.setState({ on: true, loaded: true, rev: 1, routines: [SOCIAL], schedules: [SCHEDULE], shares: [], people: [], feed: [], feedNext: null, error: null })
  useUI.setState({ sheets: [] })
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useSocial.setState({ on: false, routines: [], schedules: [], shares: [] })
  useUI.setState({ sheets: [] })
})

const click = el => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const button = label => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label)

describe('Plan: the shared side', () => {
  it('puts shared schedules behind Schedule → Shared and opens the sheet from New schedule', async () => {
    act(() => root.render(<Plan />))
    click(button('Shared'))
    expect(host.textContent).toContain('Shared schedules')
    expect(host.textContent).toContain('Push week')
    expect(host.textContent).toContain('Ben')

    const before = mocks.nav.mock.calls.length
    await act(async () => { button('New schedule').click() })
    // The sheet module is imported on demand, so the sheet lands a few microtasks later; wait
    // for it rather than assuming one tick is enough (cold CI is slower than a warm local run).
    await vi.waitFor(() => expect(useUI.getState().sheets).toHaveLength(1))

    const sheets = useUI.getState().sheets
    // The sheet, not a routine route: this is the bug that made New schedule open /plan/r/sr_… .
    expect(sheets[0].render(() => {}).type.name).toBe('ScheduleSheet')
    expect(mocks.nav).toHaveBeenCalledTimes(before)
  })

  it('lists shared routines in their own group, with the tap confined to the row', () => {
    localStorage.setItem('gym_plan_view', 'routines')
    act(() => root.render(<Plan />))
    expect(host.textContent).toContain('Shared with the family')
    expect(host.querySelector('.plan-shared-routines')).toBeTruthy()
    expect(host.querySelector('.plan-shared-routines').textContent).toContain('Push')
    expect(host.querySelector('.plan-shared-routines').textContent).toContain('Ben')

    const tappables = [...host.querySelectorAll('.tap-main')]
    expect(tappables.length).toBeGreaterThan(0)
    expect(tappables.every(el => el.closest('.tap-host'))).toBe(true)

    click(host.querySelector('.plan-shared-routines .tap-main'))
    expect(mocks.nav).toHaveBeenCalledWith('/plan/r/sr_1')
  })
})
