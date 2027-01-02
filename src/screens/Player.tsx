import { batch, createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js'
import type { Item, MediaSource, MediaStream } from '../api/types'
import { fileBitrate, opens, remember } from '../api/versions'
import { focus, isBack, KEY, onKeys } from '../nav/focus'
import { beginHdrBoost, endHdrBoost } from '../platform/hdr'
import { beginSteadyMotion, endSteadyMotion } from '../platform/motion'
import { onTV } from '../platform/webos'
import { Engine } from '../player/engine'
import { fitsScreen, RATES, realRate } from '../player/rates'
import { Pictures } from '../player/pgs'
import { containerOf, keepUnindexed, lend, loanOf } from '../player/lend'
import { chooseSource, keepRefused } from '../player/source'
import { describe, isHdr, keepTrack, keptTrack, streamsOf, trackKey } from '../player/tracks'
import { findOnline, type Group, isChinese, isWhole, keepOnline, keptOnline, onlineCues, type OnlineProblem, onlineTrack, type OnlineTrack, problemOf } from '../player/online'
import { CHINESE, chineseOf, englishOf, fallback, findPair, isBilingual, isText, layout, loadCues, rank, shows, unclear, type Line, type Pair } from '../player/subtitles'
import { Scrub } from '../player/scrub'
import { whenCalm } from '../ui/calm'
import { cuesAt, type Cue } from '../player/vtt'
import { ranDry, ranWell } from '../state/speed'
import { onServer, pop, replaceTop, server, settings, toast, touchLibrary, updateSettings } from '../state/app'
import { lang, t } from '../state/i18n'
import * as art from '../ui/art'
import { Icon, Img, Menu, Press, type Choice } from '../ui/kit'
import '../styles/player.css'

const HIDE_MS = 4000
const PEEK_MS = 1500
/** The TV passes Back on when it is let go. Controls that went away by themselves in the meantime, or just before, are what it was meant for. */
const JUST_GONE_MS = 1500
/** The controls are drawn for the first time once nothing has moved for so long, and then kept for so long. */
const GLIMPSE_AFTER_MS = 200, GLIMPSE_MS = 500
const REPORT_MS = 10_000
const SEEK_SETTLE_MS = 4000
const NEXT_CARD_S = 30
const STOPGAP_MS = 1500
const WARM_NEXT_AT = 0.4
const TRACK_WIDTH = 1760
const CLOCK_MS = 5000
/** So many stops in one film mean that the line is too slow for it, so long without one that it is not. */
const STOPS = 3, SMOOTH_S = 600, SETTLED_MS = 15_000
/** Subtitles shown for each language after More, and how many are tried for one that is whole. */
const MORE = 5, TRIES = 2
/** How many other files of a title are tried when the TV refuses one. */
const OTHERS = 2
/** A start that fails after this long failed at the server: it gave up getting the file from where it is kept. That works a moment later. */
const GATE_MS = 8000, STARTS = 3, ASKING_MS = 20_000

// Speed carries over from one episode to the next, but not to the next thing chosen by hand.
let carriedRate = 1

type Osd = 'hidden' | 'peek' | 'full'
type Panel = 'speed' | 'audio' | 'subtitles' | 'online'

export default function Player(p: { item: Item; start: number; sourceId?: string }) {
  let video!: HTMLVideoElement, sink!: HTMLDivElement, scrub!: HTMLDivElement, root!: HTMLDivElement
  let engine: Engine
  const [item, setItem] = createSignal<Item>(p.item)
  const [source, setSource] = createSignal<MediaSource>()
  const [next, setNext] = createSignal<Item>()
  const [problem, setProblem] = createSignal<'cantPlay' | 'failed'>()
  const [osd, setOsd] = createSignal<Osd>('hidden')
  const [panel, setPanel] = createSignal<Panel>()
  const [paused, setPaused] = createSignal(false)
  const [busy, setBusy] = createSignal(true)
  const [shown, setShown] = createSignal(false)
  const [time, setTime] = createSignal(p.start)
  const [length, setLength] = createSignal(art.seconds(p.item.RunTimeTicks))
  const [target, setTarget] = createSignal<number>()
  const [rate, setRate] = createSignal(1)
  const [audio, setAudio] = createSignal<MediaStream>()
  const [subtitle, setSubtitle] = createSignal<MediaStream>()
  const [lower, setLower] = createSignal<MediaStream>()
  const [lines, setLines] = createSignal<Line[]>([])
  const [waiting, setWaiting] = createSignal(false)
  /** Subtitles from the internet: those in use, and what was found last. */
  const [online, setOnline] = createSignal<OnlineTrack[]>([])
  const [found, setFound] = createSignal<Record<Group, OnlineTrack[]> | 'looking' | OnlineProblem>(), [more, setMore] = createSignal(false)
  /** Moves on while the film is paused, and the end time with it. */
  const [clock, setClock] = createSignal(0)

  const wantedRate = carriedRate
  carriedRate = 1
  let canSteady = onTV, opened = false
  let alive = true, warned = false, started = false, primed = false, boosted = false, retried = false
  let session = '', address = '', lastTime = p.start
  /** Files of this title that the TV would not open. */
  const refused = new Set<string>()
  /** Those of them the server failed to give, and how often a start of the present one was tried, and when last. */
  const missed = new Set<string>()
  let starts = 0, startedAt = 0, asking = false
  /** Where the film last started, was moved to or stopped for want of data, and how often the last happened. */
  let smoothFrom = 0, stops = 0, moved = 0
  let cues: Cue[] = [], under: Cue[] = [], drawn = '', warmed = false, nativeOn = false, subtitleJob = 0, onlineJob = 0
  let hideTimer = 0, settleTimer = 0, goneAt = -Infinity
  let pictures: Pictures | undefined, picturesIn!: HTMLDivElement

  const audios = createMemo(() => describe(source() ? streamsOf(source()!, 'Audio') : []))
  const inFile = () => (source() ? streamsOf(source()!, 'Subtitle') : [])
  /** Files of this item, and the Chinese subtitles this one gets from another of them when it has none to show. */
  const [files, setFiles] = createSignal<MediaSource[]>([]), [lent, setLent] = createSignal<MediaStream[]>([])
  const tracks = () => [...inFile(), ...lent()]
  const subtitles = createMemo(() => describe([...online().map((x) => x.stream), ...tracks()]))
  /** As the menu lists them: those found online, the one chosen by hand for this file, then by language. Names keep the numbers they have in the file. */
  const listed = () => {
    const mine = source() && keptTrack(onServer(source()!.Id)), place = (s: MediaStream) => (onlineTrack(s) ? -2 : s.Index === mine ? -1 : rank(s))
    return [...subtitles()].sort((a, b) => place(a.stream) - place(b.stream))
  }
  const at = () => target() ?? time()
  /** Moves the bar. While a key is held this runs in every frame, so it touches nothing that has to be laid out. */
  let bar: HTMLElement | undefined, knob: HTMLDivElement | undefined, when: HTMLDivElement | undefined
  const drawBar = (s: number) => {
    if (!bar || !knob || !when) return
    const f = length() ? Math.min(1, s / length()) : 0, x = f * TRACK_WIDTH
    bar.style.transform = `translateX(${x - TRACK_WIDTH}px)`
    knob.style.transform = `translateX(${x}px)`
    when.style.transform = `translateX(${Math.max(60 - x, Math.min(0, TRACK_WIDTH - 60 - x))}px)`
  }

  // ---- Server ----
  const report = (kind: 'start' | 'progress' | 'stop') => {
    const s = source()
    if (!s || (!started && kind !== 'start')) return Promise.resolve()
    return server().report(kind, {
      itemId: p.item.Id, sourceId: s.Id, playSessionId: session, positionTicks: lastTime * art.TICKS, paused: paused(), rate: real(rate()),
      audioIndex: audio()?.Index, subtitleIndex: subtitle() && !onlineTrack(subtitle()!) && !loanOf(subtitle()!) ? subtitle()!.Index : -1,
    }).catch(() => {})
  }

  async function open(startAt: number) {
    setProblem(undefined); setBusy(true)
    try {
      const [full, info] = await Promise.all([server().item(p.item.Id), server().playback(p.item.Id)])
      if (!alive) return
      const s = chooseSource((info.sources.length ? info.sources : full.MediaSources ?? []).filter((x) => !refused.has(x.Id) && (!refused.size || opens(x))), p.sourceId)
      setItem(full)
      if (!s) return fail(missed.size ? 'failed' : 'cantPlay')
      if (refused.size) toast(t('otherVersion'))
      session = info.playSessionId
      const again = (x?: MediaStream) => (x && !onlineTrack(x) ? tracks().find((y) => y.Index === x.Index) : x)
      batch(() => {
        setSource(s); setFiles(info.sources); setLent(lend(s, info.sources))
        // The tracks in use, as this answer has them.
        setSubtitle(again); setLower(again)
        if (!opened) setOnline(keptOnline(s.Id))
      })
      setLength(art.seconds(s.RunTimeTicks ?? full.RunTimeTicks))
      // Asked for before the picture, so a slow server gets a head start.
      const w = firstSubtitle()
      for (const x of [w?.main, w?.second]) if (x && isText(x) && !loanOf(x)) cuesOf(x).catch(() => {})
      address = server().streamUrl(full.Id, s, session)
      starts++; startedAt = performance.now()
      engine.load(address, startAt, canSteady && (rate() !== 1 || wantedRate !== 1))
    } catch { if (alive) fail('failed') }
  }

  /** After a start that failed: the same file when the server was at fault, else another one. */
  async function startAgain(file: string, late: boolean) {
    if (asking) return
    asking = true; setBusy(true)
    const answers = await fetch(address, { cache: 'no-store', headers: { Range: 'bytes=0-1' }, signal: AbortSignal.timeout(ASKING_MS) }).then((r) => { void r.body?.cancel(); return r.ok }, () => false)
    asking = false
    if (!alive) return
    if ((late || !answers) && starts < STARTS) return void open(lastTime)
    if (!answers) missed.add(file)
    if (refused.size < OTHERS) { refused.add(file); starts = 0; return void open(lastTime) }
    fail(answers ? 'cantPlay' : 'failed')
  }

  async function findNext() {
    if (p.item.Type !== 'Episode' || !p.item.SeriesId) return
    try {
      const all = await server().episodes(p.item.SeriesId)
      const i = all.findIndex((e) => e.Id === p.item.Id)
      if (alive && i >= 0) setNext(all[i + 1])
    } catch { /* The button just stays away. */ }
  }

  function playNext() {
    const n = next()
    if (!n) return
    carriedRate = rate()
    replaceTop({ name: 'player', item: n, start: 0 })
  }

  function fail(kind: 'cantPlay' | 'failed') {
    setBusy(false); setPanel(undefined); setOsd('hidden'); setProblem(kind)
    queueMicrotask(() => focus(root.querySelector<HTMLElement>('.problem [data-f]')))
  }

  // ---- Playback ----
  const toggle = () => { if (video.paused) void video.play().catch(() => {}); else video.pause() }

  function seekTo(s: number) {
    clearTimeout(settleTimer)
    nudger.active = false
    setTarget(s)
    lastTime = s
    video.currentTime = s
    settleTimer = window.setTimeout(() => setTarget(undefined), SEEK_SETTLE_MS)
  }

  const nudger = new Scrub({
    now: at, length, draw: (x) => drawBar(x), aim: setTarget,
    seek: (x) => { seekTo(x); poke() },
  })
  function nudge(key: number, step: -1 | 1, repeat: boolean) {
    clearTimeout(settleTimer)
    nudger.press(key, step, repeat)
    if (osd() === 'hidden') setOsd('peek')
    poke()
  }

  /** rate() is the speed shown. This is the one played, matched to the film's frame rate. */
  const fps = () => { const v = source()?.MediaStreams?.find((m) => m.Type === 'Video'); return v?.RealFrameRate || v?.AverageFrameRate }
  const real = (r: number) => realRate(r, fps())
  /** Opens the same file again at this point. Tracks, subtitles and speed carry over. */
  function reopen(steady: boolean) {
    const from = lastTime
    primed = false; nativeOn = false
    clearTimeout(settleTimer)
    setBusy(true); setTarget(from)
    settleTimer = window.setTimeout(() => setTarget(undefined), SEEK_SETTLE_MS)
    engine.reload(from, steady)
  }
  async function changeRate(r: number) {
    const before = rate()
    setRate(r)
    // The file is opened again for steady speeds, and prime() then sets the speed.
    if (r !== 1 && canSteady && !engine.steady) return reopen(true)
    if (await engine.setRate(real(r))) {
      void (r > 1 && fitsScreen(real(r), fps()) ? beginSteadyMotion() : endSteadyMotion())
      void report('progress')
      return
    }
    if (alive && rate() === r) { setRate(before); toast(t('speedFailed')) }
  }

  async function changeAudio(s: MediaStream, byHand: boolean) {
    const nth = audios().findIndex((x) => x.stream === s)
    const ok = await engine.setAudio(nth)
    if (!alive) return
    if (ok) { setAudio(s); if (byHand) { updateSettings({ audioLang: trackKey(s) }); void report('progress') } }
    else if (byHand) toast(t('audioFailed'))
  }

  const cuesOf = (s: MediaStream) => onlineTrack(s) ? onlineCues(onlineTrack(s)!, p.item.Id, source()!.Id) : loadCues(onServer(`${source()!.Id}:${s.Index}`), server().subtitleUrl(p.item.Id, source()!.Id, s.Index))
  const native = async (s: MediaStream) => {
    const nth = inFile().filter((x) => !x.IsExternal).indexOf(s)
    return nth >= 0 && await engine.setNativeSubtitle(nth)
  }

  async function changeSubtitle(s: MediaStream | undefined, byHand: boolean, second?: MediaStream) {
    const job = ++subtitleJob
    if (byHand) onlineJob++
    const current = () => alive && job === subtitleJob
    cues = []; under = []; setLines([]); setWaiting(false); setSubtitle(s); setLower(second)
    pictures?.close(); pictures = undefined
    if (nativeOn) { nativeOn = false; await engine.setNativeSubtitle(null) }
    if (!s || !current()) return
    const loan = loanOf(s)
    if (loan || !isText(s)) {
      if (loan || shows(s, containerOf(source()!))) {
        // The film starts on its own, so what it takes to read the file's index is only told once it does.
        const mine = pictures = new Pictures(picturesIn), slow = window.setTimeout(() => { if (current()) setWaiting(true) }, STOPGAP_MS)
        const ok = await (loan ? mine.open(server().streamUrl(p.item.Id, loan.source, session), loan.nth) : mine.open(address, inFile().filter((x) => !x.IsExternal).indexOf(s)))
        clearTimeout(slow)
        if (!current()) return mine.close()
        setWaiting(false)
        if (ok) return
        mine.close(); pictures = undefined
        if (ok === false) {
          // Known for the next time. Until then another file may have them.
          keepUnindexed(loan?.source ?? source()!)
          setLent(lend(source()!, files()))
          const other = rank(s) < 3 && fallback(lent(), settings().subtitleLang === 'dual')
          if (other) return changeSubtitle(other, byHand)
        }
        if (loan) { setSubtitle(undefined); return toast(t('subtitlesFailed')) }
      }
      const ok = await native(s)
      if (ok) { nativeOn = true; if (current() && (byHand || !warned)) { warned = true; toast(t('pictureSubtitles')) } }
      else if (current()) { setSubtitle(undefined); if (byHand) toast(t('subtitlesFailed')) }
      return
    }
    // While the server is still digging the text out, or when it has none, the TV draws the same track from the file it is playing.
    let drawing: Promise<boolean> | undefined, alone = false
    const byTV = () => (drawing ??= native(s).then((ok) => {
      if (!ok) return false
      if (current() && !cues.length) { nativeOn = true; setWaiting(false) }
      else if (!nativeOn) void engine.setNativeSubtitle(null)
      return true
    }))
    const stopgap = window.setTimeout(() => { if (current()) { setWaiting(true); void byTV() } }, STOPGAP_MS)
    if (second) cuesOf(second).then((c) => { if (current() && !alone) under = c }, () => {})
    try {
      const found = await cuesOf(s)
      if (!current()) return
      if (!found.length) throw new Error('No cues')
      cues = found
      if (second && isBilingual(found)) setLower(undefined)
      if (nativeOn) { nativeOn = false; void engine.setNativeSubtitle(null) }
    } catch {
      if (!current()) return
      // Some servers never read a file's own tracks, and answer with an empty text. The TV draws one track, not two.
      alone = true; under = []
      const ok = await byTV()
      if (!current()) return
      setLower(undefined)
      if (!ok) setSubtitle(undefined)
      if (byHand && (!ok || second)) toast(t(ok ? 'oneSubtitle' : 'subtitlesFailed'))
    } finally { clearTimeout(stopgap); if (current()) setWaiting(false) }
  }

  // A track from another file is shown by itself.
  const pair = createMemo(() => findPair(subtitles().map((x) => x.stream).filter((x) => !loanOf(x))))
  const isPair = () => { const d = pair(); return !!d && subtitle() === d.main && (!d.second || !!lower()) }
  /** The remembered choice as tracks of this file. */
  function wantedSubtitle(streams: MediaStream[], others: MediaStream[] = []): Pair | undefined {
    const want = settings().subtitleLang
    if (want === 'off') return
    if (others.length && (want === 'dual' || CHINESE.test(want))) return { main: fallback(others, want === 'dual')! }
    // Plain Chinese says nothing about which, so the one named Simplified comes before one that is called no more than that.
    const exact = CHINESE.test(want) && !/^(simplified|traditional)$/.test(want) ? undefined : streams.filter((x) => trackKey(x) === want).sort((a, b) => +!!a.IsForced - +!!b.IsForced || +isText(b) - +isText(a))[0]
    // One file says which Chinese it has and the next does not. Either is better than none, and than pictures, which the TV may not draw.
    const near = want === 'dual' ? fallback(streams, true) : CHINESE.test(want) ? fallback(streams.filter((x) => rank(x) < 3)) : undefined
    const one = exact && (isText(exact) || !near || !isText(near)) ? exact : near
    return (want === 'dual' ? findPair(streams) : undefined) ?? (one && { main: one })
  }

  /** What the film starts with. What was found online for this very file comes before what is in it. */
  function firstSubtitle(): Pair | undefined {
    const mine = online(), main = mine.find((x) => isChinese(x.found)) ?? mine[0], want = settings().subtitleLang
    const own = want === 'off' ? undefined : tracks().find((x) => x.Index === keptTrack(onServer(source()!.Id)))
    if (own) return { main: own }
    if (!main || want === 'off') return wantedSubtitle(inFile(), lent())
    if (want === 'dual' && !isChinese(main.found)) { const zh = chineseOf(inFile()); return zh ? { main: zh, second: main.stream } : { main: main.stream } }
    return { main: main.stream, second: want === 'dual' ? mine.find((x) => !isChinese(x.found))?.stream ?? englishOf(inFile()) : undefined }
  }

  // ---- Subtitles from the internet ----
  async function look() {
    setMore(false); setPanel('online')
    const had = found()
    if (had === 'looking' || typeof had === 'object') return
    setFound('looking')
    try { const r = await findOnline(item(), source()!); if (alive) setFound(r) } catch (e) { if (alive) setFound(problemOf(e)) }
  }
  /** The first of these that goes on to the end of the film, or else the one that goes furthest. */
  async function whole(list: OnlineTrack[]): Promise<OnlineTrack> {
    let best: OnlineTrack | undefined, end = -1, problem: unknown
    for (const x of list.slice(0, TRIES)) {
      try {
        const c = await cuesOf(x.stream)
        if (isWhole(c, length())) return x
        if (c.length && c.at(-1)!.end > end) { best = x; end = c.at(-1)!.end }
      } catch (e) { problem = e; break }
    }
    if (best) return best
    throw problem ?? new Error('No cues')
  }
  /**
   * Gets and shows the best of these: over English found too or from the file, or under the Chinese of the file.
   * One said to have both languages may lack the English. changeSubtitle() leaves out what comes under it when it has both.
   */
  async function takeOnline(list: OnlineTrack[], under?: OnlineTrack[] | MediaStream, over?: MediaStream) {
    const job = ++onlineJob, current = () => alive && job === onlineJob
    setWaiting(true)
    try {
      const main = await whole(list)
      if (!current()) return
      // The Chinese alone is better than nothing.
      const extra = Array.isArray(under) ? await whole(under).catch(() => undefined) : undefined
      if (!current()) return
      const second = extra?.stream ?? (Array.isArray(under) ? undefined : under), mine = extra ? [main, extra] : [main]
      setOnline((l) => [...mine, ...l.filter((x) => !mine.includes(x))])
      keepOnline(source()!.Id, mine); keepTrack(onServer(source()!.Id))
      updateSettings({ subtitleLang: second || over || main.found.language === 'both' ? 'dual' : trackKey(main.stream) })
      void (over ? changeSubtitle(over, true, main.stream) : changeSubtitle(main.stream, true, second))
    } catch (e) {
      if (!current()) return
      setWaiting(false)
      const why = problemOf(e)
      // This one comes with what to do about it.
      if (why === 'subtitleSetup' && osd() === 'full') batch(() => { setFound(why); setPanel('online') }); else toast(t(why))
    }
  }
  const count = new Intl.NumberFormat(lang() === 'zh' ? 'zh-CN' : 'en-US', { notation: 'compact', maximumFractionDigits: 1 })
  const about = ({ found: f }: OnlineTrack) => [f.exact ? t('exactMatch') : '', f.trusted ? t('trusted') : '', f.downloads ? t('downloads', count.format(f.downloads)) : '', f.name].filter(Boolean).join(' · ')
  const nameOf = (x: OnlineTrack) => (x.found.language === 'both' ? t('dual') : describe([x.stream])[0].label)
  function onlineChoices(): Choice[] {
    const f = found()
    if (!f || f === 'looking') return [{ label: t('looking'), stay: true, pick: () => {} }]
    if (typeof f === 'string') return [{ label: t(f), detail: f === 'subtitleSetup' ? t('subtitleSetupHint') : undefined, pick: () => {} }]
    const { zh, en } = f, english = englishOf(inFile()), own = chineseOf(inFile())
    const one = (x: OnlineTrack, rest: OnlineTrack[]): Choice => ({ label: nameOf(x), detail: about(x), selected: x.stream === subtitle() && (x.found.language === 'both' || !lower()), pick: () => void takeOnline(rest, x.found.language === 'both' ? english : undefined) })
    if (more()) return [...zh.slice(0, MORE), ...en.slice(0, MORE)].map((x) => one(x, [x]))
    const out: Choice[] = []
    // One that has both languages is all it takes. Else what the file has comes first, since it is in time with the film.
    if (zh[0]?.found.language !== 'both') {
      if (own && !english && en[0]) out.push({ label: t('dual'), detail: about(en[0]), selected: en[0].stream === lower(), pick: () => void takeOnline(en, undefined, own) })
      else if (zh[0] && (english || en[0])) out.push({ label: t('dual'), detail: about(zh[0]), selected: zh[0].stream === subtitle() && !!lower(), pick: () => void takeOnline(zh, english ?? en) })
    }
    if (zh[0]) out.push(one(zh[0], zh))
    if (en[0]) out.push(one(en[0], en))
    if (!out.length) return [{ label: t('noneOnline'), pick: () => {} }]
    if (zh.length > 1 || en.length > 1) out.push({ label: t('moreResults'), stay: true, pick: () => setMore(true) })
    return out
  }

  /** Has the server start on the next episode's subtitles while this one plays. */
  async function warmNext() {
    const n = next()
    if (!n || warmed) return
    warmed = true
    try {
      const info = await server().playback(n.Id)
      const s = chooseSource(info.sources)
      const w = s && wantedSubtitle(streamsOf(s, 'Subtitle'))
      for (const x of [w?.main, w?.second]) if (s && x && isText(x)) loadCues(onServer(`${s.Id}:${x.Index}`), server().subtitleUrl(n.Id, s.Id, x.Index)).catch(() => {})
    } catch { /* It loads with the episode instead. */ }
  }

  /** The choices that need a running pipeline: tracks, speed and the HDR lift. */
  function prime() {
    const list = audios(), set = settings()
    const preferred = list.find((x) => x.stream === audio()) ?? list.find((x) => set.audioLang && trackKey(x.stream) === set.audioLang) ?? list.find((x) => x.stream.Index === source()?.DefaultAudioStreamIndex) ?? list[0]
    if (preferred && list.length > 1) void changeAudio(preferred.stream, false)
    else setAudio(preferred?.stream)
    const w = opened ? (subtitle() && !cues.length ? { main: subtitle()!, second: lower() } : undefined) : firstSubtitle()
    opened = true
    if (w) void changeSubtitle(w.main, false, w.second)
    const r = rate() !== 1 ? rate() : wantedRate
    if (r !== 1) void changeRate(r); else void endSteadyMotion()
    if (set.hdrBoost && !boosted && isHdr(source()!)) { boosted = true; void beginHdrBoost() }
  }

  // ---- On-screen controls ----
  // The TV draws what was never visible only when it first shows, which would be under the first key pressed. So the
  // controls are there for a moment, too faint to see, once the film plays and whenever a button joins them.
  const [glimpse, setGlimpse] = createSignal(false)
  createEffect(() => {
    if (!shown()) return
    next(); source(); audios(); item()
    let end = 0
    const drop = whenCalm(() => { setGlimpse(true); end = window.setTimeout(() => setGlimpse(false), GLIMPSE_MS) }, GLIMPSE_AFTER_MS)
    onCleanup(() => { drop(); clearTimeout(end); setGlimpse(false) })
  })
  /** One column of pixels, stretched: the same gradient in CSS would fill a layer of 16 MB. */
  const shade = (c: HTMLCanvasElement) => {
    const g = c.getContext('2d')
    if (!g) return
    const fill = g.createLinearGradient(0, c.height, 0, 0)
    for (const [at, dark] of [[0, .82], [.3, .6], [.65, .24], [1, 0]]) fill.addColorStop(at, `rgba(0, 0, 0, ${dark})`)
    g.fillStyle = fill
    g.fillRect(0, 0, c.width, c.height)
  }
  const rest = () => focus(root.querySelector<HTMLElement>('.prompts [data-f]') ?? sink)
  function hide() { clearTimeout(hideTimer); setOsd('hidden'); rest() }
  function show() {
    if (osd() !== 'full') { setOsd('full'); focus(scrub) }
    poke()
  }
  function poke() {
    clearTimeout(hideTimer)
    if (osd() === 'hidden') return
    hideTimer = window.setTimeout(() => {
      if (panel() || nudger.active || (video.paused && osd() === 'full')) poke()
      else { hide(); goneAt = performance.now() }
    }, osd() === 'peek' ? PEEK_MS : HIDE_MS)
  }

  onCleanup(onKeys((e) => {
    const c = e.keyCode
    if (c === KEY.play || c === KEY.pause || c === 179) {
      if (e.repeat || problem()) return true
      if (c === 179) toggle(); else if (c === KEY.play) void video.play().catch(() => {}); else video.pause()
      show()
      return true
    }
    if (c === KEY.stop) { pop(); return true }
    if (problem()) { if (isBack(e)) { pop(); return true } return }
    if (panel()) return
    if (c === KEY.rewind || c === KEY.forward) { nudge(c, c === KEY.forward ? 1 : -1, e.repeat); return true }
    if (isBack(e)) {
      if (e.repeat) return true
      nudger.drop()
      if (osd() !== 'hidden') hide()
      else if (performance.now() - goneAt < JUST_GONE_MS) goneAt = -Infinity
      else pop()
      return true
    }
    const full = osd() === 'full', loose = !root.contains(document.activeElement)
    const onScrub = !full || loose || document.activeElement === scrub || document.activeElement === sink
    if (c === 37 || c === 39) {
      if (!onScrub) { poke(); return }
      nudge(c, c === 39 ? 1 : -1, e.repeat)
      return true
    }
    if (c === 38 || c === 40) {
      // Down on the bar puts the controls away. Holding it stops at the bar, or they would come and go.
      const holding = c === 40 && e.repeat
      if (!full) { if (!holding) show(); return true }
      if (c === 40 && onScrub && !loose) { if (holding) poke(); else hide(); return true }
      poke()
      if (loose) { focus(scrub); return true }
      return
    }
    if (c === KEY.ok && onScrub) {
      if (e.repeat) return true
      if (nudger.active) nudger.now(); else { toggle(); show() }
      return true
    }
  }))

  function onPointer(e: MouseEvent) {
    if (problem() || panel() || (!e.movementX && !e.movementY)) return
    show()
  }
  function onRootClick(e: MouseEvent) {
    if (problem() || panel() || (e.target as Element).closest('[data-f], .menu')) return
    toggle(); show()
  }

  // ---- Prompts ----
  const marker = (type: string) => item().Chapters?.find((c) => c.MarkerType === type)
  const intro = createMemo(() => {
    const a = marker('IntroStart'), b = marker('IntroEnd')
    return a && b ? { from: art.seconds(a.StartPositionTicks), to: art.seconds(b.StartPositionTicks) } : undefined
  })
  const inIntro = createMemo(() => { const i = intro(); return !!i && shown() && time() >= i.from && time() < i.to - 1 })
  const nearEnd = createMemo(() => {
    if (!next() || !settings().autoNext || !shown() || length() < 300) return false
    const credits = marker('CreditsStart')
    return time() >= (credits ? art.seconds(credits.StartPositionTicks) : length() - NEXT_CARD_S)
  })
  // A prompt takes focus while nothing else is up, so OK answers it. One that leaves gives focus back.
  createEffect(on([inIntro, nearEnd], () => queueMicrotask(() => {
    if (!alive || panel() || problem()) return
    if (osd() !== 'full') rest()
    else if (!root.contains(document.activeElement)) focus(scrub)
  }), { defer: true }))

  onMount(() => {
    engine = new Engine(video)
    const ev = (n: string, f: () => void) => video.addEventListener(n, f)
    ev('loadedmetadata', () => { if (Number.isFinite(video.duration) && video.duration > 0) setLength(video.duration) })
    ev('playing', () => {
      setBusy(false); setShown(true); setPaused(false)
      if (!started) { smoothFrom = video.currentTime; moved = performance.now() }
      if (!started) { started = true; if (refused.size) keepRefused([...refused].filter((x) => !missed.has(x))); remember(item(), { item: item().Id, source: source()?.Id }); void report('start') }
      if (!primed) { primed = true; prime() }
    })
    ev('play', () => { setPaused(false); poke(); void report('progress') })
    ev('pause', () => { setPaused(true); if (!video.ended) void report('progress') })
    ev('waiting', () => {
      setBusy(true)
      // Right after a start or a move it always has to wait.
      if (!started || target() !== undefined || performance.now() - moved < SETTLED_MS) return
      smoothFrom = video.currentTime
      if (++stops === STOPS) ranDry(fileBitrate(source()))
    })
    ev('canplay', () => setBusy(false))
    // The clock moves first, or the bar would jump back to where the seek began for a moment.
    ev('seeked', () => { smoothFrom = video.currentTime; moved = performance.now(); setBusy(false); if (!nudger.active) { clearTimeout(settleTimer); batch(() => { setTime(video.currentTime); setTarget(undefined) }) } })
    ev('ended', () => { lastTime = length(); if (next() && settings().autoNext) playNext(); else pop() })
    ev('error', () => {
      if (!alive || !engine.loaded) return
      if (engine.steady) { canSteady = false; reopen(false); return }
      // A dropped connection gets one fresh start from where it was.
      if (started && !retried) { retried = true; primed = false; nativeOn = false; void open(lastTime); return }
      if (started || !source()) return fail(started ? 'failed' : 'cantPlay')
      void startAgain(source()!.Id, performance.now() - startedAt > GATE_MS)
    })

    const tick = setInterval(() => {
      setClock(Math.floor(Date.now() / CLOCK_MS))
      const now = video.currentTime
      if (!shown() || problem() || !engine.loaded) return
      if (now - smoothFrom > SMOOTH_S && rate() === 1) { smoothFrom = now; if (!stops) ranWell(fileBitrate(source())) }
      if (now > 0) lastTime = nudger.active ? now : target() ?? now
      // Nothing on screen shows less than a second.
      if (Math.floor(now) !== Math.floor(time())) setTime(now)
      pictures?.at(now)
      const top = cues.length ? cuesAt(cues, now) : pictures?.text ?? '', low = lower() && cues.length ? cuesAt(under, now) : ''
      if (`${top}|${low}` !== drawn) { drawn = `${top}|${low}`; setLines(layout(top, low)) }
      if (now > length() * WARM_NEXT_AT) void warmNext()
    }, 100)
    const beat = setInterval(() => { if (!paused()) void report('progress') }, REPORT_MS)
    const onVisibility = () => { if (document.hidden) video.pause() }
    document.addEventListener('visibilitychange', onVisibility)
    onCleanup(() => { clearInterval(tick); clearInterval(beat); document.removeEventListener('visibilitychange', onVisibility) })

    createEffect(() => { const s = at(); length(); problem(); if (!nudger.moving) drawBar(s) })
    const onKeyUp = (e: KeyboardEvent) => nudger.release(e.keyCode)
    document.addEventListener('keyup', onKeyUp)
    onCleanup(() => document.removeEventListener('keyup', onKeyUp))

    focus(sink)
    void open(p.start)
    void findNext()
  })

  onCleanup(() => {
    alive = false
    subtitleJob++
    pictures?.close()
    nudger.drop(); clearTimeout(hideTimer); clearTimeout(settleTimer)
    const stopped = report('stop')
    engine.unload()
    if (boosted) void endHdrBoost()
    void endSteadyMotion()
    void stopped.then(touchLibrary)
  })

  // ---- Text ----
  const second = () => (item().Type === 'Episode' ? [art.episodeTag(item()), item().Name].filter(Boolean).join(' · ') : String(item().ProductionYear ?? ''))
  const hour = new Intl.DateTimeFormat(lang() === 'zh' ? 'zh-CN' : 'en-US', { hour: 'numeric', minute: '2-digit' })
  // Worked out only while it can be seen, and written only when the minute changes.
  const endsAt = createMemo<string>((old) => ((osd() !== 'hidden' && clock()) || !old ? t('endsAt', hour.format(Date.now() + (Math.max(0, length() - at()) / real(rate())) * 1000)) : old), '')
  /** A track of the file that was chosen by hand takes the place of one found online, also the next time. */
  const remembers = (s: MediaStream) => { keepOnline(source()!.Id, [onlineTrack(s)].filter((x) => !!x)); keepTrack(onServer(source()!.Id), onlineTrack(s) ? undefined : s.Index) }
  /** The language to look for in other files. What a file with doubtful labels calls Greek says nothing about those. */
  const languageOf = (s: MediaStream) => { const old = settings().subtitleLang; return rank(s) >= 4 && unclear(inFile()) ? (old === 'off' ? 'dual' : old) : trackKey(s) }
  const choices = (): Choice[] => {
    if (panel() === 'speed') return RATES.map((r) => ({ label: r === 1 ? t('normal') : `${r}×`, selected: r === rate(), pick: () => void changeRate(r) }))
    if (panel() === 'audio') return audios().map((x) => ({ label: x.label, detail: x.detail, selected: x.stream === audio(), pick: () => void changeAudio(x.stream, true) }))
    if (panel() === 'online') return onlineChoices()
    return [
      { label: t('off'), selected: !subtitle(), pick: () => { updateSettings({ subtitleLang: 'off' }); void changeSubtitle(undefined, true) } },
      ...(pair() ? [{ label: t('dual'), selected: isPair(), pick: () => { keepTrack(onServer(source()!.Id)); updateSettings({ subtitleLang: 'dual' }); void changeSubtitle(pair()!.main, true, pair()!.second) } }] : []),
      ...listed().map((x) => ({ label: x.label, detail: onlineTrack(x.stream) ? `${t('online')} · ${onlineTrack(x.stream)!.found.name}` : loanOf(x.stream) ? `${t('lent')} · ${x.detail}` : x.detail, selected: x.stream === subtitle() && !isPair(), pick: () => { remembers(x.stream); updateSettings({ subtitleLang: languageOf(x.stream) }); void changeSubtitle(x.stream, true) } })),
      // Few servers let their users download subtitles, so this is offered only to those with a key of their own.
      ...(settings().subtitleKey ? [{ label: t('findOnline'), stay: true, pick: () => void look() }] : []),
    ]
  }

  return (
    <div class="player" ref={root} data-scope classList={{ full: osd() === 'full', peek: osd() === 'peek', shown: shown(), near: nearEnd(), glimpse: glimpse() }} onMouseMove={onPointer} onClick={onRootClick}>
      <video ref={video} preload="auto" />
      <div class="cover"><Img src={art.backdrop(p.item)} /></div>
      <div class="sink" ref={sink} tabIndex={-1} data-autofocus />
      <div class="pictures" ref={picturesIn} />
      <div class="lines" classList={{ two: !!lower() && !lines().some((l) => l.small) }}><For each={lines()}>{(l) => <p classList={{ small: l.small }}>{l.text}</p>}</For></div>
      <Show when={waiting() && shown()}><div class="waiting">{t('loadingSubtitles')}</div></Show>
      <Show when={busy() && !problem()}><div class="wheel" /></Show>
      <canvas class="fade" ref={shade} width="1" height="260" />

      <Show when={!problem()}>
        <div class="prompts" data-group="row">
          <Show when={inIntro()}><Press class="skip" onPress={() => seekTo(intro()!.to)}>{t('skipIntro')}</Press></Show>
          <Show when={nearEnd()}>
            <Press class="upnext" onPress={playNext}>
              <div class="still"><Img src={art.wide(next()!)} /></div>
              <div><span>{t('nextEpisode')}</span><b>{next()!.Name}</b><span>{art.episodeTag(next()!)}</span></div>
            </Press>
          </Show>
        </div>

        <div class="osd">
          <div class="head">
            <div class="name"><h1>{art.title(item())}</h1><Show when={second()}><p>{second()}</p></Show></div>
            <div class="buttons" data-group="row">
              <Show when={next()}><Press class="disc" label={t('nextEpisode')} onPress={playNext}><Icon name="next" /><em>{t('nextEpisode')}</em></Press></Show>
              <Show when={source()}><Press class="disc" label={t('subtitles')} selected={!!subtitle()} onPress={() => setPanel('subtitles')}><Icon name="subtitles" /><em>{t('subtitles')}</em></Press></Show>
              <Show when={audios().length > 1}><Press class="disc" label={t('audio')} onPress={() => setPanel('audio')}><Icon name="audio" /><em>{t('audio')}</em></Press></Show>
              <Press class="disc" label={t('speed')} selected={rate() !== 1} onPress={() => setPanel('speed')}>
                <Show when={rate() !== 1} fallback={<Icon name="speed" />}><b>{rate()}×</b></Show><em>{t('speed')}</em>
              </Press>
            </div>
          </div>
          <div class="time" data-group="row">
            <div class="scrub" ref={scrub} tabIndex={-1} role="slider" aria-label={art.clock(at())} data-f data-first
              onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); if (length()) seekTo(((e.clientX - b.left) / b.width) * length()); poke() }}>
              <div class="rail"><i ref={bar} /></div>
              <div class="head-at" ref={knob}>
                <div class="knob" />
                <div class="when" ref={when} classList={{ on: target() !== undefined }}>{art.clock(at())}</div>
              </div>
            </div>
            <div class="clocks">
              <span class="now">{art.clock(at())}<Show when={paused()}><Icon name="pause" /></Show></span>
              <span><span class="ends">{endsAt()}</span>-{art.clock(length() - at())}</span>
            </div>
          </div>
        </div>
      </Show>

      {/* One menu for all: the subtitles found online take the place of those in the file. */}
      <Show when={panel()}><Menu title={t(panel() ?? 'subtitles')} choices={panel() ? choices() : []} onClose={() => { setPanel(undefined); poke() }} /></Show>

      <Show when={problem()}>
        <div class="problem">
          <h1>{art.title(item())}</h1>
          <p>{t(problem()!)}</p>
          <div class="answers" data-group="row">
            <Show when={problem() === 'failed'}><Press class="answer" onPress={() => { retried = false; primed = false; starts = 0; if (!started) { refused.clear(); missed.clear() } focus(sink); void open(lastTime) }}>{t('retry')}</Press></Show>
            <Press class="answer" onPress={() => pop()}>{t('back')}</Press>
          </div>
        </div>
      </Show>
    </div>
  )
}
