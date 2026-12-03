// Which part of Plan is open on this device, and the Family page's way in to the shared
// schedules. Both are per-device conveniences, never synced: they live in this browser's
// storage, not in S (the same rule Plan has always had for its Schedule / Routines switch).
export const PLAN_VIEW_KEY = 'gym_plan_view'
export const PLAN_SCHEDULE_KEY = 'gym_plan_schedule_view'

export const readPlanView = () => {
  try { return localStorage.getItem(PLAN_VIEW_KEY) === 'routines' ? 'routines' : 'schedule' } catch { return 'schedule' }
}

export const readScheduleView = () => {
  try { return localStorage.getItem(PLAN_SCHEDULE_KEY) === 'shared' ? 'shared' : 'personal' } catch { return 'personal' }
}

export const rememberPlanView = v => {
  try { localStorage.setItem(PLAN_VIEW_KEY, v) } catch { /* private mode: the view just isn't remembered */ }
}

export const rememberScheduleView = v => {
  try { localStorage.setItem(PLAN_SCHEDULE_KEY, v) } catch { /* private mode: the view just isn't remembered */ }
}

/** From Family: open Plan on its Schedule view, Shared side. */
export const openSharedPlans = () => {
  try {
    localStorage.setItem(PLAN_VIEW_KEY, 'schedule')
    localStorage.setItem(PLAN_SCHEDULE_KEY, 'shared')
  } catch { /* private mode: Plan opens on whatever it last remembered */ }
}
