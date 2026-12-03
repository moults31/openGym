// The shared weekly schedules, on Plan → Schedule → Shared (docs/SOCIAL.md). Following one
// applies its days to S.week, so the ordinary week and every reader of it stay as they are; the
// member's own routines and days are never taken away.
import { useStore } from '../store/useStore.js'
import { useSocial } from '../store/useSocial.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { DAYS } from '../lib/format.js'
import { Button } from './ui.jsx'
import Icon from './Icon.jsx'
import { confirmSheet } from '../sheets.jsx'

const names = people => (people || []).map(p => p.name || t('a deleted profile')).join(', ')

// A sheet is imported when it is used, so Plan's tests and first paint do not carry the whole
// social sheet module (the same rule sheets.jsx follows for the family share sheet).
const openScheduleSheet = (openSheet, schedule) => import('./SocialSheets.jsx')
  .then(m => openSheet(close => <m.ScheduleSheet schedule={schedule} close={close} />))
const openScheduleHistory = (openSheet, schedule) => import('./SocialSheets.jsx')
  .then(m => openSheet(close => <m.SocialHistorySheet kind="schedule" id={schedule.id} name={schedule.name} close={close} />))

export function daysLine(schedule, routines) {
  return Object.entries(schedule?.week || {})
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([d, ids]) => `${t(DAYS[Number(d)])}: ${(ids || []).map(id => routines.find(r => r.id === id)?.payload?.name || t('a routine')).join(' + ')}`)
    .join(' · ') || t('No days set')
}

export default function SharedSchedules() {
  const S = useStore(s => s.S)
  const schedules = useSocial(s => s.schedules)
  const routines = useSocial(s => s.routines)
  const follow = useSocial(s => s.follow)
  const unfollow = useSocial(s => s.unfollow)
  const openSheet = useUI(s => s.openSheet)
  if (!schedules) return null
  const active = S.socialSchedule?.id || null
  const followIt = s => {
    if (active && active !== s.id) {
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
  const newSchedule = () => openScheduleSheet(openSheet, null)
  return <>
    <div className="row between plan-sec-h plan-shared-head">
      <div style={{ minWidth: 0 }}>
        <h4 className="sec" style={{ margin: 0 }}>{t('Shared schedules')}</h4>
        <div className="small dim">{t('A week everyone on it can edit. Follow one and its days join your own; your own routines stay where they are.')}</div>
      </div>
      <Button size="sm" variant="tinted" icon="plus" onClick={newSchedule} data-shared-new>{t('New schedule')}</Button>
    </div>

    {!schedules.length && <div className="empty">
      <div>{t('No shared schedules yet.')}</div>
      <div className="small dim" style={{ marginTop: 4 }}>{t('Make one here, or share a routine first from Plan → Routines.')}</div>
      <div style={{ marginTop: 10 }}><Button size="sm" variant="tinted" icon="plus" onClick={newSchedule}>{t('New schedule')}</Button></div>
    </div>}

    {schedules.length > 0 && <div className="list plan-shared-schedules" style={{ marginTop: 6 }}>
      {schedules.map(s => {
        const on = active === s.id
        return <div key={s.id} className="item" style={{ alignItems: 'flex-start', gap: 10 }}>
          <span className="lrow-i"><Icon name="calendar" /></span>
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="tt">{s.name || t('Family schedule')}</div>
            <div className="ss">{daysLine(s, routines)}</div>
            <div className="small dim">{names(s.members)}</div>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              {on ? <Button size="sm" variant="secondary" onClick={() => unfollow()}>{t('Stop following')}</Button>
                : <Button size="sm" variant="primary" onClick={() => followIt(s)}>{t('Follow')}</Button>}
              <Button size="sm" onClick={() => openScheduleSheet(openSheet, s)}>{t('Edit')}</Button>
              <Button size="sm" onClick={() => openScheduleHistory(openSheet, s)}>{t('History')}</Button>
            </div>
          </div>
        </div>
      })}
    </div>}
  </>
}
