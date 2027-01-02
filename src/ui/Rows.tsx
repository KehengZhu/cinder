// The top of Home, Movies and TV Shows: rows of titles, with the focused one's picture and facts above.
import { createComputed, createEffect, createMemo, createSignal, For, on, onCleanup, Show, untrack } from 'solid-js'
import type { Item } from '../api/types'
import { push } from '../state/app'
import { warm } from './ahead'
import * as art from './art'
import { calmed, whenCalm } from './calm'
import { ART_REST_MS, Backdrop, Credits, Facts, onLeft, settled, Shelf, Tabs, TEXT_REST_MS, Title } from './kit'

export interface Row {
  key: string; title: string; items: Item[]
  look?: 'wide' | 'ranked'
  /** A line under a wide card, in place of its length. */
  note?: (i: Item) => string | undefined
  /** Said next to the title about the item last focused. */
  why?: (i: Item) => string | undefined
  tabs?: { key: string; name: string; items: Item[] }[]
  /** What holding OK on a card does. */
  onHold?: (i: Item) => void
}

/** The text about the first title of a tab comes once the tabs are at rest, not while they move. */
const AFTER_TAB_MS = 140
const HEIGHT = 478, AHEAD = 2, WAITING = 7

/** Waiting says whether rows may still come: their place is then held. */
export function createRows(rows: () => Row[], waiting: () => boolean) {
  const [picked, setPicked] = createSignal<Item>()
  const current = createMemo(() => picked() ?? rows()[0]?.items[0])
  const text = settled(current, TEXT_REST_MS), picture = settled(current, ART_REST_MS)
  // The row in use, by name: a row that comes in above it must not move the focus. Rows are built just ahead of it.
  const [here, setHere] = createSignal<string>(), [reach, setReach] = createSignal(AHEAD)
  const place = () => Math.max(0, rows().findIndex((r) => r.key === here()))
  // The first row is drawn before the next is built, so the page shows sooner.
  const [drawn, setDrawn] = createSignal(false)
  const some = createMemo(() => rows().length > 0)
  createEffect(() => { if (some() && !drawn()) requestAnimationFrame(() => setTimeout(() => setDrawn(true))) })
  const built = createMemo(() => rows().slice(0, drawn() ? Math.max(reach(), place() + AHEAD) : 1).map((r) => r.key))
  // The rows next to the one in use are painted while nothing moves, so they only have to slide in.
  const still = calmed(place)
  const far = (n: number) => n !== place() && Math.abs(n - still()) > 1
  let growing: (() => void) | undefined
  onCleanup(() => growing?.())
  const grow = (to: number) => { growing?.(); growing = whenCalm(() => setReach((r) => Math.max(r, to))) }
  const reset = () => { growing?.(); setPicked(undefined); setHere(undefined); setReach(AHEAD) }

  const One = (q: { name: string }) => {
    // A row can be gone from the list a moment before its cards are taken away.
    const row = createMemo<Row | undefined>((old) => rows().find((r) => r.key === q.name) ?? old)
    const n = () => rows().findIndex((r) => r.key === q.name)
    let rest = 0
    onCleanup(() => clearTimeout(rest))
    const [tab, setTab] = createSignal<string>(), [last, setLast] = createSignal<Item>()
    onLeft(() => { setTab(undefined); setLast(undefined) })
    createEffect(on(() => row()?.items, () => setLast(undefined), { defer: true }))
    const tabs = () => row()?.tabs?.map((x) => x.key) ?? []
    const open = createMemo(() => { const x = tab(); return x && tabs().includes(x) ? x : tabs()[0] })
    const items = (x?: string) => (x ? row()?.tabs?.find((y) => y.key === x)?.items : row()?.items) ?? []
    const why = () => { const i = last() ?? row()?.items[0]; return i && row()?.why?.(i) }
    const Cards = (c: { tab?: string }) => (
      <Shelf title="" items={items(c.tab)} kind={row()?.look === 'wide' ? 'wide' : 'poster'} ranked={row()?.look === 'ranked'} caption={row()?.look === 'wide'} note={row()?.note}
        onPress={(item) => push({ name: 'detail', item })} onHold={row()?.onHold} onFocus={(i) => { setLast(i); setPicked(i) }} />
    )
    // The cards of the open tab, and of those beside it once focus is on the tabs. These are painted below it, too faint to
    // be seen, so that going to one is only a switch. One that is not there yet has gray shapes until nothing moves.
    const [kept, setKept] = createSignal<string[]>([]), [among, setAmong] = createSignal(false)
    createComputed(on([open, () => among() && here() === q.name, tabs], ([x, near, all]) => {
      if (!x) return
      const at = all.indexOf(x), add = (...k: (string | undefined)[]) => setKept((l) => [...l, ...k.filter((y): y is string => !!y && !l.includes(y))])
      if (!untrack(kept).length) add(x)
      onCleanup(whenCalm(() => {
        setKept((l) => l.filter((y) => y === x || (near && Math.abs(all.indexOf(y) - at) < 2)))
        add(x)
        if (near) stop = whenCalm(() => { add(all[at + 1]); stop = whenCalm(() => add(all[at - 1])) })
      }))
      let stop = () => {}
      onCleanup(() => stop())
    }))
    return (
      <section class="rec" classList={{ far: far(n()) }} style={{ transform: `translateY(${Math.max(0, n()) * HEIGHT}px)` }} onFocusIn={(e) => { setAmong(!!e.target.closest('.sorts')); setHere(q.name); grow(n() + 1 + AHEAD) }}>
        <div class="head">
          <h2>{row()?.title}<Show when={why()}>{(x) => <span>{x()}</span>}</Show></h2>
          <Show when={row()?.tabs}><Tabs class="sorts" items={tabs()} label={(x) => row()?.tabs?.find((y) => y.key === x)?.name ?? ''} selected={(x) => open() === x} open={(x) => { setTab(x); clearTimeout(rest); rest = window.setTimeout(() => setPicked(items(x)[0]), AFTER_TAB_MS) }} ready={() => !open() || kept().includes(open()!)} onFocusIn={() => { setPicked(items(open())[0]); for (const x of row()?.tabs ?? []) warm(x.items.slice(0, WAITING)) }} /></Show>
        </div>
        <Show when={row()?.tabs} fallback={<Cards />}><div class="sides">
          <Show when={open() && !kept().includes(open()!)}><div class="waiting"><For each={Array(WAITING).fill(0)}>{() => <i />}</For></div></Show>
          <For each={kept()}>{(x) => <div class="side" attr:data-off={open() === x ? undefined : ''}><Cards tab={x} /></div>}</For>
        </div></Show>
      </section>
    )
  }

  return {
    place, reset,
    Scene: () => <Backdrop item={picture()} patient />,
    Front: () => (
      <>
        <Show when={text()} keyed>{(it) => (
          <div class="billboard">
            <Title item={it} />
            <Show when={it.Type === 'Episode'}><p class="episode-name">{it.Name}</p></Show>
            <Facts item={it} />
            <Show when={art.overview(it)}><p class="overview" classList={{ short: it.Type === 'Episode' }}>{art.overview(it)}</p></Show>
            <Credits item={it} />
          </div>
        )}</Show>
        <Show when={rows().length} fallback={<Show when={waiting()}><div class="waiting"><For each={Array(WAITING).fill(0)}>{() => <i />}</For></div></Show>}>
          <div class="recs"><div class="rail" style={{ transform: `translateY(${-place() * HEIGHT}px)` }}><For each={built()}>{(name) => <One name={name} />}</For></div></div>
        </Show>
      </>
    ),
  }
}
