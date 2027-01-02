import { createSignal } from 'solid-js'
import { isOff, recover } from '../nav/focus'
import type { Item, MediaServer, Session } from '../api/types'
import { createEmby, HttpError, signIn } from '../api/emby'
import { forgetAll, outdateAll } from './cache'
import { t } from './i18n'

const read = <T>(k: string, d: T): T => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) ?? 'null') } } catch { return d } }

// Settings
const defaults = { preferSdr: true, hdrBoost: false, autoNext: true, audioLang: '', subtitleLang: 'dual', tmdbKey: '', subtitleKey: '', subtitleUser: '', subtitlePassword: '' }
export type Settings = typeof defaults
const [settings, setSettingsSignal] = createSignal<Settings>(read('cinder.settings', defaults))
export { settings }
export function updateSettings(p: Partial<Settings>) {
  const next = { ...settings(), ...p }
  localStorage.setItem('cinder.settings', JSON.stringify(next))
  setSettingsSignal(next)
}

// Servers. Several are kept signed in and one of them is in use. The same user on the same server is one entry:
// signing in again only renews its token.
const parse = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') } catch { return null } }
const withServer = (l: Session[], s: Session) => { const i = l.findIndex((x) => x.server === s.server && x.userId === s.userId); return i < 0 ? [...l, s] : l.with(i, s) }
// The demo library has no address, and is not there the next time. The server in use counts even when the list lacks
// it: versions up to 0.8 kept only that one.
const last = parse('cinder.session') as Session | null, inUse = last?.server ? last : null
const listed = parse('cinder.servers'), kept = Array.isArray(listed) ? (listed as Session[]).filter((s) => s?.server) : []
const [servers, setServersSignal] = createSignal<Session[]>(inUse ? withServer(kept, inUse) : kept)
const [session, setSessionSignal] = createSignal<Session | null>(inUse ?? kept[0] ?? null)
export { servers, session }
function saveServers(l: Session[]) { localStorage.setItem('cinder.servers', JSON.stringify(l)); setServersSignal(l) }

let client: MediaServer | null = null, demo: MediaServer | undefined
/** Ends what is still being read from the server in use. */
let leaving = new AbortController()
/** Answers for the demo library. */
export function useServer(s: MediaServer) { demo = s }
/** Goes over to this server, which needs no password once it is saved, or to the sign-in screen. */
export function setSession(s: Session | null) {
  // A film that plays still tells the server it came from where it stopped.
  setStack([])
  if (s) { saveServers(withServer(servers(), s)); localStorage.setItem('cinder.session', JSON.stringify(s)) } else localStorage.removeItem('cinder.session')
  leaving.abort(); leaving = new AbortController()
  client = null
  forgetAll()
  setSessionSignal(s)
}
/** Forgets a saved server. When it is the one in use, the first of the others takes its place. */
export function removeServer(s: Session) {
  saveServers(servers().filter((x) => x !== s))
  if (session() === s) setSession(servers()[0] ?? null)
}
/** A sign-in that ran out takes only its own server away. Many requests say so at once, and some only when another server is in use. */
function expired(s: Session) {
  if (!servers().includes(s)) return
  localStorage.setItem(LAST_SERVER, s.server)
  toast(t('sessionExpired', s.serverName)); removeServer(s)
}
export const server = (): MediaServer => (client ??= (() => { const s = session()!; return !s.server && demo ? demo : createEmby(s, () => expired(s), leaving.signal) })())
/** Ids are only unique within one server. */
export const onServer = (id: string) => `${session()?.server}|${id}`

export const LAST_SERVER = 'cinder.lastServer'
export type SignInProblem = 'badLogin' | 'noServer'
const [signingIn, setSigningIn] = createSignal(false)
const [signInProblem, setSignInProblem] = createSignal<SignInProblem>()
export { signingIn, signInProblem }

let attempt = 0
/** The one way in, for the sign-in screen and for `npm run server`. */
export async function connect(host: string, user: string, password: string) {
  if (signingIn() || !host.trim()) return
  const mine = ++attempt
  setSigningIn(true); setSignInProblem(undefined)
  try {
    const s = await signIn(host, user.trim(), password)
    if (mine !== attempt) return
    localStorage.setItem(LAST_SERVER, s.server)
    setSession(s)
  } catch (e) {
    if (mine === attempt) setSignInProblem(e instanceof HttpError && (e.status === 401 || e.status === 403) ? 'badLogin' : 'noServer')
  } finally { if (mine === attempt) setSigningIn(false) }
}
/** A sign-in that is under way no longer counts. */
export function cancelSignIn() { attempt++; setSigningIn(false); setSignInProblem(undefined) }

// Screens above the tabs. Lower ones stay mounted so Back returns to exactly where the user was.
export type Screen = { key: number; from: Element | null } & ({ name: 'signIn' } | { name: 'detail'; item: Item } | { name: 'library'; view: Item; among: Item[] } | { name: 'player'; item: Item; start: number; sourceId?: string })
type NewScreen = { name: 'signIn' } | { name: 'detail'; item: Item } | { name: 'library'; view: Item; among: Item[] } | { name: 'player'; item: Item; start: number; sourceId?: string }
const [stack, setStack] = createSignal<Screen[]>([])
export { stack }
let serial = 0
/** What is covered or closed stays built, but must not get the next key. */
const letGo = () => { const a = document.activeElement; if (a instanceof HTMLElement && isOff(a)) a.blur() }
export const push = (s: NewScreen) => { setStack((l) => [...l, { ...s, key: ++serial, from: document.activeElement } as Screen]); letGo() }
export const replaceTop = (s: NewScreen) => setStack((l) => [...l.slice(0, -1), { ...s, key: ++serial, from: l.at(-1)?.from ?? null } as Screen])
export function pop() {
  const top = stack().at(-1)
  if (!top) return false
  setStack((l) => l.slice(0, -1))
  letGo()
  queueMicrotask(() => { if (top.from instanceof HTMLElement && top.from.isConnected) top.from.focus({ preventScroll: true }); else recover() })
  return true
}

/** Bumped when watched state changes, so lists showing it reload. */
const [libraryVersion, setLibraryVersion] = createSignal(0)
export { libraryVersion }
export const touchLibrary = () => { outdateAll(); setLibraryVersion((n) => n + 1) }
/** Bumped when a favorite is added or removed. */
const [favoritesVersion, setFavoritesVersion] = createSignal(0)
export { favoritesVersion }
export const touchFavorites = () => { outdateAll(); setFavoritesVersion((n) => n + 1) }

const [toastText, setToast] = createSignal('')
export { toastText }
let toastTimer = 0
export function toast(m: string) { setToast(m); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => setToast(''), 3200) }
