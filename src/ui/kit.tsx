import { createContext, createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show, untrack, useContext, type JSX } from 'solid-js'
import { certificate } from '../api/genres'
import type { Item } from '../api/types'
import { focus, focusFirst, isBack, isOff, KEY, move, onKeys } from '../nav/focus'
import { t } from '../state/i18n'
import { rating } from '../state/ratings'
import { knownSharper, sharper } from '../state/sharper'
import * as art from './art'
import { calmed, reveal, slides, whenCalm } from './calm'
import { H, paint, type Painted, SOFT_H, SOFT_W, W } from './painter'

const HOLD_MS = 550

/** Whether the page around this is the one on screen. Tabs stay built while another one shows. */
export const Shown = createContext<() => boolean>(() => true)
/** Puts a page back to its start once it has been left and nothing moves anymore. */
export function onLeft(reset: () => void) {
  createEffect(on(useContext(Shown), (shown) => {
    if (shown) return
    onCleanup(whenCalm(reset))
  }, { defer: true }))
}

export function Press(p: { class?: string; children: JSX.Element; onPress: () => void; onHold?: () => void; onFocus?: () => void; autofocus?: boolean; first?: boolean; selected?: boolean; label?: string; style?: JSX.CSSProperties }) {
  let timer = 0, held = false, down = false
  return (
    <div
      class={p.class} classList={{ selected: p.selected }} style={p.style} tabIndex={-1} role="button" aria-label={p.label} data-f
      attr:data-autofocus={p.autofocus ? '' : undefined} attr:data-first={p.first ? '' : undefined}
      onFocus={() => p.onFocus?.()}
      onMouseMove={(e) => { if (document.activeElement !== e.currentTarget && !isOff(e.currentTarget)) focus(e.currentTarget) }}
      onClick={() => p.onPress()}
      onBlur={() => { clearTimeout(timer); down = false }}
      onKeyDown={(e) => {
        if (e.keyCode !== KEY.ok) return
        e.preventDefault(); e.stopPropagation()
        if (e.repeat || down) return
        down = true; held = false
        if (p.onHold) timer = window.setTimeout(() => { held = true; p.onHold!() }, HOLD_MS)
      }}
      onKeyUp={(e) => {
        if (e.keyCode !== KEY.ok || !down) return
        e.stopPropagation(); clearTimeout(timer); down = false
        if (!held) p.onPress()
      }}
    >{p.children}</div>
  )
}

const SLIDE_PX = 40, SLIDE_MS = 200
/** Brings in the page of another tab, from the side that tab is on. The page is one layer that the TV's compositor moves alone: no layout and no painting. */
export const slide = (page: HTMLElement, side: 1 | -1) => { slides(SLIDE_MS); page.animate([{ opacity: 0, transform: `translateX(${side * SLIDE_PX}px)` }, { opacity: 1, transform: 'none' }], { duration: SLIDE_MS, easing: 'cubic-bezier(.22,.8,.24,1)' }) }

/** A tab opens once focus rests on it, so passing over tabs loads nothing. */
export const TAB_REST_MS = 140
/** Tabs within a page. Before is a button in front of them: it stays in place while the tabs slide. Ready says whether what the open tab shows is there to move into. */
export function Tabs<T>(p: { class: string; before?: () => JSX.Element; items: T[]; label: (x: T) => string; selected: (x: T) => boolean; open: (x: T) => void; ready?: () => boolean; onFocusIn?: () => void }) {
  let el!: HTMLDivElement, timer = 0, waiting: (() => void) | undefined, going = false
  const ready = () => p.ready?.() ?? true
  const settle = () => { clearTimeout(timer); waiting = undefined }
  const rest = (x: T) => {
    settle(); going = false
    if (p.selected(x)) return
    waiting = () => { settle(); p.open(x) }
    timer = window.setTimeout(waiting, TAB_REST_MS)
  }
  onCleanup(settle)
  // Down before the tab has opened means that tab, not what is still showing.
  onCleanup(onKeys((e) => {
    if (e.keyCode !== 40 || !el.contains(document.activeElement)) return
    waiting?.()
    going = !ready()
    return going
  }))
  createEffect(() => { if (ready() && going) { going = false; queueMicrotask(() => { if (el.contains(document.activeElement)) move('down') }) } })
  const All = () => <For each={p.items}>{(x) => <Press class="tab" selected={p.selected(x)} first={p.selected(x)} onFocus={() => rest(x)} onPress={() => { settle(); if (!p.selected(x)) p.open(x) }}>{p.label(x)}</Press>}</For>
  return (
    <div class={p.class} ref={el} data-group="row" onFocusIn={() => p.onFocusIn?.()} onFocusOut={settle}>
      <Show when={p.before} fallback={<All />}>{p.before!()}<div class="window"><div class="run"><All /></div></div></Show>
    </div>
  )
}

const LATE_MS = 500
/**
 * An image that shows once it is decoded, so nothing paints half-loaded. It does not fade in: each fade would be a
 * layer of its own, painted twice. The name stands in for one that is missing or takes long. Until then it is left
 * out, since setting text costs more than all the rest of a card.
 */
export function Img(p: { src?: string; class?: string; alt?: string; name?: string }) {
  const [ready, setReady] = createSignal(false), [late, setLate] = createSignal(false), [failed, setFailed] = createSignal(false)
  // The same address again loads nothing again, so only another one starts over.
  const src = createMemo(() => p.src)
  createEffect(() => {
    setReady(false); setFailed(false); setLate(!src())
    if (!src() || !p.name) return
    const timer = setTimeout(() => setLate(true), LATE_MS)
    onCleanup(() => clearTimeout(timer))
  })
  let drop = () => {}
  onCleanup(() => drop())
  const loaded = (i: HTMLImageElement) => { const of = src(), done = () => { drop(); drop = reveal(() => { if (src() === of) setReady(true) }) }; i.decode().then(done, done) }
  return (
    <>
      <Show when={p.name && late() && !ready()}><div class="blank">{p.name}</div></Show>
      <Show when={src()}><img class={p.class} classList={{ ready: ready() }} src={(failed() && src()!.split('#')[1]) || src()} alt={p.alt ?? ''} decoding="sync" draggable={false} onLoad={(e) => loaded(e.currentTarget)} onError={() => { if (!failed() && src()?.includes('#')) setFailed(true); else setLate(true) }} /></Show>
    </>
  )
}

export type CardKind = 'poster' | 'wide'
export const CARD = { poster: { w: 232, h: 348, gap: 28 }, wide: { w: 416, h: 234, gap: 32 } }

export function Card(p: { item: Item; kind: CardKind; x?: number; caption?: boolean; note?: string; rank?: number; named?: boolean; onPress: () => void; onHold?: () => void; onFocus?: () => void; first?: boolean }) {
  const src = () => (p.kind === 'poster' ? art.poster(p.item) : art.wide(p.item))
  return (
    <Press class={`card ${p.kind}`} label={p.item.Name} first={p.first} style={p.x === undefined ? undefined : { transform: `translateX(${p.x}px)` }} onPress={p.onPress} onHold={p.onHold} onFocus={p.onFocus}>
      <Show when={p.rank}>{(n) => <span class="rank" classList={{ two: n() > 9 }} aria-hidden="true">{n()}</span>}</Show>
      <div class="art">
        <Img src={src()} name={p.named ? undefined : p.item.Name} />
        <Show when={p.named}><div class="name">{p.item.Name}</div></Show>
        <Show when={art.progress(p.item) > 0}><div class="bar"><i style={{ transform: `scaleX(${art.progress(p.item)})` }} /></div></Show>
        <Show when={p.item.UserData?.Played}><div class="seen"><Icon name="check" /></div></Show>
      </div>
      <Show when={p.caption}>
        <div class="caption">
          <b>{p.item.Type === 'Episode' && p.item.IndexNumber != null && !p.item.SeriesName ? `${p.item.IndexNumber}. ${p.item.Name}` : art.title(p.item)}</b>
          <span>{p.note ?? [p.item.SeriesName ? art.episodeTag(p.item) : '', art.progress(p.item) ? '' : art.runtime(p.item.RunTimeTicks)].filter(Boolean).join(' · ')}</span>
        </div>
      </Show>
    </Press>
  )
}

/** Room for the numeral beside each poster of a ranked shelf. */
const RANK_W = 128

/** A horizontal shelf. Only the cards near the focused one exist, so long shelves cost nothing extra. */
export function Shelf(p: { title: string; items: Item[]; kind: CardKind; caption?: boolean; ranked?: boolean; note?: (i: Item) => string | undefined; start?: number; onPress: (i: Item) => void; onHold?: (i: Item) => void; onFocus?: (i: Item) => void }) {
  // A list made on the spot would be another one, with other cards, every time it is looked at.
  const items = createMemo(() => p.items)
  const [at, setAt] = createSignal(Math.max(0, p.start ?? 0))
  createEffect(() => setAt(Math.max(0, p.start ?? 0)))
  onLeft(() => setAt(Math.max(0, p.start ?? 0)))
  const c = () => CARD[p.kind], inset = () => (p.ranked ? RANK_W : 0), step = () => c().w + c().gap + inset()
  const fit = () => Math.floor(1760 / step())
  const lead = () => Math.max(0, Math.min(at(), items().length - fit()))
  // Cards come and go while nothing moves. One step away they are there already.
  const still = calmed(lead)
  const from = () => Math.max(0, Math.min(lead(), still()) - 2)
  const shown = createMemo(() => items().slice(from(), Math.max(lead() + fit() + 2, still() + fit() + 3)))
  return (
    <Show when={items().length}>
      <section class="shelf">
        <h2>{p.title}</h2>
        <div class="track" data-group="row" style={{ height: `${c().h + (p.caption ? 84 : 0)}px`, transform: `translateX(${-lead() * step()}px)` }}>
          <For each={shown()}>{(it, i) => {
            const n = () => from() + i()
            return <Card item={it} kind={p.kind} caption={p.caption} note={p.note?.(it)} rank={p.ranked ? n() + 1 : undefined} x={n() * step() + inset()} first={n() === Math.min(at(), items().length - 1)} onPress={() => p.onPress(it)} onHold={p.onHold && (() => p.onHold!(it))} onFocus={() => { setAt(n()); p.onFocus?.(it) }} />
          }}</For>
        </div>
      </section>
    </Show>
  )
}

/** Slides its content so the section holding focus sits at that section's data-anchor. */
export function Scroller(p: { children: JSX.Element; class?: string; anchor: number; clamp?: boolean; onScroll?: (y: number) => void }) {
  let inner!: HTMLDivElement
  const [y, setY] = createSignal(0)
  onLeft(() => setY(0))
  return (
    <div class={`scroller ${p.class ?? ''}`}>
      <div ref={inner} class="inner" style={{ transform: `translateY(${-y()}px)` }} onFocusIn={(e) => {
        const s = Array.from(inner.children).find((x) => x.contains(e.target)) as HTMLElement | undefined
        if (!s) return
        const wanted = s.offsetTop - Number(s.dataset.anchor ?? p.anchor)
        const next = Math.max(0, p.clamp ? Math.min(wanted, inner.offsetHeight - inner.parentElement!.offsetHeight) : wanted)
        setY(next); p.onScroll?.(next)
      }}>{p.children}</div>
    </div>
  )
}

/** How long focus rests on a title before its text and then its picture show. */
export const TEXT_REST_MS = 180, ART_REST_MS = 380
/** The focused item once focus has rested on it, so moving quickly along a shelf redraws nothing else. */
export function settled<T>(value: () => T | undefined, ms: number) {
  const [out, setOut] = createSignal<T | undefined>(value())
  createEffect(() => {
    const v = value()
    if (untrack(out) === undefined) { setOut(() => v); return }
    const timer = setTimeout(() => setOut(() => v), ms)
    onCleanup(() => clearTimeout(timer))
  })
  return out
}

/** How long nothing moves before the first picture of a page that slid in. */
const FIRST_ART_MS = 120
/** A picture narrower than this is worth replacing. A little less than the page, since servers round when they scale. */
const WIDE_ENOUGH = W - 20
const LARGER_MS = 6000
/**
 * Full-screen artwork that cross-fades. The TV composes this page in 4K, where every see-through
 * full-screen layer costs frames. So the shading is painted into the picture and each canvas is
 * opaque: at rest one layer is drawn, during a fade two. A canvas holds 8 MB, and many pages stay
 * built, so the one behind is emptied after each fade. Only a page that can blur has the third.
 * Patient has the first picture come after the page and its posters, not while they are drawn.
 */
export function Backdrop(p: { item?: Item; ambient?: boolean; patient?: boolean }) {
  const pics: HTMLCanvasElement[] = []
  let soft: HTMLCanvasElement | undefined, front = 0, shownKey = ''
  const put = (c: HTMLCanvasElement, b: ImageBitmap | null) => (c.getContext('bitmaprenderer', { alpha: false }) as ImageBitmapRenderingContext).transferFromImageBitmap(b)
  // The same title often comes again with more facts. Only another picture starts over.
  const address = createMemo(() => p.item && (art.backdrop(p.item, W) ?? art.wide(p.item, W) ?? 'none'))
  onMount(() => createEffect(on(address, (key) => {
    const it = untrack(() => p.item)
    if (!it || !key || key === shownKey) return
    const plain = !art.backdrop(it, W)
    // Another picture comes in while nothing moves. The first one is not kept waiting.
    let gone = false, ready: Painted | undefined, drop = () => {}, stop = () => {}
    const discard = (r?: Painted) => { r?.sharp.close(); r?.soft?.close() }
    onCleanup(() => { gone = true; stop(); drop(); discard(ready) })
    const show = (r: Painted) => {
      ready = undefined
      shownKey = key
      front ^= 1
      const top = pics[front], under = pics[front ^ 1]
      put(top, r.sharp); if (soft && r.soft) put(soft, r.soft)
      under.style.zIndex = '0'; top.style.zIndex = '1'
      top.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }).onfinish = () => {
        // Emptying one holds everything up for a frame or two.
        whenCalm(() => { if (pics[front] !== under) put(under, null) })
      }
    }
    const offer = (r: Painted) => { drop(); discard(ready); if (!shownKey && !p.patient) show(r); else { ready = r; drop = whenCalm(() => show(r), shownKey ? 0 : FIRST_ART_MS) } }
    const load = (src: string | undefined, blurred: boolean, got: (r: Painted) => void, patience?: number) => { stop = paint(src, blurred, p.ambient !== undefined, got, patience) }
    /** The larger picture, or what to do when it can't be had, or not soon. */
    const larger = (src: string, or: () => void) => load(src, false, (r) => { if (r.width) offer(r); else { discard(r); or() } }, LARGER_MS)
    const own = (look: boolean) => load(key === 'none' ? undefined : key, plain, (r) => {
      offer(r)
      if (look && (plain || r.width < WIDE_ENOUGH)) void sharper(it).then((src) => { if (src && !gone) larger(src, () => {}) })
    })
    const known = knownSharper(it)
    if (known) larger(known, () => own(false)); else own(true)
  })))
  return (
    <div class="backdrop">
      <canvas width={W} height={H} ref={(c) => pics.push(c)} /><canvas width={W} height={H} ref={(c) => pics.push(c)} />
      <Show when={p.ambient !== undefined}><canvas width={SOFT_W} height={SOFT_H} ref={soft} class="soft" classList={{ on: p.ambient }} /></Show>
    </div>
  )
}

/** Title artwork when the server has it, with the name below it: artwork is often in another language, or hard to read. Else the name alone, set large. */
export function Title(p: { item: Item }) {
  const [bad, setBad] = createSignal(false)
  createEffect(() => { p.item; setBad(false) })
  return (
    <Show when={!bad() && art.logo(p.item)} fallback={<h1 class="wordmark" classList={{ long: art.breadth(art.title(p.item)) > 22 }}>{art.title(p.item)}</h1>}>
      {(src) => <><img class="logo" src={src()} alt="" onError={() => setBad(true)} /><h1 class="called">{art.title(p.item)}</h1></>}
    </Show>
  )
}

export function Facts(p: { item: Item }) {
  const list = () => [p.item.Type === 'Episode' ? art.episodeTag(p.item) : '', String(p.item.ProductionYear ?? ''), p.item.Type === 'Series' ? (p.item.RecursiveItemCount ? t('episodeCount', p.item.RecursiveItemCount) : '') : art.runtime(p.item.RunTimeTicks), art.genreNames(p.item).slice(0, 2).join(t('comma'))].filter(Boolean)
  return (
    <div class="facts">
      <Show when={rating(p.item)}>{(r) => <span class="score"><Icon name="star" />{r().toFixed(1)}</span>}</Show>
      <For each={list()}>{(x) => <span>{x}</span>}</For>
      <Show when={certificate(p.item)}><span class="cert">{certificate(p.item)}</span></Show>
      <Show when={art.quality(p.item)}><span class="cert">{art.quality(p.item)}</span></Show>
    </div>
  )
}

/** Who made it and who is in it, on one line. */
export function Credits(p: { item: Item }) {
  const names = (type: string) => (p.item.People ?? []).filter((x) => x.Type === type).map((x) => x.Name).join(t('comma'))
  const Part = (q: { label: string; names: string }) => <Show when={q.names}><span><em>{q.label}</em> {q.names}</span></Show>
  return <Show when={names('Director') || names('Actor')}><p class="credits"><Part label={t('director')} names={names('Director')} /><Part label={t('starring')} names={names('Actor')} /></p></Show>
}

/** Stay keeps the menu open, for a choice that leads to others. */
/** A tag says what a choice is good for. */
export interface Choice { label: string; tag?: string; detail?: string; selected?: boolean; stay?: boolean; pick: () => void }
export function Menu(p: { title: string; choices: Choice[]; onClose: () => void }) {
  let el!: HTMLDivElement
  const before = document.activeElement as HTMLElement | null
  onMount(() => { focusFirst(el); el.querySelector<HTMLElement>('.selected')?.scrollIntoView({ block: 'center' }) })
  onCleanup(onKeys((e) => { if (isBack(e)) { p.onClose(); return true } }))
  onCleanup(() => queueMicrotask(() => { if (before?.isConnected) focus(before) }))
  const picked = () => Math.max(0, p.choices.findIndex((c) => c.selected))
  // Other choices took the place of the one that had focus.
  createEffect(on(() => p.choices, () => queueMicrotask(() => { if (el.isConnected && !el.contains(document.activeElement)) focusFirst(el) }), { defer: true }))
  return (
    <div class="menu" ref={el} data-scope>
      <h3>{p.title}</h3>
      <div class="list" data-group="col">
        <For each={p.choices}>{(c, i) => (
          <Press class="choice" selected={c.selected} autofocus={i() === picked()} onFocus={() => (el.querySelectorAll('.choice')[i()] as HTMLElement).scrollIntoView({ block: 'nearest', behavior: 'smooth' })} onPress={() => { c.pick(); if (!c.stay) p.onClose() }}>
            <Icon name="check" /><div><b><Show when={c.tag}><em>{c.tag}</em></Show>{c.label}</b><Show when={c.detail}><span>{c.detail}</span></Show></div>
          </Press>
        )}</For>
      </div>
    </div>
  )
}

const HEART = 'M12 20.2C5.6 15.9 3.2 12.6 3.2 9.2a4.7 4.7 0 0 1 8.8-2.3 4.7 4.7 0 0 1 8.8 2.3c0 3.4-2.4 6.7-8.8 11z'
const PATHS = {
  back: 'M14.5 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', check: 'M4.5 12.5l5 5 10-11', star: 'M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.2 6.1L12 16.9 6.5 19.9l1.2-6.1L3.2 9.6l6.1-.8z', play: 'M7 4.5v15l13-7.5z', pause: 'M7 5h3.6v14H7zM13.4 5H17v14h-3.6z',
  plus: 'M12 5v14M5 12h14', heart: HEART, hearted: HEART, search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.4 15.4L20.5 20.5', restart: 'M5 12a7 7 0 1 0 2.2-5.1M5 4.5v4.2h4.2',
  speed: 'M4.6 17a8.5 8.5 0 1 1 14.8 0M12 13.5l3.6-4.4', audio: 'M4 9.5v5h3.4L12 18.5v-13L7.4 9.5zM15.3 9a4.2 4.2 0 0 1 0 6M17.9 6.4a8 8 0 0 1 0 11.2', subtitles: 'M4 5.5h16v13H4zM7 11h5M14.5 11H17M7 14.8h2.5M12 14.8h5', next: 'M5.5 5v14l10-7zM18 5v14', layers: 'M12 4l8.5 4.5L12 13 3.5 8.5zM3.5 13L12 17.5 20.5 13',
}
const SOLID = new Set(['play', 'pause', 'star', 'next', 'hearted'])
export function Icon(p: { name: keyof typeof PATHS }) {
  return <svg class="icon" classList={{ solid: SOLID.has(p.name) }} viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[p.name]} /></svg>
}
