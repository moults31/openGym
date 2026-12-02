// The family/social mode's server state (docs/SOCIAL.md): the canonical routines and schedules
// this profile can see, the pending workout shares, the people picker and the feed. The profile's
// own S.routines carries mirrors and S.week carries the followed schedule; this store is the
// screen's view of the objects and the 30-second poll that keeps them current.
import { create } from 'zustand'
import { useStore } from './useStore.js'
import { useUI } from './useUI.js'
import { t } from '../lib/i18n.js'
import {
  socialOn, socialState, socialPeople, socialFeed, shareWorkout as apiShare, answerShare as apiAnswer,
} from '../lib/social-api.js'
import { syncSharedState, applySharedSchedule, unfollowSharedSchedule } from '../lib/social-sync.js'
import { addSharedWorkout } from '../lib/social-share.js'

const POLL_MS = 30000
let timer = null
let listeners = false
let inFlight = null

const sortedPeople = people => [...people].sort((a, b) => String(a.name).localeCompare(String(b.name)))

export const useSocial = create((set, get) => ({
  on: false,
  rev: 0,
  routines: [],
  schedules: [],
  shares: [],
  people: [],
  feed: [],
  feedNext: null,
  loaded: false,
  error: null,

  start() {
    if (timer || !socialOn(useStore.getState().config)) return
    set({ on: true })
    if (!listeners && typeof document !== 'undefined') {
      listeners = true
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') get().refresh() })
      window.addEventListener('focus', () => get().refresh())
      window.addEventListener('online', () => get().refresh(true))
    }
    get().refresh(true)
    get().loadPeople()
    timer = setInterval(() => { if (typeof document === 'undefined' || document.visibilityState !== 'hidden') get().refresh() }, POLL_MS)
  },

  stop() {
    clearInterval(timer); timer = null
    set({ on: false, loaded: false, rev: 0, routines: [], schedules: [], shares: [], feed: [], feedNext: null })
  },

  async refresh(force = false) {
    const st = useStore.getState()
    if (!st.user || !socialOn(st.config)) return null
    const who = st.user.id
    if (inFlight) return inFlight
    inFlight = (async () => {
      try {
        const since = force ? 0 : get().rev
        const data = await socialState(since)
        if (useStore.getState().user?.id !== who) return null
        if (data.unchanged) { set({ error: null, on: true }); return data }
        const events = { localized: [], schedule: null, unfollowed: false }
        // Mirrors and the followed week are profile changes; the ordinary sync takes them to the
        // server and to this person's other devices. Probe a copy first: an unchanged state must
        // not stamp and push the profile every thirty seconds.
        const probe = JSON.parse(JSON.stringify(useStore.getState().S))
        syncSharedState(probe, data, Date.now(), events)
        if (events.changed) useStore.getState().update(S => { syncSharedState(S, data, Date.now(), {}) })
        set({
          on: true, rev: Number(data.rev) || 0, routines: Array.isArray(data.routines) ? data.routines : [],
          schedules: Array.isArray(data.schedules) ? data.schedules : [], shares: Array.isArray(data.shares) ? data.shares : [],
          loaded: true, error: null,
        })
        const toast = useUI.getState().toast
        for (const name of events.localized || []) toast(t('“{0}” is no longer shared. It is your copy now.', name))
        if (events.schedule) toast(t('“{0}” changed. Your week was updated.', events.schedule))
        if (events.unfollowed) toast(t('The shared schedule ended. Your own routines stayed.'))
        return data
      } catch (e) {
        set({ error: e, loaded: true })
        return null
      } finally { inFlight = null }
    })()
    return inFlight
  },

  async loadPeople() {
    if (!socialOn(useStore.getState().config)) return []
    try {
      const { people } = await socialPeople()
      const list = sortedPeople(Array.isArray(people) ? people : [])
      set({ people: list })
      return list
    } catch { return [] }
  },

  async loadFeed({ before = 0, append = false } = {}) {
    if (!socialOn(useStore.getState().config)) return null
    try {
      const data = await socialFeed({ before, limit: 30 })
      const items = Array.isArray(data.items) ? data.items : []
      set({ feed: append ? [...get().feed, ...items] : items, feedNext: data.next || null })
      return data
    } catch (e) { set({ error: e }); return null }
  },

  follow(schedule) {
    if (!schedule?.id) return
    useStore.getState().update(S => { applySharedSchedule(S, schedule, Date.now()) })
    useUI.getState().toast(t('Following “{0}”.', schedule.name || t('Family schedule')))
  },

  unfollow() {
    const had = !!useStore.getState().S.socialSchedule
    if (!had) return
    useStore.getState().update(S => { unfollowSharedSchedule(S) })
    useUI.getState().toast(t('Stopped following the shared schedule. Your own routine days stayed.'))
  },

  async share(workoutId, to) {
    const r = await apiShare({ id: workoutId, to })
    useUI.getState().toast(t('Shared with {0}.', r.shared))
    return r
  },

  async answer(share, accept) {
    let result = null
    if (accept) {
      useStore.getState().update(S => { result = addSharedWorkout(S, share) })
    }
    try {
      await apiAnswer({ id: share.id, accept })
    } catch (e) {
      // The workouts is already local; the share stays on the server, and the duplicate guard
      // (origin.id) keeps a retry from adding it twice.
      useUI.getState().toast(t('Could not answer the share. Try again when you are online.'))
      throw e
    }
    set({ shares: get().shares.filter(s => s.id !== share.id) })
    if (accept) useUI.getState().toast(result?.duplicate ? t('You already had that workout.') : t('Added to your history.'))
    return result
  },

  setFeedVisible(v) {
    useStore.getState().update(S => { S.socialFeed = !!v })
  },
}))
