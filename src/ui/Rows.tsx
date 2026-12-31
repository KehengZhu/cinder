// The top of Home, Movies and TV Shows: rows of titles, with the focused one's picture and facts above.
import { createEffect, createMemo, createSignal, For, on, onCleanup, Show } from 'solid-js'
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
}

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
    const [tab, setTab] = createSignal<string>(), [last, setLast] = createSignal<Item>()
    onLeft(() => { setTab(undefined); setLast(undefined) })
    createEffect(on(() => row()?.items, () => setLast(undefined), { defer: true }))
    const tabs = () => row()?.tabs?.map((x) => x.key) ?? []
    const open = createMemo(() => { const x = tab(); return x && tabs().includes(x) ? x : tabs()[0] })
    const items = (x?: string) => (x ? row()?.tabs?.find((y) => y.key === x)?.items : row()?.items) ?? []
    const why = () => { const i = last() ?? row()?.items[0]; return i && row()?.why?.(i) }
    const Cards = (c: { tab?: string }) => (
      <Shelf title="" items={items(c.tab)} kind={row()?.look === 'wide' ? 'wide' : 'poster'} ranked={row()?.look === 'ranked'} caption={row()?.look === 'wide'} note={row()?.note}
        onPress={(item) => push({ name: 'detail', item })} onFocus={(i) => { setLast(i); setPicked(i) }} />
    )
    return (
      <section class="rec" classList={{ far: far(n()) }} style={{ transform: `translateY(${Math.max(0, n()) * HEIGHT}px)` }} onFocusIn={() => { setHere(q.name); grow(n() + 1 + AHEAD) }}>
        <div class="head">
          <h2>{row()?.title}<Show when={why()}>{(x) => <span>{x()}</span>}</Show></h2>
          <Show when={row()?.tabs}><Tabs class="sorts" items={tabs()} label={(x) => row()?.tabs?.find((y) => y.key === x)?.name ?? ''} selected={(x) => open() === x} open={(x) => { setTab(x); setPicked(items(x)[0]) }} onFocusIn={() => { setPicked(items(open())[0]); for (const x of row()?.tabs ?? []) warm(x.items.slice(0, WAITING)) }} /></Show>
        </div>
        <Show when={row()?.tabs} fallback={<Cards />}><Show when={open()} keyed>{(x) => <Cards tab={x} />}</Show></Show>
      </section>
    )
  }

  return {
    place, reset,
    Scene: () => <Backdrop item={picture()} />,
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
