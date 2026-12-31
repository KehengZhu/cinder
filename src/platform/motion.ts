// Turns the TV's motion interpolation (TruMotion) off for this app while a film plays faster at a
// speed that fits the screen, and back on after.
//
// At normal speed interpolation is what makes a film glide. At 1.25x it doesn't keep up. Measured from
// video of a 65QNED85T with a 23.976 fps clip:
// - SDR, 240 fps video, the first seconds after a speed change: the pace swung between half and one and
//   a half times the right one several times a second. "Off" was the steadiest of five settings.
// - 4K HDR10: at 1x interpolation is near perfect (1 ms rms off an even pace). At 1.2x to 1.26x the
//   error is that of plain 30 Hz pictures (about 10 ms) in every mode, also with de-judder at 10 and
//   Real Cinema off. So 1.25x can be even, but not as smooth as 1x.
// The TV keeps this setting per app and per picture mode, so other apps never notice. The mode is
// named in every call: the TV leaves HDR the moment the video goes, before anything could be undone.
import { luna, onTV } from './webos'

const SETTINGS = 'luna://com.webos.settingsservice'
const EXEC = 'luna://org.webosbrew.hbchannel.service/exec'
const APP = 'app.cinder.tv'
const KEY = 'cinder.motion.original'
const MODES = ['off', 'cinemaClear', 'natural', 'smooth', 'user', 'clear'] as const
type Mode = (typeof MODES)[number]

/** Mode is missing when the TV's own default applies. */
interface Saved { mode?: Mode; input: string; screen: string }
interface Reply { returnValue?: boolean; errorText?: string; settings?: { truMotionMode?: string; pictureMode?: string }; dimension?: { input?: string } }

// These names go into a command that runs as root.
const plain = (s: unknown): s is string => typeof s === 'string' && /^\w+$/.test(s)

async function asRoot(method: string, params: object): Promise<Reply | null> {
  const r = await luna(EXEC, { command: `luna-send -n 1 ${SETTINGS}/${method} '${JSON.stringify({ category: 'picture', ...params })}'` }, 6000)
  if (!r?.returnValue || typeof r.stdoutString !== 'string') return null
  try { return JSON.parse(r.stdoutString) as Reply } catch { return null }
}
const here = (s: Pick<Saved, 'input' | 'screen'>) => ({ app_id: APP, dimension: { input: s.input, pictureMode: s.screen } })

/** The picture mode on screen. */
async function onScreen() {
  const r = await asRoot('getSystemSettings', { keys: ['pictureMode'] }), input = r?.dimension?.input, screen = r?.settings?.pictureMode
  return plain(input) && plain(screen) ? { input, screen } : null
}

/** This app's interpolation in that picture mode. Null when it can't be told. */
async function read(at: Pick<Saved, 'input' | 'screen'>): Promise<Saved | null> {
  const r = await asRoot('getSystemSettings', { keys: ['truMotionMode'], ...here(at) }), mode = r?.settings?.truMotionMode as Mode | undefined
  if (mode) return MODES.includes(mode) ? { ...at, mode } : null
  return /no matched result/i.test(r?.errorText ?? '') ? { ...at } : null
}

const write = async (at: Saved, mode?: Mode) => !!(await (mode ? asRoot('setSystemSettings', { settings: { truMotionMode: mode }, ...here(at) }) : asRoot('deleteSystemSettings', { keys: ['truMotionMode'], ...here(at) })))?.returnValue

function saved(): Saved[] {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Saved[]
    return l.filter((s) => plain(s.input) && plain(s.screen) && (!s.mode || MODES.includes(s.mode)))
  } catch { return [] }
}
const save = (l: Saved[]) => (l.length ? localStorage.setItem(KEY, JSON.stringify(l)) : localStorage.removeItem(KEY))
const without = (x: Saved) => saved().filter((s) => s.input !== x.input || s.screen !== x.screen)

async function putBack(): Promise<void> {
  for (const was of saved()) {
    const now = await read(was)
    // Anything but "off" means the user picked a setting since, and theirs stands.
    if (now && (now.mode !== 'off' || (await write(was, was.mode)))) save(without(was))
  }
}

// One change at a time, so a quick stop cannot overtake the start before it.
let queue: Promise<void> = Promise.resolve()
const run = (job: () => Promise<void>) => (queue = queue.then(job).catch(() => {}))
let wanted = false

/** Call while the video is on screen. */
export function beginSteadyMotion(): Promise<void> {
  if (!onTV) return Promise.resolve()
  wanted = true
  return run(async () => {
    const at = await onScreen(), now = at && (await read(at))
    if (!wanted || !now || now.mode === 'off') return
    save([...without(now), now])
    if (!(await write(now, 'off'))) save(without(now))
  })
}

/** Call at normal speed, when the video ends, and at app start for what a sudden exit left behind. */
export function endSteadyMotion(): Promise<void> {
  wanted = false
  return onTV ? run(putBack) : Promise.resolve()
}
