// The family/social routes (docs/SOCIAL.md). Everything here is inert unless the server answered
// /api/config with a `social.on` block; the screens check socialOn() first, like the library.
import { api } from './api.js'

export const socialOn = config => !!(config && config.social && config.social.on === true)

const q = id => encodeURIComponent(String(id || ''))
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) })

export const socialError = e => (e && e.data && e.data.code) || e?.code || ''

export function socialPeople() { return api('/api/social/people') }
export function socialFeed({ before = 0, limit = 30 } = {}) {
  return api(`/api/social/feed?before=${Number(before) || 0}&limit=${Number(limit) || 30}`)
}
export function socialState(since = 0) { return api(`/api/social/state?since=${Number(since) || 0}`) }

export const createRoutine = ({ members, payload, sourceId }) => post('/api/social/routine/create', { members, payload, ...(sourceId ? { sourceId } : {}) })
export const saveRoutine = ({ id, rev, payload }) => post('/api/social/routine/save', { id, rev, payload })
export const routineMembers = ({ id, add = [], remove = [] }) => post('/api/social/routine/members', { id, add, remove })
export const leaveRoutine = id => post('/api/social/routine/leave', { id })
export const archiveRoutine = id => post('/api/social/routine/archive', { id })
export const routineHistory = id => api(`/api/social/routine/history?id=${q(id)}`)

export const createSchedule = ({ name, members, week }) => post('/api/social/schedule/create', { name, members, week })
export const saveSchedule = ({ id, rev, name, week }) => post('/api/social/schedule/save', { id, rev, name, week })
export const scheduleMembers = ({ id, add = [], remove = [] }) => post('/api/social/schedule/members', { id, add, remove })
export const leaveSchedule = id => post('/api/social/schedule/leave', { id })
export const archiveSchedule = id => post('/api/social/schedule/archive', { id })
export const scheduleHistory = id => api(`/api/social/schedule/history?id=${q(id)}`)

export const shareWorkout = ({ id, to }) => post('/api/social/workout/share', { id, to })
export const answerShare = ({ id, accept }) => post('/api/social/share/answer', { id, accept: !!accept })
