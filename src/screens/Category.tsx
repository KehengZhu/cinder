import { batch, createEffect, createSignal, For, on, onCleanup, onMount } from 'solid-js'
import type { Item } from '../api/types'
import { pop } from '../state/app'
import { t } from '../state/i18n'
import { shelvesOf } from '../state/shelves'
import { calm, whenCalm } from '../ui/calm'
import { Icon, Press, slide, Tabs } from '../ui/kit'
import { Pane } from '../ui/Pane'
import Library from './Library'

const STAY = 4, NEXT_MS = 200, NEXT_CALM_MS = 120

/** One of many libraries, with the others beside it: resting on a name opens that library. */
export default function Category(p: { view: Item; among: Item[]; top: boolean }) {
  let strip!: HTMLElement, page!: HTMLDivElement
  const [view, setView] = createSignal(p.view)
  // The last few stay built and only hide, so going back to one is only a switch.
  const [built, setBuilt] = createSignal([p.view])
  let recent = [p.view], drop: (() => void) | undefined, going: 1 | -1 = 1
  onCleanup(() => drop?.())
  /** What stays when another one is built. Of a full set, the one not used for longest goes, but none of these. */
  const keepFor = (l: Item[], ...wanted: (Item | undefined)[]) => {
    if (l.length < STAY) return l
    const age = (o: Item) => { const n = recent.indexOf(o); return wanted.includes(o) ? -1 : n < 0 ? Infinity : n }
    const drop = l.reduce((a, b) => (age(b) >= age(a) ? b : a))
    return l.filter((o) => o !== drop)
  }
  const [ready, setReady] = createSignal<ReadonlySet<string>>(new Set()), [scrolled, setScrolled] = createSignal(false)
  const tell = (v: Item, is: boolean) => setReady((s) => { if (s.has(v.Id) === is) return s; const now = new Set(s); if (is) now.add(v.Id); else now.delete(v.Id); return now })
  const [x, setX] = createSignal(0)
  // The names never change, so they are measured once.
  let sizes: { room: number; all: number; at: Map<Element, number> } | undefined
  const measure = (run: HTMLElement) => ({ room: run.parentElement!.offsetWidth, all: run.offsetWidth, at: new Map(Array.from(run.children as HTMLCollectionOf<HTMLElement>, (c) => [c, c.offsetLeft + c.offsetWidth / 2])) })
  const center = (tab: HTMLElement) => { const { room, all, at } = sizes ??= measure(tab.parentElement!); setX(Math.max(0, Math.min(at.get(tab)! - room / 2, all - room))) }
  // The names come first, so that OK is answered at once, and the library with the next picture.
  const [begun, setBegun] = createSignal(false)
  onMount(() => { center(strip.querySelector<HTMLElement>('.tab.selected')!); requestAnimationFrame(() => setTimeout(() => setBegun(true))) })
  const open = (v: Item) => {
    const side = p.among.indexOf(v) < p.among.indexOf(view()) ? -1 : 1
    batch(() => {
      setScrolled(false); setView(v)
      recent = [v, ...recent.filter((o) => o !== v)]
      setBuilt((l) => (l.includes(v) ? l : [...l, v]))
    })
    slide(page, side)
    // Taking a page apart costs time too.
    drop?.(); drop = whenCalm(() => setBuilt((l) => { while (l.length > STAY) l = keepFor(l, v); return l }))
    going = side
  }
  // The next ones over are likely to follow, first the one in the direction taken last. Only those that were
  // open before are made ready: the server is not asked about a library nobody went to.
  createEffect(on(view, (v) => {
    const at = p.among.indexOf(v), timer = setTimeout(async () => {
      const beside = [p.among[at + going], p.among[at - going]]
      for (const o of beside) {
        if (!o || view() !== v || !p.top || !shelvesOf(o)) continue
        await calm(NEXT_CALM_MS)
        if (view() === v && p.top) setBuilt((l) => (l.includes(o) ? l : [...keepFor(l, v, ...beside), o]))
      }
    }, NEXT_MS)
    onCleanup(() => clearTimeout(timer))
  }))
  return (
    <>
      <nav class="strip" ref={strip} classList={{ away: scrolled() }} style={{ '--x': `${-x()}px` }} onFocusIn={(e) => { setScrolled(false); if ((e.target as HTMLElement).matches('.tab')) center(e.target as HTMLElement) }}>
        <Tabs class="tabs" before={() => <Press class="back" onPress={pop}><Icon name="back" />{t('libraries')}</Press>} items={p.among} label={(v) => v.Name} selected={(v) => v.Id === view().Id} open={open} ready={() => ready().has(view().Id)} />
      </nav>
      <div class="page" ref={page}>
        <For each={begun() ? built() : []}>{(v) => (
          <Pane now={v === p.view} shown={view() === v} top={p.top}>
            <Library view={v} picks="own" onReady={(is) => tell(v, is)} onScroll={(y) => { if (view() === v) setScrolled(y > 0) }} />
          </Pane>
        )}</For>
      </div>
    </>
  )
}
