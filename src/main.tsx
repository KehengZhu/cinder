import { render } from 'solid-js/web'
import './styles/global.css'
import { App } from './App'
import { startNavigation } from './nav/focus'
import { restoreHdr } from './platform/hdr'
import { endSteadyMotion } from './platform/motion'
import { lang, setLang } from './state/i18n'
import { findDolbyVision, onLaunch } from './platform/webos'
import * as opensubtitles from './api/opensubtitles'
import { looksLikeKey } from './api/tmdb'
import { bring } from './state/cache'
import { connect, session, setSession, updateSettings, useServer } from './state/app'
import { useCharts } from './state/recommend'
import { KEPT } from './state/sharper'
import { keepRatingsFresh, loadRatings } from './state/ratings'

const RESTORE_MS = 400

async function start() {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('mock')) {
    const { mockCharts, mockServer } = await import('./api/mock')
    useCharts(mockCharts)
    setSession({ server: '', token: '', userId: 'demo', userName: 'Demo', serverName: 'Demo Library' })
    useServer(mockServer)
  }
  // Home and the tabs open with what they showed last.
  // A font that arrives later has the TV lay out everything again, so both parts of it are there before the first page.
  const fonts = Promise.all(['a', 'ā'].map((c) => document.fonts.load('500 28px "Inter Variable"', c)))
  await Promise.race([Promise.all([fonts, session() && bring(['views', 'resume', 'nextUp', KEPT])]).catch(() => {}), new Promise((r) => setTimeout(r, RESTORE_MS))])
  setLang(lang())
  startNavigation()
  void restoreHdr()
  void endSteadyMotion()
  void findDolbyVision()
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void findDolbyVision() })
  loadRatings()
  keepRatingsFresh()
  onLaunch(({ signIn, tmdbKey, subtitleKey, subtitleUser, subtitlePassword }) => {
    if (typeof tmdbKey === 'string' && looksLikeKey(tmdbKey)) updateSettings({ tmdbKey })
    if (typeof subtitleKey === 'string' && opensubtitles.looksLikeKey(subtitleKey)) {
      opensubtitles.signOut()
      updateSettings({ subtitleKey, ...(typeof subtitleUser === 'string' && typeof subtitlePassword === 'string' && { subtitleUser, subtitlePassword }) })
    }
    const s = signIn as { server?: unknown; user?: unknown; password?: unknown } | undefined
    if (typeof s?.server === 'string' && typeof s.user === 'string') void connect(s.server, s.user, typeof s.password === 'string' ? s.password : '')
  })
  render(() => <App />, document.getElementById('app')!)
}
start()
