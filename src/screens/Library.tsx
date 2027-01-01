import { createEffect, createMemo, createSignal, For, on, onCleanup, Show, untrack, useContext } from 'solid-js'
import type { Item } from '../api/types'
import { merge } from '../api/versions'
import { focusWhen } from '../App'
import { forget, isOff, recover } from '../nav/focus'
import { favoritesVersion, push } from '../state/app'
import { ask, bringPage, FAVORITES, type FirstPage, firstPage, isFresh, lastPage, PAGE, type Sort, SORTS } from '../state/library'
import { t, type Key } from '../state/i18n'
import { hotOrder, openShelves, type ShelfRow, shelvesOf } from '../state/shelves'
import { type Genre, isFull, looking, refreshRows, type Row as RecRow, rowsFor, rowsVersion } from '../state/recommend'
import { prepareOrders } from '../ui/ahead'
import { calmed, whenCalm } from '../ui/calm'
import { Card, onLeft, Press, Shown, Tabs } from '../ui/kit'
import { createRows, type Row } from '../ui/Rows'

const COLS = 7, ROW = 392, TOP = 268, REC_AREA = 862, ROWS_IN_SIGHT = 3, FIRST_ROWS = 5
const GENRE_NAMES: Record<Genre, Key> = { 'Sci-Fi': 'sciFi', Action: 'action', Crime: 'crime', Comedy: 'comedy', Animation: 'animation', Horror: 'horror', Romance: 'romance', chinese: 'chinese', Documentary: 'documentary' }
/** Picks says what the page opens with: recommendations from all libraries, or rows of what is in this one. */
export default function Library(p: { view: Item; picks?: 'all' | 'own'; onReady?: (ready: boolean) => void; onScroll?: (y: number) => void }) {
  let el!: HTMLDivElement
  const shown = useContext(Shown), own = p.picks === 'own'
  // Rows that were worked out again wait until the page is out of sight.
  const live = () => (own ? shelvesOf(p.view) : undefined)
  const [shelves, setShelves] = createSignal(untrack(live))
  if (own) createEffect(on(live, (s) => { if (s && (!shelves()?.done || !shown())) setShelves(s) }, { defer: true }))
  const sorts = createMemo<Sort[]>(() => { const s = shelves(), hot = s && hotOrder(s); return hot ? [hot, ...SORTS] : SORTS })
  // The first order to show depends on what the library has.
  const [sort, setSort] = createSignal<Sort | undefined>(own && !shelves() ? undefined : sorts()[0])
  // The same order can come as a new object, with other titles at its front.
  const selected = (s: Sort) => sort()?.key === s.key
  if (own) createEffect(on(() => shelves()?.hot, (hot) => { if (hot && (!sort() || !shown())) setSort(sorts()[0]) }, { defer: true }))
  const [items, setItems] = createSignal<Item[]>([])
  const [total, setTotal] = createSignal(-1)
  const [failed, setFailed] = createSignal(false)
  const [row, setRow] = createSignal(0)
  let busy = false, job = 0, got = 0

  // The place of the recommendations is held while the first are looked up.
  const kind = p.picks !== 'all' ? undefined : p.view.CollectionType === 'movies' ? 'Movie' : p.view.CollectionType === 'tvshows' ? 'Series' : undefined
  const rowTitle = (r: RecRow) => (r.because ? t(r.because.liked ? 'becauseLiked' : 'becauseWatched', r.because.name) : t(r.key === 'trending' ? 'trending' : r.key === 'genres' ? 'byGenre' : r.key === 'new' ? (kind === 'Series' ? 'newShows' : 'newReleases') : 'topRated'))
  const [found, setFound] = createSignal<RecRow[]>(kind ? rowsFor(kind) : [])
  const shelfTitle = (k: ShelfRow['key']) => t(k === 'hot' ? 'hotNow' : k === 'best' ? 'mustSee' : k === 'types' ? 'byType' : p.view.CollectionType === 'movies' ? 'newReleases' : p.view.CollectionType === 'tvshows' ? 'newShows' : 'newTitles')
  const recs = createMemo(() => own ? (shelves()?.rows ?? []).map((r): Row => ({ key: r.key, title: shelfTitle(r.key), items: r.items, tabs: r.types?.map((g) => ({ key: g.key, name: t(g.key), items: g.items })) })) : found().map((r): Row => ({ key: r.key, title: rowTitle(r), items: r.items, tabs: r.genres?.map((g) => ({ key: g.key, name: t(GENRE_NAMES[g.key]), items: g.items })) })))
  let whole = isFull()
  const renew = () => { if (kind) { whole = isFull(); setFound(rowsFor(kind)) } }
  if (kind && !recs().length) void refreshRows()
  const area = () => ((own ? recs().length || !shelves() : kind && (recs().length || looking())) ? REC_AREA : 0)
  const [below, setBelow] = createSignal(false)
  // They fill the first screen.
  const { Scene, Front, place, reset } = createRows(recs, () => true)
  // New rows wait until the page is out of sight, unless the first ones are still coming in.
  createEffect(on(rowsVersion, () => { if (!shown() || !whole) renew() }, { defer: true }))

  const query = (start: number, limit: number) => ask(p.view, sort()!, start, limit)
  const more = async () => {
    if (busy || !sort() || (total() >= 0 && got >= total())) return
    busy = true
    const n = job
    try {
      const r = await query(got, PAGE)
      if (n !== job) return
      const end = r.got === got
      got = r.got
      setItems((l) => merge(l.concat(r.Items))); setTotal(end ? got : r.TotalRecordCount); setFailed(false)
    } catch { if (n === job) setFailed(true); return } finally { if (n === job) busy = false }
    // Titles that were there already add nothing.
    if (short()) void more()
  }
  const show = (f: FirstPage) => { got = f.got; setItems(f.items); setTotal(f.total); setFailed(false) }
  const load = async (s?: Sort) => {
    if (!s) return
    const n = ++job, had = items()
    if (!lastPage(p.view, s)) { busy = true; await bringPage(p.view, s); if (n !== job) return }
    const old = lastPage(p.view, s)
    setRow(0)
    // Another order takes a moment to come. Until then the cards of the last one stay up.
    if (old) show(old); else { got = 0; setTotal(-1) }
    busy = !old
    if (old && (!shown() || isFresh(p.view, s))) return
    try {
      const now = await firstPage(p.view, s)
      // Once more has loaded below, the list stays as it is until the next visit.
      if (n !== job || (old && (got !== old.got || busy))) return
      show(now)
      if (!isOff(el) && document.activeElement === document.body && had.length) recover()
    } catch { if (n === job && !old) { setItems([]); setFailed(true) } } finally { if (n === job && !old) busy = false }
  }
  createEffect(on(sort, load))
  // Coming back to the page asks again for what is out of date. Leaving it takes it back to its start.
  createEffect(on(shown, (now) => {
    if (!now) return
    if (own) void openShelves(p.view)
    const s = sort()
    if (s && !isFresh(p.view, s)) void load(s)
  }, { defer: true }))
  onLeft(() => {
    // Out of sight, the first screen is enough to keep.
    forget(el); setBelow(false); if (area()) setGrid(0); reset(); renew(); setShelves((s) => untrack(live) ?? s)
    const s = sorts()[0]
    if (!sort()) return
    if (!selected(s)) setSort(s); else if (lastPage(p.view, s)) void load(s)
  })
  // A favorite removed on its page leaves this list too. Cards that stay keep their place and focus.
  createEffect(on(favoritesVersion, async () => {
    if (p.view.Type !== FAVORITES) return
    const n = ++job
    busy = true
    try {
      const r = await query(0, Math.max(PAGE, got))
      if (n !== job) return
      const had = new Map(items().map((i) => [i.Id, i]))
      got = r.got
      setItems(merge(r.Items).map((i) => had.get(i.Id) ?? i)); setTotal(r.TotalRecordCount)
      if (!isOff(el)) recover()
    } catch { /* The list stays as it was. */ } finally { if (n === job) busy = false }
  }, { defer: true }))
  const ready = createMemo(() => (!own || !!shelves()) && !!((own && recs().length) || items().length || failed() || total() === 0))
  focusWhen(ready, () => el)
  createEffect(() => p.onReady?.(ready()))
  onCleanup(() => p.onReady?.(false))
  if (own) void openShelves(p.view)

  /** Whether focus is so near the end that more is needed. */
  const short = () => (row() + 6) * COLS > items().length
  // Rows come and go while nothing moves. One step away everything is there already.
  const still = calmed(row)
  const first = () => Math.max(0, Math.min(row(), still()) - 1), end = () => Math.max(row() + 4, still() + 5)
  // Below a screen of rows the posters come once things are at rest: building them all at once would hold up the switch to this page.
  // Then they come row by row.
  const [grid, setGrid] = createSignal(0)
  createEffect(() => {
    if (grid() >= FIRST_ROWS || !ready()) return
    if (!area()) setGrid(FIRST_ROWS)
    else if (below() && grid() < ROWS_IN_SIGHT) setGrid(ROWS_IN_SIGHT)
    else if (shown()) onCleanup(whenCalm(() => setGrid((n) => n + 1)))
  })
  const cells = createMemo(() => items().slice(first() * COLS, (grid() < FIRST_ROWS ? Math.max(grid(), below() ? row() + ROWS_IN_SIGHT : 0) : end()) * COLS))
  const at = (i: number) => { setBelow(true); const r = Math.floor(i / COLS); setRow(r); p.onScroll?.(r); if (short()) void more() }

  return (
    <div class="library" ref={el}>
      <Show when={area()}><div class="scene" classList={{ away: below() }}><Scene /></div></Show>
      <div class="flow" style={{ transform: `translateY(${-(below() ? area() : 0) - (row() ? row() * ROW + 130 : 0)}px)` }}>
      <Show when={area()}>
        <div class="popular" classList={{ away: below() }} onFocusIn={() => { setBelow(false); setRow(0); p.onScroll?.(0) }}>
          <Front />
        </div>
      </Show>
      <div class="heading" classList={{ away: row() > 0, later: !below() && place() < recs().length - 1 }} style={{ top: `${150 + area()}px` }}>
        <Show when={area()} fallback={<h1>{p.view.Name}</h1>}><h2>{t('allIn', p.view.Name).replace(/([\u4e00-\u9fff])(\w)/, '$1 $2')}</h2></Show>
        <Tabs class="sorts" items={sorts()} label={(s) => t(s.key)} selected={selected} open={setSort} onFocusIn={() => { setBelow(true); setRow(0); p.onScroll?.(0); void prepareOrders(p.view, sorts()) }} />
      </div>
      <div class="grid" data-group="grid" data-cols={COLS} style={{ top: `${TOP + area()}px` }}>
        <For each={cells()}>{(it, i) => {
          const n = () => first() * COLS + i()
          return <div class="cell" style={{ transform: `translate(${(n() % COLS) * 254}px, ${Math.floor(n() / COLS) * ROW}px)` }}><Card item={it} kind="poster" onPress={() => push({ name: 'detail', item: it })} onFocus={() => at(n())} /></div>
        }}</For>
      </div>
      </div>
      <Show when={total() === 0}><p class="notice">{t('empty')}</p></Show>
      <Show when={failed() && !items().length}><div class="notice" data-group="row"><p>{t('failed')}</p><Press class="pill" onPress={more}>{t('retry')}</Press></div></Show>
    </div>
  )
}
