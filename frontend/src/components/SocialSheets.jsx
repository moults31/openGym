// The family/social sheets (docs/SOCIAL.md): who to share a workout with, reviewing a workout
// somebody shared, editing a shared week, the change log and the member list of a routine.
import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useSocial } from '../store/useSocial.js'
import { useUI } from '../store/useUI.js'
import { t, exerciseNameFor } from '../lib/i18n.js'
import { exOr } from '../lib/exercises.js'
import { fmtDate, isoOf, DAYN } from '../lib/format.js'
import { convertExact } from '../lib/units.js'
import { syncSideAggregate } from '../lib/workout-model.js'
import {
  routineHistory, scheduleHistory, createSchedule, saveSchedule, scheduleMembers,
  leaveSchedule, archiveSchedule, routineMembers, leaveRoutine, archiveRoutine, createRoutine,
} from '../lib/social-api.js'
import { previewShareWorkout } from '../lib/social-share.js'
import { payloadForRoutine, adoptSharedRoutine } from '../lib/social-sync.js'
import { Button, Check, NumberField, TextField } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'
import { confirmSheet } from '../sheets.jsx'

const day = ms => fmtDate(isoOf(new Date(ms || 0)))
const exName = id => exerciseNameFor(exOr(id))
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])
const clone = v => JSON.parse(JSON.stringify(v))
const WEEK = [1, 2, 3, 4, 5, 6, 0]
const nameOf = (p, fallback) => p?.name || fallback || t('a deleted profile')
const sameSet = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())

export function SharedTag({ name = false }) {
  return <span className="tag acc" style={{ gap: 4 }}><Icon name="globe" />{name ? t('Shared') : null}</span>
}

function PeopleChecks({ people, selected, setSelected, fixed = [] }) {
  return <div className="list">
    {people.map(p => <div key={p.id} className="item" style={{ gap: 10 }}>
      <Check checked={selected.includes(p.id) || fixed.includes(p.id)} onChange={v => {
        if (fixed.includes(p.id)) return
        setSelected(v ? [...selected, p.id] : selected.filter(x => x !== p.id))
      }} label={p.name} />
      <span className="grow">{p.name}{fixed.includes(p.id) ? <span className="small dim"> · {t('You')}</span> : null}</span>
    </div>)}
  </div>
}

/* ------------------------------------------------------------ sharing a workout */

export function ShareWorkoutSheet({ workout, close }) {
  const me = useStore(s => s.user)
  const people = useSocial(s => s.people)
  const loadPeople = useSocial(s => s.loadPeople)
  const share = useSocial(s => s.share)
  const toast = useUI(s => s.toast)
  const [selected, setSelected] = useState([])
  const [busy, setBusy] = useState(false)
  useEffect(() => { loadPeople().then(p => setSelected((p || []).filter(x => x.id !== me?.id).map(x => x.id))) }, [loadPeople, me?.id])
  const targets = people.filter(p => p.id !== me?.id)
  const send = async () => {
    if (!selected.length) { toast(t('Pick at least one person.')); return }
    setBusy(true)
    try { await share(workout.id, selected); close() }
    catch (e) { toast(e.message || t('Could not share that workout.')) }
    finally { setBusy(false) }
  }
  return <>
    <h3>{t('Share with family')}</h3>
    <p className="small dim">{t('“{0}” from {1}. They can take it as it is or change the weights and reps.', workout.name || t('Workout'), fmtDate(workout.d))}</p>
    {targets.length ? <PeopleChecks people={targets} selected={selected} setSelected={setSelected} /> : <p className="small dim">{t('Nobody else has an account here yet.')}</p>}
    <div style={{ height: 12 }} />
    <Button variant="primary" onClick={send} disabled={busy || !targets.length}>{busy ? t('Sharing…') : t('Share')}</Button>
    <Button variant="ghost" onClick={close}>{t('Cancel')}</Button>
  </>
}

/* ------------------------------------------------------------ sharing a routine */

export function ShareRoutineSheet({ routine, close, onShared }) {
  const me = useStore(s => s.user)
  const S = useStore(s => s.S)
  const people = useSocial(s => s.people)
  const loadPeople = useSocial(s => s.loadPeople)
  const refresh = useSocial(s => s.refresh)
  const toast = useUI(s => s.toast)
  const [selected, setSelected] = useState([])
  const [busy, setBusy] = useState(false)
  useEffect(() => { loadPeople().then(p => setSelected((p || []).map(x => x.id))) }, [loadPeople])
  const targets = people
  const send = async () => {
    if (!selected.length) { toast(t('Pick at least one person.')); return }
    setBusy(true)
    try {
      const { routine: remote } = await createRoutine({ members: selected, payload: payloadForRoutine(routine, S), sourceId: routine.id })
      useStore.getState().update(st => { adoptSharedRoutine(st, routine.id, remote) })
      await refresh(true)
      toast(t('“{0}” is shared with the family.', remote.payload?.name || routine.name))
      onShared?.(remote.id)
      close()
    } catch (e) { toast(e.message || t('Could not share that routine.')) }
    finally { setBusy(false) }
  }
  return <>
    <h3>{t('Share “{0}” with family', routine?.name || t('Routine'))}</h3>
    <p className="small dim">{t('Everyone you pick can see and edit it. Every change is kept in its history.')}</p>
    <PeopleChecks people={targets} selected={selected.filter(id => id !== me?.id)} setSelected={ids => setSelected([me?.id, ...ids].filter(Boolean))} fixed={[me?.id]} />
    <div style={{ height: 12 }} />
    <Button variant="primary" onClick={send} disabled={busy || !targets.length}>{busy ? t('Sharing…') : t('Share')}</Button>
    <Button variant="ghost" onClick={close}>{t('Cancel')}</Button>
  </>
}

/* ------------------------------------------------------------ reviewing a share */

function SetEditor({ set, onChange }) {
  if (isMap(set.sides)) {
    return <div className="row" style={{ gap: 8 }}>
      {['L', 'R'].map(side => <div key={side} className="row" style={{ gap: 4 }}>
        <span className="small dim">{side}</span>
        <NumberField value={set.sides[side]?.w ?? ''} onChange={v => onChange({ sides: { ...set.sides, [side]: { ...set.sides[side], w: v } } })} aria-label={t('Weight')} />
        <NumberField decimal={false} value={set.sides[side]?.r ?? ''} onChange={v => onChange({ sides: { ...set.sides, [side]: { ...set.sides[side], r: v } } })} aria-label={t('Reps')} />
      </div>)}
    </div>
  }
  if (set.min != null) return <span className="small dim">{set.min} min{set.speed ? ` · ${set.speed}` : ''}</span>
  if (set.sec != null && set.w == null) return <span className="small dim">{set.sec} s</span>
  return <div className="row" style={{ gap: 6 }}>
    <NumberField value={set.w ?? ''} onChange={v => onChange({ w: v })} aria-label={t('Weight')} />
    <NumberField decimal={false} value={set.r ?? ''} onChange={v => onChange({ r: v })} aria-label={t('Reps')} />
  </div>
}

export function ShareInboxSheet({ share, close }) {
  const S = useStore(s => s.S)
  const answer = useSocial(s => s.answer)
  const toast = useUI(s => s.toast)
  const preview = useMemo(() => previewShareWorkout(S, share), [S.unit]) // eslint-disable-line react-hooks/exhaustive-deps
  const [entries, setEntries] = useState(() => clone(preview.entries || []))
  const [busy, setBusy] = useState(false)
  const edit = (ei, si, patch) => setEntries(list => list.map((e, i) => i !== ei ? e : {
    ...e, sets: list(e.sets).map((s, j) => {
      if (j !== si) return s
      const next = { ...s, ...patch }
      return patch.sides ? syncSideAggregate(next) : next
    }),
  }))
  const accept = async () => {
    setBusy(true)
    try {
      await answer({ ...share, workout: { ...preview, entries } }, true)
      close()
    } catch { /* answer() toasted */ } finally { setBusy(false) }
  }
  const decline = async () => {
    setBusy(true)
    try { await answer(share, false); close() }
    catch { /* answer() toasted */ } finally { setBusy(false) }
  }
  return <>
    <h3>{t('“{0}” from {1}', preview.name || t('Workout'), nameOf(share.from, t('Someone')))}</h3>
    <p className="small dim">{fmtDate(preview.d)} · {t('Weights are in {0}. Change anything before you add it.', S.unit || 'kg')}</p>
    <div className="list">
      {entries.map((e, ei) => <div key={`${e.id}-${ei}`} className="item" style={{ display: 'block' }}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>{exName(e.id)}</div>
        {list(e.sets).map((s, si) => <div key={si} className="row between" style={{ gap: 8, padding: '2px 0' }}>
          <span className="small dim">{t('Set {0}', si + 1)}</span>
          <SetEditor set={s} onChange={patch => edit(ei, si, patch)} />
        </div>)}
      </div>)}
    </div>
    <div style={{ height: 12 }} />
    <Button variant="primary" onClick={accept} disabled={busy}>{busy ? t('Adding…') : t('Add to my history')}</Button>
    <Button variant="ghost" onClick={decline} disabled={busy}>{t('Not mine')}</Button>
  </>
}

/* ------------------------------------------------------------ a shared schedule */

function WeekChecks({ routines, week, toggle }) {
  return <div className="list">
    {WEEK.map(d => <div key={d} className="item" style={{ display: 'block' }}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{t(DAYN[d])}</div>
      {routines.length === 0 && <span className="small dim">{t('Share a routine first.')}</span>}
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        {routines.map(r => <span key={r.id} className="row" style={{ gap: 4 }}>
          <Check checked={list(week[d]).includes(r.id)} onChange={() => toggle(d, r.id)} label={r.payload?.name || t('Routine')} />
          <span className="small">{r.payload?.name || t('Routine')}</span>
        </span>)}
      </div>
    </div>)}
  </div>
}

export function ScheduleSheet({ schedule, close }) {
  const me = useStore(s => s.user)
  const people = useSocial(s => s.people)
  const routines = useSocial(s => s.routines)
  const loadPeople = useSocial(s => s.loadPeople)
  const refresh = useSocial(s => s.refresh)
  const toast = useUI(s => s.toast)
  const newOne = !schedule
  const creator = schedule?.createdBy?.id === me?.id
  const [name, setName] = useState(schedule?.name || t('Family schedule'))
  const [week, setWeek] = useState(() => clone(isMap(schedule?.week) ? schedule.week : {}))
  const [members, setMembers] = useState(() => schedule ? list(schedule.members).map(p => p.id) : [])
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    loadPeople().then(p => { if (newOne) setMembers((p || []).map(x => x.id)) })
  }, [loadPeople, newOne])
  const toggle = (d, id) => setWeek(w => {
    const cur = list(w[d])
    const next = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]
    const out = { ...w }
    if (next.length) out[d] = next; else delete out[d]
    return out
  })
  const save = async () => {
    setBusy(true)
    try {
      if (newOne) {
        const { schedule: made } = await createSchedule({ name, members, week })
        useSocial.getState().follow(made)
        toast(t('“{0}” is shared. You are following it.', made.name))
      } else {
        let cur = schedule
        const add = members.filter(id => !list(schedule.members).some(p => p.id === id))
        const remove = list(schedule.members).map(p => p.id).filter(id => !members.includes(id))
        if (creator && (add.length || remove.length)) {
          const r = await scheduleMembers({ id: schedule.id, add, remove })
          cur = r.schedule
        }
        await saveSchedule({ id: cur.id, rev: cur.rev, name, week })
        toast(t('Schedule saved.'))
      }
      await refresh(true)
      close()
    } catch (e) { toast(e.message || t('Could not save the schedule.')) }
    finally { setBusy(false) }
  }
  const archive = () => confirmSheet({
    title: t('Archive “{0}”?', name), message: t('It stops being shared. Everyone keeps their own copy of any routine in it.'),
    confirmText: t('Archive'), danger: true,
    onConfirm: async () => {
      try { await archiveSchedule(schedule.id); await refresh(true); toast(t('Archived.')); close() }
      catch (e) { toast(e.message) }
    },
  })
  const leave = () => confirmSheet({
    title: t('Leave “{0}”?', name), message: t('You stop seeing it. Your own routine days stay.'),
    confirmText: t('Leave'), danger: true,
    onConfirm: async () => {
      try { await leaveSchedule(schedule.id); useSocial.getState().unfollow(); await refresh(true); toast(t('Left the schedule.')); close() }
      catch (e) { toast(e.message) }
    },
  })
  return <>
    <h3>{newOne ? t('New family schedule') : t('Edit family schedule')}</h3>
    <TextField value={name} onChange={e => setName(e.target.value)} aria-label={t('Schedule name')} placeholder={t('Family schedule')} />
    <div style={{ height: 10 }} />
    <p className="small dim">{t('Tick the shared routines for each day. Everyone on the schedule can edit it; their own routines stay where they are.')}</p>
    <WeekChecks routines={routines} week={week} toggle={toggle} />
    {(newOne || creator) && <>
      <div style={{ height: 12 }} />
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{t('People')}</div>
      <PeopleChecks people={people} selected={members.filter(id => id !== me?.id)} setSelected={ids => setMembers([me?.id, ...ids].filter(Boolean))} fixed={[me?.id]} />
    </>}
    <div style={{ height: 12 }} />
    <Button variant="primary" onClick={save} disabled={busy}>{busy ? t('Saving…') : t('Save')}</Button>
    <Button variant="ghost" onClick={close}>{t('Cancel')}</Button>
    {!newOne && creator && <Button variant="ghost" onClick={archive}>{t('Archive')}</Button>}
    {!newOne && !creator && <Button variant="ghost" onClick={leave}>{t('Leave')}</Button>}
  </>
}

/* ------------------------------------------------------------ the change log */

function value(v, field, unit) {
  if (v == null) return '–'
  if ((field === 'weight' || field === 'inc') && Number.isFinite(Number(v))) {
    const n = unit === 'lb' ? convertExact(v, 'kg', 'lb', 3) : v
    return `${n} ${unit || 'kg'}`
  }
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

function ChangeLine({ c, unit, routines }) {
  const ex = c.ex ? exName(c.ex) : null
  if (c.k === 'name') return <>{t('Name')}: {String(c.from ?? '–')} → {String(c.to ?? '–')}</>
  if (c.k === 'emoji') return <>{t('Changed the icon')}</>
  if (c.k === 'prog') return <>{t('Changed the progression')}</>
  if (c.k === 'why') return <>{t('Changed the description')}</>
  if (c.k === 'excludeFromProgression') return <>{t('Changed the deload switch')}</>
  if (c.k === 'add') return <>{t('Added')} {ex || t('an exercise')}</>
  if (c.k === 'remove') return <>{t('Removed')} {ex || t('an exercise')}</>
  if (c.k === 'replace') return <>{t('Replaced')} {exName(c.from)} {t('with')} {exName(c.to)}</>
  if (c.k === 'move') return <>{t('Moved')} {ex || t('an exercise')}</>
  if (c.k === 'field') return <>{ex ? ex + ' · ' : ''}{c.field}: {value(c.from, c.field, unit)} → {value(c.to, c.field, unit)}</>
  if (c.k === 'day') return <>{t(DAYN[c.day])}: {list(c.from).map(id => routines.find(r => r.id === id)?.name || t('a routine')).join(', ') || t('Rest')} → {list(c.to).map(id => routines.find(r => r.id === id)?.name || t('a routine')).join(', ') || t('Rest')}</>
  if (c.k === 'create') return <>{t('Shared it')}</>
  if (c.k === 'members') return <>{t('Changed the people')}</>
  if (c.k === 'leave') return <>{t('Left')}</>
  if (c.k === 'routine-removed') return <>{t('A routine was removed')}</>
  if (c.k === 'more') return <>{t('and {0} more changes', c.n || 0)}</>
  return <>{t('Changed something')}</>
}

export function SocialHistorySheet({ kind, id, name, close }) {
  const S = useStore(s => s.S)
  const socialRoutines = useSocial(s => s.routines)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    (kind === 'schedule' ? scheduleHistory(id) : routineHistory(id)).then(setData).catch(setError)
  }, [kind, id])
  const routines = kind === 'schedule' ? list(socialRoutines).map(r => ({ id: r.id, name: r.payload?.name })) : []
  return <>
    <h3>{t('History')} · {name || (kind === 'schedule' ? t('Family schedule') : t('Routine'))}</h3>
    {error && <p className="small dim">{t('Could not load the history.')}</p>}
    {!data && !error && <p className="small dim">{t('Loading…')}</p>}
    {data && !list(data.history).length && <p className="small dim">{t('No changes yet.')}</p>}
    {data && <div className="list">
      {[...list(data.history)].reverse().map((h, i) => <div key={`${h.rev}-${i}`} className="item" style={{ display: 'block' }}>
        <div className="small"><b>{nameOf(h.by, t('a deleted profile'))}</b> · {day(h.at)} · {t('version {0}', h.rev)}</div>
        <ul className="small" style={{ margin: '4px 0 0', paddingInlineStart: 18 }}>
          {list(h.changes).map((c, j) => <li key={j}><ChangeLine c={c} unit={S.unit} routines={routines} /></li>)}
        </ul>
      </div>)}
    </div>}
    <div style={{ height: 12 }} />
    <Button variant="ghost" onClick={close}>{t('Close')}</Button>
  </>
}

/* ------------------------------------------------------------ routine members */

export function RoutineMembersSheet({ routine, close }) {
  const me = useStore(s => s.user)
  const people = useSocial(s => s.people)
  const loadPeople = useSocial(s => s.loadPeople)
  const refresh = useSocial(s => s.refresh)
  const toast = useUI(s => s.toast)
  const [selected, setSelected] = useState(() => list(routine?.members).map(p => p.id).filter(id => id !== me?.id))
  const [busy, setBusy] = useState(false)
  useEffect(() => { loadPeople() }, [loadPeople])
  const save = async () => {
    setBusy(true)
    try {
      await routineMembers({
        id: routine.id,
        add: selected.filter(id => !list(routine.members).some(p => p.id === id)),
        remove: list(routine.members).map(p => p.id).filter(id => id !== me?.id && !selected.includes(id)),
      })
      await refresh(true)
      toast(t('People updated.'))
      close()
    } catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  return <>
    <h3>{t('Who is in “{0}”?', routine?.payload?.name || t('Routine'))}</h3>
    <PeopleChecks people={people.filter(p => p.id !== me?.id)} selected={selected} setSelected={setSelected} />
    <div style={{ height: 12 }} />
    <Button variant="primary" onClick={save} disabled={busy}>{busy ? t('Saving…') : t('Save')}</Button>
    <Button variant="ghost" onClick={close}>{t('Cancel')}</Button>
  </>
}

/* ------------------------------------------------------------ archive/leave a routine */

export function routineLifecycle(routine, close) {
  const me = useStore.getState().user
  const creator = routine?.createdBy?.id === me?.id
  const toast = useUI.getState().toast
  if (creator) {
    confirmSheet({
      title: t('Archive “{0}”?', routine?.payload?.name || t('Routine')),
      message: t('It stops being shared. Everyone keeps their own copy and their plan keeps working.'),
      confirmText: t('Archive'), danger: true,
      onConfirm: async () => {
        try { await archiveRoutine(routine.id); await useSocial.getState().refresh(true); toast(t('Archived.')); close?.() }
        catch (e) { toast(e.message) }
      },
    })
  } else {
    confirmSheet({
      title: t('Leave “{0}”?', routine?.payload?.name || t('Routine')),
      message: t('It becomes your own copy. Your plan keeps working.'),
      confirmText: t('Leave'), danger: true,
      onConfirm: async () => {
        try { await leaveRoutine(routine.id); await useSocial.getState().refresh(true); toast(t('Left the shared routine.')); close?.() }
        catch (e) { toast(e.message) }
      },
    })
  }
}
