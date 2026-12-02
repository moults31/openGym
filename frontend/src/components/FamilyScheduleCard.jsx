// The shared weekly schedule on Plan (docs/SOCIAL.md): follow it, edit it, see its history, or
// stop following. It is applied to S.week, so the ordinary weekday rows below show the result.
import { useStore } from '../store/useStore.js'
import { useSocial } from '../store/useSocial.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { DAYS } from '../lib/format.js'
import { Button } from './ui.jsx'
import Icon from './Icon.jsx'
import { confirmSheet } from '../sheets.jsx'
import { ScheduleSheet, SocialHistorySheet } from './SocialSheets.jsx'

export default function FamilyScheduleCard() {
  const S = useStore(s => s.S)
  const schedules = useSocial(s => s.schedules)
  const routines = useSocial(s => s.routines)
  const follow = useSocial(s => s.follow)
  const unfollow = useSocial(s => s.unfollow)
  const openSheet = useUI(s => s.openSheet)
  if (!schedules || !schedules.length) return null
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
  return <div className="card">
    <div className="row between" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 8, minWidth: 0 }}>
        <span className="lrow-i" style={{ background: 'var(--blue)' }}><Icon name="calendar" /></span>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0 }}>{t('Family schedule')}</h2>
          <div className="small dim">{active ? t('Following. Its days update when someone changes it.') : t('A weekly plan everyone in the family can edit.')}</div>
        </div>
      </div>
    </div>
    <div className="list" style={{ marginTop: 6 }}>
      {schedules.map(s => <div key={s.id} className="item" style={{ display: 'block' }}>
        <div className="row between" style={{ gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div className="tt">{s.name || t('Family schedule')}</div>
            <div className="ss">{Object.entries(s.week || {}).sort(([a], [b]) => Number(a) - Number(b)).map(([d, ids]) => `${t(DAYS[Number(d)])}: ${(ids || []).map(id => (routines.find(r => r.id === id)?.payload?.name) || t('a routine')).join(' + ')}`).join(' · ') || t('No days set')}</div>
            <div className="small dim">{(s.members || []).map(p => p.name).join(', ')}</div>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {active === s.id
              ? <Button size="sm" variant="secondary" onClick={() => unfollow()}>{t('Stop following')}</Button>
              : <Button size="sm" variant="primary" onClick={() => followIt(s)}>{t('Follow')}</Button>}
            <Button size="sm" onClick={() => openSheet(close => <ScheduleSheet schedule={s} close={close} />)}>{t('Edit')}</Button>
            <Button size="sm" onClick={() => openSheet(close => <SocialHistorySheet kind="schedule" id={s.id} name={s.name} close={close} />)}>{t('History')}</Button>
          </div>
        </div>
      </div>)}
    </div>
  </div>
}
