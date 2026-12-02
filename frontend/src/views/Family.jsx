// Family (docs/SOCIAL.md): the private instance's shared training. Everyone with an account is a
// peer here; there are no friend requests. This screen is the feed, the workout shares waiting for
// an answer, and the shared routines and schedules. The plan itself stays on Plan.
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useSocial } from '../store/useSocial.js'
import { useUI } from '../store/useUI.js'
import { t, exerciseNameFor } from '../lib/i18n.js'
import { exOr } from '../lib/exercises.js'
import { fmtDate, isoOf, DAYS } from '../lib/format.js'
import { initialOf } from '../lib/avatar.js'
import { Switch, Button } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'
import { confirmSheet } from '../sheets.jsx'
import { ShareInboxSheet, ScheduleSheet, SocialHistorySheet } from '../components/SocialSheets.jsx'

const day = ms => fmtDate(isoOf(new Date(ms || 0)))
const names = people => (people || []).map(p => p.name || t('a deleted profile')).join(', ')
const exName = id => exerciseNameFor(exOr(id))
const TINTS = ['var(--blue)', 'var(--purple)', 'var(--teal)', 'var(--orange)', 'var(--pink)', 'var(--indigo)', 'var(--green)']
const tintOf = name => TINTS[[...String(name || '?')].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7) % TINTS.length]

function Face({ name, size = 26 }) {
  return <span className="tag" style={{ width: size, height: size, borderRadius: '50%', background: tintOf(name), color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, flex: '0 0 auto' }} aria-hidden="true">
    {initialOf(name || '?')}
  </span>
}

function FeedRow({ item, me }) {
  const own = item.user?.id === me?.id
  const ex = (item.exercises || []).slice(0, 3).map(exName).join(' · ')
  return <div className="item" style={{ alignItems: 'flex-start', gap: 10 }}>
    <Face name={item.user?.name} />
    <div className="grow" style={{ minWidth: 0 }}>
      <div className="tt">{item.name}{own ? ' · ' + t('You') : ''}</div>
      <div className="ss">{item.user?.name} · {item.d ? fmtDate(item.d, true) : day(item.start || item.end)} · {t('{0} sets', item.sets || 0)}{item.prs?.length ? ' · ' + t('{0} PRs', item.prs.length) : ''}</div>
      {ex && <div className="small dim" style={{ marginTop: 2 }}>{ex}{(item.exercises || []).length > 3 ? ' …' : ''}</div>}
      {item.by && item.by.id !== item.user?.id && <div className="small dim">{t('from {0}', item.by.name)}</div>}
    </div>
  </div>
}

function ShareRow({ share, onOpen }) {
  return <button type="button" className="item tap-main" style={{ width: '100%', textAlign: 'start', alignItems: 'flex-start', gap: 10 }} onClick={onOpen}>
    <Face name={share.from?.name} />
    <div className="grow" style={{ minWidth: 0 }}>
      <div className="tt">{share.workout?.name || t('Workout')}</div>
      <div className="ss">{t('{0} shared a workout', share.from?.name || t('Someone'))} · {share.workout?.d ? fmtDate(share.workout.d) : ''}</div>
      <div className="small dim" style={{ marginTop: 2 }}>{t('Tap to review the weights and reps.')}</div>
    </div>
    <span className="tag acc">{t('New')}</span>
  </button>
}

export default function Family() {
  const nav = useNavigate()
  const me = useStore(s => s.user)
  const S = useStore(s => s.S)
  const openSheet = useUI(s => s.openSheet)
  const routines = useSocial(s => s.routines)
  const schedules = useSocial(s => s.schedules)
  const shares = useSocial(s => s.shares)
  const people = useSocial(s => s.people)
  const feed = useSocial(s => s.feed)
  const feedNext = useSocial(s => s.feedNext)
  const error = useSocial(s => s.error)
  const loadFeed = useSocial(s => s.loadFeed)
  const loadPeople = useSocial(s => s.loadPeople)
  const follow = useSocial(s => s.follow)
  const unfollow = useSocial(s => s.unfollow)
  const setFeedVisible = useSocial(s => s.setFeedVisible)

  useEffect(() => {
    loadFeed({})
    loadPeople()
    const t = setInterval(() => loadFeed({}), 30000)
    return () => clearInterval(t)
  }, [loadFeed, loadPeople])

  const following = S.socialSchedule?.id || null
  const followIt = s => {
    if (following && following !== s.id) {
      confirmSheet({
        title: t('Follow “{0}”?', s.name || t('Family schedule')),
        message: t('You already follow another shared schedule. Its shared days will be replaced; your own routines stay.'),
        confirmText: t('Follow'),
        onConfirm: () => follow(s),
      })
      return
    }
    follow(s)
  }
  const openHistory = (kind, id, name) => openSheet(close => <SocialHistorySheet kind={kind} id={id} name={name} close={close} />)
  const openSchedule = s => openSheet(close => <ScheduleSheet schedule={s} close={close} />)
  const openShare = share => openSheet(close => <ShareInboxSheet share={share} close={close} />)

  return <div className="narrow family-page">
    <div className="hdr">
      <button className="iconbtn" data-back="/home" onClick={() => nav('/home')} aria-label={t('Home')}><Icon name="chevronLeft" /></button>
      <div style={{ flex: 1, marginInlineStart: 12 }}>
        <h1>{t('Family')}</h1>
        <div className="sub">{t('Training shared with everyone on this server.')}</div>
      </div>
    </div>

    <section className="card">
      <div className="row between" style={{ gap: 12 }}>
        <div className="grow">
          <div style={{ fontWeight: 600 }}>{t('Show my workouts in the family feed')}</div>
          <div className="small dim">{t('Your summaries and PRs. Body weight, measurements, notes and photos never leave your profile.')}</div>
        </div>
        <Switch checked={S.socialFeed !== false} onChange={v => setFeedVisible(v)} />
      </div>
    </section>

    {shares.length > 0 && <section className="card">
      <div className="row between"><h2 style={{ margin: 0 }}>{t('For you')}</h2><span className="tag acc">{shares.length}</span></div>
      <div className="list" style={{ marginTop: 6 }}>
        {shares.map(s => <ShareRow key={s.id} share={s} onOpen={() => openShare(s)} />)}
      </div>
    </section>}

    <section className="card">
      <div className="row between">
        <h2 style={{ margin: 0 }}>{t('Family feed')}</h2>
        <button className="plan-textbtn" onClick={() => loadFeed({})}>{t('Refresh')}</button>
      </div>
      <div className="small dim" style={{ margin: '2px 0 6px' }}>{t('What everyone trained. No weights, notes or body data.')}</div>
      {error && !feed.length && <div className="small dim">{t('The feed could not be loaded. Try again when you are online.')}</div>}
      {!feed.length && !error && <div className="empty small dim">{t('Nothing trained yet. The first workout shows up here.')}</div>}
      {feed.length > 0 && <div className="list">
        {feed.map((item, i) => <FeedRow key={`${item.user?.id}-${item.workoutId}-${i}`} item={item} me={me} />)}
      </div>}
      {feedNext && <div style={{ marginTop: 8 }}><Button size="sm" onClick={() => loadFeed({ before: feedNext, append: true })}>{t('Show more')}</Button></div>}
    </section>

    <section className="card">
      <div className="row between">
        <h2 style={{ margin: 0 }}>{t('Shared plans')}</h2>
        <Button size="sm" variant="tinted" icon="plus" onClick={() => openSchedule(null)}>{t('New schedule')}</Button>
      </div>
      <div className="small dim" style={{ margin: '2px 0 6px' }}>{t('Routines and weekly schedules everyone in the group can edit.')}</div>

      {routines.length === 0 && schedules.length === 0 && <div className="empty small dim">{t('Nothing shared yet. Open a routine and tap Share with family.')}</div>}

      {schedules.length > 0 && <div className="list" style={{ marginTop: 4 }}>
        {schedules.map(s => {
          const on = following === s.id
          return <div key={s.id} className="item" style={{ alignItems: 'flex-start', gap: 10 }}>
            <span className="lrow-i"><Icon name="calendar" /></span>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="tt">{s.name || t('Family schedule')}</div>
              <div className="ss">{Object.entries(s.week || {}).sort(([a], [b]) => Number(a) - Number(b)).map(([d, ids]) => `${t(DAYS[Number(d)])}: ${(ids || []).map(id => routines.find(r => r.id === id)?.payload?.name || t('a routine')).join(' + ')}`).join(' · ') || t('No days set')}</div>
              <div className="small dim">{names(s.members)}</div>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                {on ? <Button size="sm" variant="secondary" onClick={() => unfollow()}>{t('Stop following')}</Button>
                  : <Button size="sm" variant="primary" onClick={() => followIt(s)}>{t('Follow')}</Button>}
                <Button size="sm" onClick={() => openSchedule(s)}>{t('Edit')}</Button>
                <Button size="sm" onClick={() => openHistory('schedule', s.id, s.name)}>{t('History')}</Button>
              </div>
            </div>
          </div>
        })}
      </div>}

      {routines.length > 0 && <div className="list" style={{ marginTop: 4 }}>
        {routines.map(r => <div key={r.id} className="item" style={{ gap: 10 }}>
          <span className="lrow-i"><Icon name="dumbbell" /></span>
          <button type="button" className="grow tap-main" style={{ textAlign: 'start', minWidth: 0 }} onClick={() => nav('/plan/r/' + r.id)}>
            <div className="tt">{r.payload?.name || t('Routine')}</div>
            <div className="ss">{t('{0} exercises', (r.payload?.ex || []).length)} · {names(r.members)}</div>
          </button>
          <button className="iconbtn" aria-label={t('History')} onClick={() => openHistory('routine', r.id, r.payload?.name)}><Icon name="history" /></button>
        </div>)}
      </div>}
    </section>

    <section className="card">
      <h2 style={{ margin: 0 }}>{t('Everyone here')}</h2>
      <div className="small dim" style={{ margin: '2px 0 8px' }}>{t('There are no friend requests. Everyone with an account on this server is in the family.')}</div>
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        {people.map(p => <span key={p.id} className="row" style={{ gap: 6 }}>
          <Face name={p.name} size={22} /><span className="small">{p.name}{p.id === me?.id ? ' · ' + t('You') : ''}</span>
        </span>)}
      </div>
    </section>
  </div>
}
