import { createSignal } from 'solid-js'
import { isOff, recover } from '../nav/focus'
import type { Item, MediaServer, Session } from '../api/types'
import { createEmby, HttpError, signIn } from '../api/emby'
import { forgetAll, outdateAll } from './cache'

const read = <T>(k: string, d: T): T => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) ?? 'null') } } catch { return d } }

// Settings
const defaults = { preferSdr: true, hdrBoost: false, autoNext: true, audioLang: '', subtitleLang: 'dual', tmdbKey: '', subtitleKey: '' }
export type Settings = typeof defaults
const [settings, setSettingsSignal] = createSignal<Settings>(read('cinder.settings', defaults))
export { settings }
export function updateSettings(p: Partial<Settings>) {
  const next = { ...settings(), ...p }
  localStorage.setItem('cinder.settings', JSON.stringify(next))
  setSettingsSignal(next)
}

// Session
const stored = localStorage.getItem('cinder.session')
const [session, setSessionSignal] = createSignal<Session | null>(stored ? JSON.parse(stored) : null)
export { session }
let client: MediaServer | null = null
export function useServer(s: MediaServer) { client = s }
export function setSession(s: Session | null) {
  if (s) localStorage.setItem('cinder.session', JSON.stringify(s))
  else localStorage.removeItem('cinder.session')
  client = null
  forgetAll()
  setStack([])
  setSessionSignal(s)
}

export const LAST_SERVER = 'cinder.lastServer'
export type SignInProblem = 'badLogin' | 'noServer'
const [signingIn, setSigningIn] = createSignal(false)
const [signInProblem, setSignInProblem] = createSignal<SignInProblem>()
export { signingIn, signInProblem }

/** The one way in, for the sign-in screen and for `npm run server`. */
export async function connect(host: string, user: string, password: string) {
  if (signingIn() || !host.trim()) return
  setSigningIn(true); setSignInProblem(undefined)
  try {
    const s = await signIn(host, user.trim(), password)
    localStorage.setItem(LAST_SERVER, s.server)
    setSession(s)
  } catch (e) {
    setSignInProblem(e instanceof HttpError && (e.status === 401 || e.status === 403) ? 'badLogin' : 'noServer')
  } finally { setSigningIn(false) }
}

export const server = (): MediaServer => (client ??= createEmby(session()!, () => setSession(null)))

// Screens above the tabs. Lower ones stay mounted so Back returns to exactly where the user was.
export type Screen = { key: number; from: Element | null } & ({ name: 'detail'; item: Item } | { name: 'library'; view: Item; among: Item[] } | { name: 'player'; item: Item; start: number; sourceId?: string })
type NewScreen = { name: 'detail'; item: Item } | { name: 'library'; view: Item; among: Item[] } | { name: 'player'; item: Item; start: number; sourceId?: string }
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
