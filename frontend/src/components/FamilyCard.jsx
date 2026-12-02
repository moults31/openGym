// A small door to Family on Home (docs/SOCIAL.md), only when the server has SOCIAL=on. It shows
// how many workout shares are waiting and the newest thing anyone trained.
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useSocial } from '../store/useSocial.js'
import { t } from '../lib/i18n.js'
import { fmtDate } from '../lib/format.js'
import Icon from './Icon.jsx'
import CardHead from './CardHead.jsx'

export default function FamilyCard() {
  const nav = useNavigate()
  const on = useStore(s => !!(s.config && s.config.social && s.config.social.on))
  const me = useStore(s => s.user)
  const shares = useSocial(s => s.shares)
  const feed = useSocial(s => s.feed)
  const loadFeed = useSocial(s => s.loadFeed)
  useEffect(() => { if (on) loadFeed({}) }, [on, loadFeed])
  if (!on) return null
  const last = feed[0]
  const sub = shares.length
    ? t('{0} workout shares waiting for you', shares.length)
    : last ? `${last.user?.id === me?.id ? t('You') : last.user?.name} · ${last.name} · ${fmtDate(last.d)}`
      : t('See what everyone trained.')
  return <div className="card tap-host">
    <CardHead icon="globe" tint="var(--blue)" eyebrow={t('Family')} title={shares.length ? t('Something for you') : t('Training together')}
      sub={sub} open={{ onClick: () => nav('/family'), haspopup: 'dialog' }} action={<Icon name="chevronRight" className="chev" />} />
  </div>
}
