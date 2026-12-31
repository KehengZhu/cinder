import { batch, createEffect, createSignal, For, on, onCleanup, onMount } from 'solid-js'
import type { Item } from '../api/types'
import { pop } from '../state/app'
import { t } from '../state/i18n'
import { prepareLibrary } from '../ui/ahead'
import { Icon, Press, Shown, slide, Tabs } from '../ui/kit'
import Library from './Library'

const STAY = 4, NEXT_MS = 500

/** One of many libraries, with the others beside it: resting on a name opens that library. */
export default function Category(p: { view: Item; among: Item[] }) {
  let strip!: HTMLElement, page!: HTMLDivElement
  const [view, setView] = createSignal(p.view)
  // The last few stay built and only hide, so going back to one is only a switch.
  const [built, setBuilt] = createSignal([p.view])
  let recent = [p.view]
  const [ready, setReady] = createSignal<ReadonlySet<string>>(new Set()), [scrolled, setScrolled] = createSignal(false)
  const tell = (v: Item, is: boolean) => setReady((s) => { if (s.has(v.Id) === is) return s; const now = new Set(s); if (is) now.add(v.Id); else now.delete(v.Id); return now })
  const [x, setX] = createSignal(0)
  const center = (tab: HTMLElement) => { const run = tab.parentElement!, room = run.parentElement!.offsetWidth; setX(Math.max(0, Math.min(tab.offsetLeft + (tab.offsetWidth - room) / 2, run.offsetWidth - room))) }
  onMount(() => center(strip.querySelector<HTMLElement>('.tab.selected')!))
  const open = (v: Item) => {
    const side = p.among.indexOf(v) < p.among.indexOf(view()) ? -1 : 1
    batch(() => {
      setScrolled(false); setView(v)
      recent = [v, ...recent.filter((o) => o !== v)].slice(0, STAY)
      setBuilt((l) => (l.includes(v) ? l : [...l.filter((o) => recent.includes(o)), v]))
    })
    slide(page, side)
  }
  // The next ones over are likely to follow.
  createEffect(on(view, (v) => {
    const at = p.among.indexOf(v), timer = setTimeout(async () => { for (const o of [p.among[at + 1], p.among[at - 1]]) if (o && view() === v) await prepareLibrary(o) }, NEXT_MS)
    onCleanup(() => clearTimeout(timer))
  }))
  return (
    <>
      <nav class="strip" ref={strip} classList={{ away: scrolled() }} style={{ '--x': `${-x()}px` }} onFocusIn={(e) => { setScrolled(false); if ((e.target as HTMLElement).matches('.tab')) center(e.target as HTMLElement) }}>
        <Tabs class="tabs" before={() => <Press class="back" onPress={pop}><Icon name="back" />{t('libraries')}</Press>} items={p.among} label={(v) => v.Name} selected={(v) => v.Id === view().Id} open={open} ready={() => ready().has(view().Id)} />
      </nav>
      <div class="page" ref={page}>
        <For each={built()}>{(v) => (
          <div class="pane" inert={view() !== v}><Shown.Provider value={() => view() === v}>
            <Library view={v} picks="own" onReady={(is) => tell(v, is)} onScroll={(y) => { if (view() === v) setScrolled(y > 0) }} />
          </Shown.Provider></div>
        )}</For>
      </div>
    </>
  )
}
