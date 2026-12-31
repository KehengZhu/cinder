// A page among others in the same place, of which one shows. The others stay built. Those used last also keep what
// was painted of them, so going to one is only a switch: painting a page takes this TV about 80 ms, in the middle
// of the slide. That costs graphics memory, some 15 MB a page, so only a few keep it, and none while a video plays.
import { createEffect, createSignal, type JSX, on, onCleanup, untrack } from 'solid-js'
import { calm, whenCalm } from './calm'
import { Shown } from './kit'

const PAINTED = 4, LOOK_MS = 250, GLIMPSE_MS = 500
/** Pages that keep what was painted, in all places together, the one used last first. */
const [painted, setPainted] = createSignal<object[]>([])

/** Says that all pages were hidden and lost what was painted. They are painted again once nothing covers them. */
export const lostPaint = () => setPainted([])

/** Top says whether nothing covers the place these pages are in. */
export function Pane(p: { shown: boolean; top: boolean; children: JSX.Element }) {
  let el!: HTMLDivElement, gone = false, seen = false
  const me = {}
  const [glimpse, setGlimpse] = createSignal(false)
  const warm = () => painted().includes(me)
  createEffect(() => { if (p.shown) { seen = true; setPainted((l) => [me, ...l.filter((x) => x !== me)].slice(0, PAINTED)) } })
  // The TV paints only what shows. So a page nobody has seen yet shows once, far too faint to be seen, while nothing moves.
  const paint = async () => {
    do { await new Promise((r) => setTimeout(r, LOOK_MS)); await calm() } while (!gone && Array.from(el.querySelectorAll('img')).some((i) => !i.complete))
    if (gone || p.shown || !p.top || warm() || (seen && painted().length >= PAINTED)) return
    seen = true
    setPainted((l) => [...l.slice(0, 1), me, ...l.slice(1)].slice(0, PAINTED))
    setGlimpse(true)
    setTimeout(() => setGlimpse(false), GLIMPSE_MS)
  }
  createEffect(on(() => !p.shown && p.top && !warm() && (!untrack(() => seen) || painted().length < PAINTED), (cold) => { if (cold) onCleanup(whenCalm(() => void paint())) }))
  onCleanup(() => { gone = true; setPainted((l) => l.filter((x) => x !== me)) })
  return (
    <div class="pane" ref={el} aria-hidden={!p.shown} attr:data-off={p.shown ? undefined : ''} attr:data-cold={p.shown || warm() ? undefined : ''} attr:data-glimpse={glimpse() && !p.shown ? '' : undefined}>
      <Shown.Provider value={() => p.shown}>{p.children}</Shown.Provider>
    </div>
  )
}
