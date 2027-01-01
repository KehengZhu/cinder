// A page among others in the same place, of which one shows. The others stay built. Those used last also keep what
// was painted of them, so going to one is only a switch: painting a page takes this TV about 80 ms, in the middle
// of the slide. That costs graphics memory, some 15 MB a page, so only a few keep it, and none while a video plays.
// Going to one that was not painted, or not even built, slides in gray shapes instead, which cost next to nothing. The
// page takes their place once nothing moves.
import { createComputed, createEffect, createSignal, For, type JSX, on, onCleanup, Show, untrack } from 'solid-js'
import { calm, whenCalm } from './calm'
import { Shown } from './kit'

const PAINTED = 4, LOOK_MS = 250, GLIMPSE_MS = 500
/** Pages that keep what was painted, in all places together, the one used last first. */
const [painted, setPainted] = createSignal<object[]>([])

/** Says that all pages were hidden and lost what was painted. They are painted again once nothing covers them. */
export const lostPaint = () => setPainted([])

/** What stands in for a page: cards of the kind it starts with. */
export type Bones = 'poster' | 'wide' | 'tiles' | 'grid'
const COUNT: Record<Bones, number> = { poster: 7, wide: 4, tiles: 8, grid: 14 }

/** Top says whether nothing covers the place these pages are in. Now has the page built at once, when nothing slides. */
export function Pane(p: { shown: boolean; top: boolean; bones?: Bones; now?: boolean; children: JSX.Element }) {
  let el!: HTMLDivElement, gone = false, seen = false
  const me = {}
  const [glimpse, setGlimpse] = createSignal(false)
  const warm = () => painted().includes(me)
  // Whether the page is there, and whether it still hides behind the shapes.
  const [begun, setBegun] = createSignal(untrack(() => !p.shown || !!p.now)), [veiled, setVeiled] = createSignal(false)
  createComputed(on(() => p.shown, (shown) => {
    if (!shown) { setVeiled(false); return }
    if (untrack(begun) && (untrack(warm) || p.now && !seen)) return
    setVeiled(true)
    onCleanup(whenCalm(() => { setBegun(true); setVeiled(false) }))
  }))
  createEffect(() => { if (p.shown && !veiled()) { seen = true; setPainted((l) => [me, ...l.filter((x) => x !== me)].slice(0, PAINTED)) } })
  // The TV paints only what shows. So a page nobody has seen yet shows once, far too faint to be seen, while nothing moves.
  const paint = async () => {
    // One that was left before it was built is built now.
    setBegun(true)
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
    <>
      <Show when={veiled()}><div class={`bones ${p.bones ?? 'poster'}`} aria-hidden="true"><For each={Array(COUNT[p.bones ?? 'poster']).fill(0)}>{() => <i />}</For></div></Show>
      <div class="pane" ref={el} aria-hidden={!p.shown} attr:data-off={p.shown ? undefined : ''} attr:data-veiled={veiled() ? '' : undefined} attr:data-cold={p.shown || warm() ? undefined : ''} attr:data-glimpse={glimpse() && !p.shown ? '' : undefined}>
        <Shown.Provider value={() => p.shown}><Show when={begun()}>{p.children}</Show></Shown.Provider>
      </div>
    </>
  )
}
