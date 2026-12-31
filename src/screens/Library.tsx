import { createEffect, createMemo, createSignal, For, on, Show, useContext } from 'solid-js'
import type { Item } from '../api/types'
import { merge } from '../api/versions'
import { focusWhen } from '../App'
import { forget, recover } from '../nav/focus'
import { favoritesVersion, push } from '../state/app'
import { ask, BY_ADDED, FAVORITES, type FirstPage, firstPage, isFresh, lastPage, PAGE, type Sort } from '../state/library'
import { t, type Key } from '../state/i18n'
import { type Genre, isFull, looking, refreshRows, type Row, rowsFor, rowsVersion } from '../state/recommend'
import * as art from '../ui/art'
import { ART_REST_MS, Backdrop, Card, Credits, Facts, onLeft, Press, settled, Shelf, Shown, Tabs, TEXT_REST_MS, Title } from '../ui/kit'

const COLS = 7, ROW = 392, TOP = 268, REC = 478, REC_AREA = 862, AHEAD = 2
const GENRE_NAMES: Record<Genre, Key> = { 'Sci-Fi': 'sciFi', Action: 'action', Crime: 'crime', Comedy: 'comedy', Animation: 'animation', Horror: 'horror', Romance: 'romance', chinese: 'chinese', Documentary: 'documentary' }
const SORTS: (Sort & { key: Key })[] = [
  { key: 'sortAdded', ...BY_ADDED }, { key: 'sortName', sortBy: 'SortName', sortOrder: 'Ascending' },
  { key: 'sortYear', sortBy: 'PremiereDate,SortName', sortOrder: 'Descending' }, { key: 'sortRating', sortBy: 'CommunityRating,SortName', sortOrder: 'Descending' },
]

export default function Library(p: { view: Item; onScroll?: (y: number) => void }) {
  let el!: HTMLDivElement
  const [sort, setSort] = createSignal(SORTS[0])
  const [items, setItems] = createSignal<Item[]>([])
  const [total, setTotal] = createSignal(-1)
  const [failed, setFailed] = createSignal(false)
  const [row, setRow] = createSignal(0)
  let busy = false, job = 0, got = 0
  const shown = useContext(Shown)

  // Movies and shows open with rows of recommendations. Their place is held while the first are looked up.
  const kind = p.view.CollectionType === 'movies' ? 'Movie' : p.view.CollectionType === 'tvshows' ? 'Series' : undefined
  const [recs, setRecs] = createSignal<Row[]>(kind ? rowsFor(kind) : [])
  let whole = isFull()
  const renew = () => { if (kind) { whole = isFull(); setRecs(rowsFor(kind)) } }
  if (kind && !recs().length) void refreshRows()
  const area = () => (kind && (recs().length || looking()) ? REC_AREA : 0)
  const [below, setBelow] = createSignal(false)
  // They fill the first screen: the focused title's picture and facts, over its row of posters.
  const [picked, setPicked] = createSignal<Item>()
  const current = createMemo(() => picked() ?? recs()[0]?.items[0])
  // The row in use, by name: a row that comes in above it must not move the focus. Rows are built just ahead of it.
  const [here, setHere] = createSignal<Row['key']>(), [reach, setReach] = createSignal(AHEAD)
  const place = () => Math.max(0, recs().findIndex((r) => r.key === here()))
  const built = createMemo(() => recs().slice(0, Math.max(reach(), place() + AHEAD)).map((r) => r.key))
  // New rows wait until the page is out of sight, unless the first ones are still coming in.
  createEffect(on(rowsVersion, () => { if (!shown() || !whole) renew() }, { defer: true }))
  const text = settled(current, TEXT_REST_MS), picture = settled(current, ART_REST_MS)

  const query = (start: number, limit: number) => ask(p.view, sort(), start, limit)
  const more = async () => {
    if (busy || (total() >= 0 && got >= total())) return
    busy = true
    const n = job
    try {
      const r = await query(got, PAGE)
      if (n !== job) return
      got += r.Items.length
      setItems((l) => merge(l.concat(r.Items))); setTotal(r.Items.length ? r.TotalRecordCount : got); setFailed(false)
    } catch { if (n === job) setFailed(true) } finally { if (n === job) busy = false }
  }
  const show = (f: FirstPage) => { got = f.got; setItems(f.items); setTotal(f.total); setFailed(false) }
  const load = async (s: Sort) => {
    const n = ++job, old = lastPage(p.view, s), had = items()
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
      if (!el.closest('[inert]') && document.activeElement === document.body && had.length) recover()
    } catch { if (n === job && !old) { setItems([]); setFailed(true) } } finally { if (n === job && !old) busy = false }
  }
  createEffect(on(sort, load))
  // Coming back to the page asks again for what is out of date. Leaving it takes it back to its start.
  createEffect(on(shown, (now) => {
    if (!now) return
    if (!isFresh(p.view, sort())) void load(sort())
  }, { defer: true }))
  onLeft(() => {
    forget(el); setBelow(false); setPicked(undefined); setHere(undefined); setReach(AHEAD); renew()
    if (sort() !== SORTS[0]) setSort(SORTS[0]); else if (lastPage(p.view, sort())) void load(sort())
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
      got = r.Items.length
      setItems(merge(r.Items).map((i) => had.get(i.Id) ?? i)); setTotal(r.TotalRecordCount)
      if (!el.closest('[inert]')) recover()
    } catch { /* The list stays as it was. */ } finally { if (n === job) busy = false }
  }, { defer: true }))
  focusWhen(() => items().length || failed() || total() === 0, () => el)

  const first = () => Math.max(0, row() - 1)
  const cells = createMemo(() => items().slice(first() * COLS, (row() + 4) * COLS))
  const at = (i: number) => { setBelow(true); const r = Math.floor(i / COLS); setRow(r); p.onScroll?.(r); if ((r + 6) * COLS > items().length) more() }

  const Rec = (q: { name: Row['key'] }) => {
    // A row can be gone from the list a moment before its cards are taken away.
    const row = createMemo<Row | undefined>((old) => recs().find((r) => r.key === q.name) ?? old)
    const n = () => recs().findIndex((r) => r.key === q.name)
    const [genre, setGenre] = createSignal<Genre>()
    onLeft(() => setGenre(undefined))
    const tabs = () => row()?.genres?.map((g) => g.key) ?? []
    const open = createMemo(() => { const g = genre(); return g && tabs().includes(g) ? g : tabs()[0] })
    const items = (g?: Genre) => (g ? row()?.genres?.find((x) => x.key === g)?.items : row()?.items) ?? []
    const title = () => { const b = row()?.because; return b ? t(b.liked ? 'becauseLiked' : 'becauseWatched', b.name) : t(q.name === 'trending' ? 'trending' : q.name === 'genres' ? 'byGenre' : q.name === 'new' ? (kind === 'Series' ? 'newShows' : 'newReleases') : 'topRated') }
    const Cards = (c: { genre?: Genre }) => <Shelf title="" items={items(c.genre)} kind="poster" onPress={(item) => push({ name: 'detail', item })} onFocus={setPicked} />
    return (
      <section class="rec" style={{ transform: `translateY(${Math.max(0, n()) * REC}px)` }} onFocusIn={() => { setHere(q.name); setReach((r) => Math.max(r, n() + 1 + AHEAD)) }}>
        <div class="head">
          <h2>{title()}</h2>
          <Show when={row()?.genres}><Tabs class="sorts" items={tabs()} label={(g) => t(GENRE_NAMES[g])} selected={(g) => open() === g} open={(g) => { setGenre(g); setPicked(items(g)[0]) }} onFocusIn={() => setPicked(items(open())[0])} /></Show>
        </div>
        <Show when={row()?.genres} fallback={<Cards />}><Show when={open()} keyed>{(g) => <Cards genre={g} />}</Show></Show>
      </section>
    )
  }

  return (
    <div class="library" ref={el}>
      <Show when={area()}><div class="scene" classList={{ away: below() }}><Backdrop item={picture()} /></div></Show>
      <div class="flow" style={{ transform: `translateY(${-(below() ? area() : 0) - (row() ? row() * ROW + 130 : 0)}px)` }}>
      <Show when={area()}>
        <div class="popular" classList={{ away: below() }} onFocusIn={() => { setBelow(false); setRow(0); p.onScroll?.(0) }}>
          <Show when={text()} keyed>{(it) => (
            <div class="billboard">
              <Title item={it} />
              <Facts item={it} />
              <Show when={art.overview(it)}><p class="overview">{art.overview(it)}</p></Show>
              <Credits item={it} />
            </div>
          )}</Show>
          <Show when={recs().length} fallback={<div class="waiting"><For each={Array(COLS).fill(0)}>{() => <i />}</For></div>}>
            <div class="recs"><div class="rail" style={{ transform: `translateY(${-place() * REC}px)` }}><For each={built()}>{(name) => <Rec name={name} />}</For></div></div>
          </Show>
        </div>
      </Show>
      <div class="heading" classList={{ away: row() > 0, later: !below() && place() < recs().length - 1 }} style={{ top: `${150 + area()}px` }}>
        <Show when={area()} fallback={<h1>{p.view.Name}</h1>}><h2>{t('allIn', p.view.Name)}</h2></Show>
        <Tabs class="sorts" items={SORTS} label={(s) => t(s.key)} selected={(s) => sort() === s} open={setSort} onFocusIn={() => { setBelow(true); setRow(0); p.onScroll?.(0) }} />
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
