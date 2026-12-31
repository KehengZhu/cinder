import { render } from 'solid-js/web'
import '@fontsource-variable/inter'
import './styles/global.css'
import { App } from './App'
import { startNavigation } from './nav/focus'
import { restoreHdr } from './platform/hdr'
import { endSteadyMotion } from './platform/motion'
import { lang, setLang } from './state/i18n'
import { onLaunch } from './platform/webos'
import { looksLikeKey } from './api/tmdb'
import { connect, session, setSession, updateSettings, useServer } from './state/app'
import { keyChanged, useCharts } from './state/recommend'
import { keepRatingsFresh, loadRatings } from './state/ratings'

async function start() {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('mock')) {
    const { mockCharts, mockServer } = await import('./api/mock')
    useCharts(mockCharts)
    setSession({ server: '', token: '', userId: 'demo', userName: 'Demo', serverName: 'Demo Library' })
    useServer(mockServer)
  }
  setLang(lang())
  startNavigation()
  void restoreHdr()
  void endSteadyMotion()
  loadRatings()
  keepRatingsFresh()
  onLaunch(({ signIn, tmdbKey }) => {
    if (typeof tmdbKey === 'string' && looksLikeKey(tmdbKey)) { updateSettings({ tmdbKey }); if (session()) void keyChanged() }
    const s = signIn as { server?: unknown; user?: unknown; password?: unknown } | undefined
    if (typeof s?.server === 'string' && typeof s.user === 'string') void connect(s.server, s.user, typeof s.password === 'string' ? s.password : '')
  })
  render(() => <App />, document.getElementById('app')!)
}
start()
