import { batch, createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js'
import type { Item, MediaSource, MediaStream } from '../api/types'
import { remember } from '../api/versions'
import { focus, isBack, KEY, onKeys } from '../nav/focus'
import { beginHdrBoost, endHdrBoost } from '../platform/hdr'
import { beginSteadyMotion, endSteadyMotion } from '../platform/motion'
import { onTV } from '../platform/webos'
import { Engine } from '../player/engine'
import { fitsScreen, RATES, realRate } from '../player/rates'
import { chooseSource } from '../player/source'
import { describe, isHdr, streamsOf, trackKey } from '../player/tracks'
import { fallback, findPair, isBilingual, isText, layout, loadCues, type Line, type Pair } from '../player/subtitles'
import { cuesAt, type Cue } from '../player/vtt'
import { pop, replaceTop, server, settings, toast, touchLibrary, updateSettings } from '../state/app'
import { lang, t } from '../state/i18n'
import * as art from '../ui/art'
import { Icon, Img, Menu, Press, type Choice } from '../ui/kit'
import '../styles/player.css'

const HIDE_MS = 4000
const PEEK_MS = 1500
const COMMIT_MS = 500
const REPORT_MS = 10_000
const NUDGE_REPEAT_MS = 100
const SEEK_SETTLE_MS = 4000
const NEXT_CARD_S = 30
const STOPGAP_MS = 1500
const WARM_NEXT_AT = 0.4
const TRACK_WIDTH = 1760
const CLOCK_MS = 5000

// Speed carries over from one episode to the next, but not to the next thing chosen by hand.
let carriedRate = 1

type Osd = 'hidden' | 'peek' | 'full'
type Panel = 'speed' | 'audio' | 'subtitles'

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
  /** Moves on while the film is paused, and the end time with it. */
  const [clock, setClock] = createSignal(0)

  const wantedRate = carriedRate
  carriedRate = 1
  let canSteady = onTV, opened = false
  let alive = true, started = false, primed = false, boosted = false, retried = false
  let session = '', lastTime = p.start
  let cues: Cue[] = [], under: Cue[] = [], drawn = '', warmed = false, nativeOn = false, subtitleJob = 0
  let hideTimer = 0, commitTimer = 0, settleTimer = 0, lastNudge = 0, held = 0

  const audios = createMemo(() => describe(source() ? streamsOf(source()!, 'Audio') : []))
  const subtitles = createMemo(() => describe(source() ? streamsOf(source()!, 'Subtitle') : []))
  const at = () => target() ?? time()
  const fraction = () => (length() ? Math.min(1, at() / length()) : 0)

  // ---- Server ----
  const report = (kind: 'start' | 'progress' | 'stop') => {
    const s = source()
    if (!s || (!started && kind !== 'start')) return Promise.resolve()
    return server().report(kind, {
      itemId: p.item.Id, sourceId: s.Id, playSessionId: session, positionTicks: lastTime * art.TICKS, paused: paused(), rate: real(rate()),
      audioIndex: audio()?.Index, subtitleIndex: subtitle()?.Index ?? -1,
    }).catch(() => {})
  }

  async function open(startAt: number) {
    setProblem(undefined); setBusy(true)
    try {
      const [full, info] = await Promise.all([server().item(p.item.Id), server().playback(p.item.Id)])
      if (!alive) return
      const s = chooseSource(info.sources.length ? info.sources : full.MediaSources ?? [], p.sourceId)
      setItem(full)
      if (!s) return fail('cantPlay')
      session = info.playSessionId
      setSource(s)
      setLength(art.seconds(s.RunTimeTicks ?? full.RunTimeTicks))
      // Asked for before the picture, so a slow server gets a head start.
      const w = wantedSubtitle(streamsOf(s, 'Subtitle'))
      for (const x of [w?.main, w?.second]) if (x && isText(x)) cuesOf(x).catch(() => {})
      engine.load(server().streamUrl(full.Id, s, session), startAt, canSteady && (rate() !== 1 || wantedRate !== 1))
    } catch { if (alive) fail('failed') }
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
    clearTimeout(commitTimer); clearTimeout(settleTimer)
    commitTimer = 0
    setTarget(s)
    lastTime = s
    video.currentTime = s
    settleTimer = window.setTimeout(() => setTarget(undefined), SEEK_SETTLE_MS)
  }

  function nudge(step: -1 | 1, repeat: boolean, stamp: number) {
    if (repeat && stamp - lastNudge < NUDGE_REPEAT_MS) return
    lastNudge = stamp
    held = repeat ? held + 1 : 0
    const size = held < 6 ? 10 : held < 16 ? 20 : held < 32 ? 30 : 60
    clearTimeout(settleTimer); clearTimeout(commitTimer)
    setTarget(Math.max(0, Math.min((length() || Infinity) - 2, at() + step * size)))
    commitTimer = window.setTimeout(() => { seekTo(target()!); poke() }, COMMIT_MS)
    if (osd() === 'hidden') setOsd('peek')
    poke()
  }

  function dropNudge() {
    if (!commitTimer) return
    clearTimeout(commitTimer); commitTimer = 0
    setTarget(undefined)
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

  const cuesOf = (s: MediaStream) => loadCues(`${source()!.Id}:${s.Index}`, server().subtitleUrl(p.item.Id, source()!.Id, s.Index))
  const native = async (s: MediaStream) => {
    const inFile = subtitles().filter((x) => !x.stream.IsExternal).findIndex((x) => x.stream === s)
    return inFile >= 0 && await engine.setNativeSubtitle(inFile)
  }

  async function changeSubtitle(s: MediaStream | undefined, byHand: boolean, second?: MediaStream) {
    const job = ++subtitleJob
    const current = () => alive && job === subtitleJob
    cues = []; under = []; setLines([]); setWaiting(false); setSubtitle(s); setLower(second)
    if (nativeOn) { nativeOn = false; await engine.setNativeSubtitle(null) }
    if (!s || !current()) return
    if (!isText(s)) {
      const ok = await native(s)
      if (ok) nativeOn = true
      else if (current()) { setSubtitle(undefined); if (byHand) toast(t('subtitlesFailed')) }
      return
    }
    // While the server is still digging the text out, the TV draws the same track from the file it is playing.
    const stopgap = window.setTimeout(async () => {
      if (!current()) return
      setWaiting(true)
      if (!(await native(s))) return
      if (current() && !cues.length) { nativeOn = true; setWaiting(false) }
      else if (!nativeOn) void engine.setNativeSubtitle(null)
    }, STOPGAP_MS)
    if (second) cuesOf(second).then((c) => { if (current()) under = c }, () => {})
    try {
      const found = await cuesOf(s)
      if (!current()) return
      if (!found.length) throw new Error('No cues')
      cues = found
      if (second && isBilingual(found)) setLower(undefined)
      if (nativeOn) { nativeOn = false; void engine.setNativeSubtitle(null) }
    } catch {
      if (current() && !nativeOn) { setSubtitle(undefined); setLower(undefined); if (byHand) toast(t('subtitlesFailed')) }
    } finally { clearTimeout(stopgap); if (current()) setWaiting(false) }
  }

  const pair = createMemo(() => findPair(subtitles().map((x) => x.stream)))
  const isPair = () => { const d = pair(); return !!d && subtitle() === d.main && (!d.second || !!lower()) }
  /** The remembered choice as tracks of this file. */
  function wantedSubtitle(streams: MediaStream[]): Pair | undefined {
    const want = settings().subtitleLang
    if (want === 'off') return
    const one = want === 'dual' ? fallback(streams) : streams.filter((x) => trackKey(x) === want).sort((a, b) => +!!a.IsForced - +!!b.IsForced)[0]
    return (want === 'dual' ? findPair(streams) : undefined) ?? (one && { main: one })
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
      for (const x of [w?.main, w?.second]) if (s && x && isText(x)) loadCues(`${s.Id}:${x.Index}`, server().subtitleUrl(n.Id, s.Id, x.Index)).catch(() => {})
    } catch { /* It loads with the episode instead. */ }
  }

  /** The choices that need a running pipeline: tracks, speed and the HDR lift. */
  function prime() {
    const list = audios(), set = settings()
    const preferred = list.find((x) => x.stream === audio()) ?? list.find((x) => set.audioLang && trackKey(x.stream) === set.audioLang) ?? list.find((x) => x.stream.Index === source()?.DefaultAudioStreamIndex) ?? list[0]
    if (preferred && list.length > 1) void changeAudio(preferred.stream, false)
    else setAudio(preferred?.stream)
    const w = opened ? (subtitle() && !cues.length ? { main: subtitle()!, second: lower() } : undefined) : wantedSubtitle(subtitles().map((x) => x.stream))
    opened = true
    if (w) void changeSubtitle(w.main, false, w.second)
    const r = rate() !== 1 ? rate() : wantedRate
    if (r !== 1) void changeRate(r); else void endSteadyMotion()
    if (set.hdrBoost && !boosted && isHdr(source()!)) { boosted = true; void beginHdrBoost() }
  }

  // ---- On-screen controls ----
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
      if (panel() || commitTimer || (video.paused && osd() === 'full')) poke()
      else hide()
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
    if (c === KEY.rewind || c === KEY.forward) { nudge(c === KEY.forward ? 1 : -1, e.repeat, e.timeStamp); return true }
    if (isBack(e)) {
      if (e.repeat) return true
      dropNudge()
      if (osd() === 'hidden') pop(); else hide()
      return true
    }
    const full = osd() === 'full', loose = !root.contains(document.activeElement)
    const onScrub = !full || loose || document.activeElement === scrub || document.activeElement === sink
    if (c === 37 || c === 39) {
      if (!onScrub) { poke(); return }
      nudge(c === 39 ? 1 : -1, e.repeat, e.timeStamp)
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
      if (commitTimer) { seekTo(target()!); poke() } else { toggle(); show() }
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
      if (!started) { started = true; remember(item(), { item: item().Id, source: source()?.Id }); void report('start') }
      if (!primed) { primed = true; prime() }
    })
    ev('play', () => { setPaused(false); poke(); void report('progress') })
    ev('pause', () => { setPaused(true); if (!video.ended) void report('progress') })
    ev('waiting', () => setBusy(true))
    ev('canplay', () => setBusy(false))
    // The clock moves first, or the bar would jump back to where the seek began for a moment.
    ev('seeked', () => { setBusy(false); if (!commitTimer) { clearTimeout(settleTimer); batch(() => { setTime(video.currentTime); setTarget(undefined) }) } })
    ev('ended', () => { lastTime = length(); if (next() && settings().autoNext) playNext(); else pop() })
    ev('error', () => {
      if (!alive || !engine.loaded) return
      if (engine.steady) { canSteady = false; reopen(false); return }
      // A dropped connection gets one fresh start from where it was.
      if (started && !retried) { retried = true; primed = false; nativeOn = false; void open(lastTime); return }
      fail(started ? 'failed' : 'cantPlay')
    })

    const tick = setInterval(() => {
      setClock(Math.floor(Date.now() / CLOCK_MS))
      const now = video.currentTime
      if (!shown() || problem() || !engine.loaded) return
      if (now > 0) lastTime = commitTimer ? now : target() ?? now
      // Nothing on screen shows less than a second.
      if (Math.floor(now) !== Math.floor(time())) setTime(now)
      const top = cues.length ? cuesAt(cues, now) : '', low = lower() && cues.length ? cuesAt(under, now) : ''
      if (`${top}|${low}` !== drawn) { drawn = `${top}|${low}`; setLines(layout(top, low)) }
      if (now > length() * WARM_NEXT_AT) void warmNext()
    }, 100)
    const beat = setInterval(() => { if (!paused()) void report('progress') }, REPORT_MS)
    const onVisibility = () => { if (document.hidden) video.pause() }
    document.addEventListener('visibilitychange', onVisibility)
    onCleanup(() => { clearInterval(tick); clearInterval(beat); document.removeEventListener('visibilitychange', onVisibility) })

    focus(sink)
    void open(p.start)
    void findNext()
  })

  onCleanup(() => {
    alive = false
    subtitleJob++
    clearTimeout(hideTimer); clearTimeout(commitTimer); clearTimeout(settleTimer)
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
  const choices = (): Choice[] => {
    if (panel() === 'speed') return RATES.map((r) => ({ label: r === 1 ? t('normal') : `${r}×`, selected: r === rate(), pick: () => void changeRate(r) }))
    if (panel() === 'audio') return audios().map((x) => ({ label: x.label, detail: x.detail, selected: x.stream === audio(), pick: () => void changeAudio(x.stream, true) }))
    return [
      { label: t('off'), selected: !subtitle(), pick: () => { updateSettings({ subtitleLang: 'off' }); void changeSubtitle(undefined, true) } },
      ...(pair() ? [{ label: t('dual'), selected: isPair(), pick: () => { updateSettings({ subtitleLang: 'dual' }); void changeSubtitle(pair()!.main, true, pair()!.second) } }] : []),
      ...subtitles().map((x) => ({ label: x.label, detail: x.detail, selected: x.stream === subtitle() && !isPair(), pick: () => { updateSettings({ subtitleLang: trackKey(x.stream) }); void changeSubtitle(x.stream, true) } })),
    ]
  }

  return (
    <div class="player" ref={root} data-scope classList={{ full: osd() === 'full', peek: osd() === 'peek', shown: shown(), near: nearEnd() }} onMouseMove={onPointer} onClick={onRootClick}>
      <video ref={video} preload="auto" />
      <div class="cover"><Img src={art.backdrop(p.item)} /></div>
      <div class="sink" ref={sink} tabIndex={-1} data-autofocus />
      <div class="lines" classList={{ two: !!lower() && !lines().some((l) => l.small) }}><For each={lines()}>{(l) => <p classList={{ small: l.small }}>{l.text}</p>}</For></div>
      <Show when={waiting() && shown()}><div class="waiting">{t('loadingSubtitles')}</div></Show>
      <Show when={busy() && !problem()}><div class="wheel" /></Show>
      <div class="fade" />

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
              <Show when={subtitles().length}><Press class="disc" label={t('subtitles')} selected={!!subtitle()} onPress={() => setPanel('subtitles')}><Icon name="subtitles" /><em>{t('subtitles')}</em></Press></Show>
              <Show when={audios().length > 1}><Press class="disc" label={t('audio')} onPress={() => setPanel('audio')}><Icon name="audio" /><em>{t('audio')}</em></Press></Show>
              <Press class="disc" label={t('speed')} selected={rate() !== 1} onPress={() => setPanel('speed')}>
                <Show when={rate() !== 1} fallback={<Icon name="speed" />}><b>{rate()}×</b></Show><em>{t('speed')}</em>
              </Press>
            </div>
          </div>
          <div class="time" data-group="row">
            <div class="scrub" ref={scrub} tabIndex={-1} role="slider" aria-label={art.clock(at())} data-f data-first
              onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); if (length()) seekTo(((e.clientX - b.left) / b.width) * length()); poke() }}>
              <div class="rail"><i style={{ transform: `scaleX(${fraction()})` }} /></div>
              <div class="head-at" style={{ transform: `translateX(${fraction() * TRACK_WIDTH}px)` }}>
                <div class="knob" />
                <div class="when" classList={{ on: target() !== undefined }} style={{ transform: `translateX(${Math.max(60 - fraction() * TRACK_WIDTH, Math.min(0, TRACK_WIDTH - 60 - fraction() * TRACK_WIDTH))}px)` }}>{art.clock(at())}</div>
              </div>
            </div>
            <div class="clocks">
              <span class="now">{art.clock(at())}<Show when={paused()}><Icon name="pause" /></Show></span>
              <span><span class="ends">{endsAt()}</span>-{art.clock(length() - at())}</span>
            </div>
          </div>
        </div>
      </Show>

      <Show when={panel()} keyed>{(k) => <Menu title={t(k)} choices={choices()} onClose={() => { setPanel(undefined); poke() }} />}</Show>

      <Show when={problem()}>
        <div class="problem">
          <h1>{art.title(item())}</h1>
          <p>{t(problem()!)}</p>
          <div class="answers" data-group="row">
            <Show when={problem() === 'failed'}><Press class="answer" onPress={() => { retried = false; primed = false; focus(sink); void open(lastTime) }}>{t('retry')}</Press></Show>
            <Press class="answer" onPress={() => pop()}>{t('back')}</Press>
          </div>
        </div>
      </Show>
    </div>
  )
}
