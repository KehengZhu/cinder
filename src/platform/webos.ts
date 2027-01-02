import { createSignal } from 'solid-js'

// Luna bus access. Everything resolves to null off the TV so the app also runs in a desktop browser.
interface Bridge { onservicecallback: (msg: string) => void; call(uri: string, payload: string): void; cancel(): void }
declare global { interface Window { PalmServiceBridge?: new () => Bridge; webOSSystem?: { platformBack?: () => void; launchParams?: string }; PalmSystem?: { platformBack?: () => void; launchParams?: string } } }

export const onTV = typeof window.PalmServiceBridge !== 'undefined'

export type LunaReply = { returnValue?: boolean; errorText?: string } & Record<string, unknown>

// Held until each reply arrives: a bridge that is garbage collected never answers.
const pending = new Set<Bridge>()

export function luna(uri: string, params: object = {}, timeout = 4000): Promise<LunaReply | null> {
  if (!window.PalmServiceBridge) return Promise.resolve(null)
  const Ctor = window.PalmServiceBridge
  return new Promise((resolve) => {
    const b = new Ctor()
    pending.add(b)
    const done = (r: LunaReply | null) => { clearTimeout(timer); pending.delete(b); resolve(r) }
    const timer = setTimeout(() => { b.cancel(); done(null) }, timeout)
    b.onservicecallback = (msg) => { try { done(JSON.parse(msg)) } catch { done(null) } }
    b.call(uri, JSON.stringify(params))
  })
}

/**
 * Whether the TV shows Dolby Vision. Asked for at the start and whenever Cinder comes back to the front, since a rooted TV can have
 * it turned on or off in between. A file that has nothing else is of no use without it.
 */
const [dolbyVision, setDolbyVision] = createSignal(false)
export { dolbyVision }
const DOLBY = 'tv.config.supportDolbyHDRContents'
export async function findDolbyVision() {
  const r = await luna('luna://com.webos.service.config/getConfigs', { configNames: [DOLBY] })
  if (r?.returnValue) setDolbyVision((r.configs as Record<string, unknown> | undefined)?.[DOLBY] === true)
}

/** Leaves the app the way webOS expects from the first screen. */
export function exitApp() {
  const sys = window.webOSSystem ?? window.PalmSystem
  if (sys?.platformBack) sys.platformBack()
  else window.close()
}

/** Hands over the parameters the app was started with, now and each time it is launched again. */
export function onLaunch(f: (params: Record<string, unknown>) => void) {
  const pass = (raw: unknown) => {
    try { const p = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw; if (p && typeof p === 'object') f(p as Record<string, unknown>) } catch { /* Not ours. */ }
  }
  pass((window.webOSSystem ?? window.PalmSystem)?.launchParams)
  document.addEventListener('webOSRelaunch', (e) => pass((e as CustomEvent).detail))
}
