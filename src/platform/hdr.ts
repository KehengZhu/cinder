// Lifts dark HDR video by switching the TV's HDR gamma to "low", its brightest curve, while it plays.
//
// The settings service keeps SDR and HDR apart, and each picture mode, and writes to the one on screen
// unless told another. The boost therefore first checks that the TV is in HDR. The original goes back
// by name, since the TV leaves HDR the moment the video goes. If the app dies first, the saved value
// goes back at the next start.
//
// Apps may not write picture settings, so on a rooted TV the Homebrew Channel's root service does it.
import { luna, onTV } from './webos'

const SETTINGS = 'luna://com.webos.settingsservice'
const EXEC = 'luna://org.webosbrew.hbchannel.service/exec'
const KEY = 'cinder.hdr.original'
const BOOST = 'low'
const plain = (s: unknown): s is string => typeof s === 'string' && /^\w+$/.test(s)
const GAMMAS = ['low', 'medium', 'high1', 'high2', 'mediumHavingLevel'] as const
type Gamma = (typeof GAMMAS)[number]

interface Picture { gamma: Gamma; mode: string; input: string; hdr: boolean }
type Saved = Pick<Picture, 'gamma' | 'mode' | 'input'>
interface Reply { returnValue?: boolean; settings?: { gamma?: string }; dimension?: { dynamicRange?: string; pictureMode?: string; input?: string } }

// The reply names the dynamic range only when a key that depends on it, such as pictureMode, is asked for.
const READ = { category: 'picture', keys: ['gamma', 'pictureMode'] }
const READ_COMMAND = `luna-send -n 1 ${SETTINGS}/getSystemSettings '${JSON.stringify(READ)}'`
const write = (gamma: Gamma) => ({ category: 'picture', settings: { gamma } })
// Every command that can ever run as root, spelled out ahead of time. Each looks for HDR again itself.
const WRITE_COMMANDS = Object.fromEntries(GAMMAS.map((g) => [g,
  `${READ_COMMAND} | grep -q '"dynamicRange": *"hdr"' && luna-send -n 1 ${SETTINGS}/setSystemSettings '${JSON.stringify(write(g))}'`,
])) as Record<Gamma, string>

async function asRoot(command: string): Promise<Reply | null> {
  const r = await luna(EXEC, { command }, 6000)
  if (!r?.returnValue || typeof r.stdoutString !== 'string') return null
  try { return JSON.parse(r.stdoutString) as Reply } catch { return null }
}

const named = (method: string, s: Saved, params: object) => `luna-send -n 1 ${SETTINGS}/${method} '${JSON.stringify({ category: 'picture', dimension: { input: s.input, pictureMode: s.mode }, ...params })}'`

async function read(): Promise<Picture | null> {
  let r = (await luna(`${SETTINGS}/getSystemSettings`, READ)) as Reply | null
  if (!r?.returnValue) r = await asRoot(READ_COMMAND)
  const gamma = GAMMAS.find((g) => g === r?.settings?.gamma), d = r?.dimension
  if (!gamma || !d?.pictureMode) return null
  return { gamma, mode: d.pictureMode, input: d.input ?? '', hdr: d.dynamicRange === 'hdr' }
}

const setGamma = async (g: Gamma) => (await asRoot(WRITE_COMMANDS[g]))?.returnValue === true

function saved(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null
    return s && GAMMAS.includes(s.gamma) && plain(s.mode) && plain(s.input) ? s : null
  } catch { return null }
}

/** Puts the original back into the picture mode it came from. */
async function putBack(): Promise<void> {
  const s = saved()
  if (!s) return
  const now = (await asRoot(named('getSystemSettings', s, { keys: ['gamma'] })))?.settings?.gamma
  // Anything but the boost means the user picked a gamma since, and theirs stands.
  if (now && (now !== BOOST || (await asRoot(named('setSystemSettings', s, { settings: { gamma: s.gamma } })))?.returnValue)) localStorage.removeItem(KEY)
}

// One change at a time, so a quick stop cannot overtake the start before it.
let queue: Promise<void> = Promise.resolve()
const run = (job: () => Promise<void>) => (queue = queue.then(job).catch(() => {}))
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
let wanted = false

/** Call once an HDR video is playing. The TV takes a moment to switch to HDR, so this waits for it. */
export function beginHdrBoost(): Promise<void> {
  if (!onTV) return Promise.resolve()
  wanted = true
  return run(async () => {
    for (let i = 0; i < 12 && wanted; i++) {
      const now = await read()
      if (!now) return
      if (now.hdr) {
        await putBack()
        const { gamma, mode, input } = (await read()) ?? now
        // One slot: a value still waiting for another picture mode must not be lost.
        if (!wanted || gamma === BOOST || saved()) return
        localStorage.setItem(KEY, JSON.stringify({ gamma, mode, input } satisfies Saved))
        if (!(await setGamma(BOOST)) && (await read())?.gamma === gamma) localStorage.removeItem(KEY)
        return
      }
      await wait(500)
    }
  })
}

/** Call when the video ends. */
export function endHdrBoost(): Promise<void> {
  wanted = false
  return onTV ? run(putBack) : Promise.resolve()
}

/** Call at app start, for a value left behind by a crash. */
export function restoreHdr(): Promise<void> {
  return onTV && saved() ? run(putBack) : Promise.resolve()
}
