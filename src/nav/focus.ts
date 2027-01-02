// Remote navigation. Focus is real DOM focus. Focusable elements carry data-f and sit in groups:
//   data-group="row"             left/right walk it, up/down leave it
//   data-group="col"             up/down walk it, left/right leave it
//   data-group="grid" data-cols  both
// Leaving a group goes to the next one in document order and lands where that group was last left.
// This reads no layout, so holding a key stays cheap even while rows are still sliding.
// Pages and screens that are built but do not show carry data-off, and nothing in them takes focus.
import { moving } from '../ui/calm'

export type Dir = 'left' | 'right' | 'up' | 'down'

const items = (g: Element) => Array.from(g.querySelectorAll<HTMLElement>('[data-f]')).filter((e) => e.closest('[data-group]') === g)
const last = new WeakMap<Element, HTMLElement>()
/** Whether this is in a page or screen that does not show. */
export const isOff = (e: Element) => !!e.closest('[data-off]')
/** Groups that can take focus. */
const groupsIn = (root: Element, which = '[data-group]') => Array.from(root.querySelectorAll(which)).filter((g) => !isOff(g))
/** Makes the groups in root start at their first element again. */
export const forget = (root: Element) => root.querySelectorAll('[data-group]').forEach((g) => last.delete(g))

/** The topmost open layer: a dialog when there is one, else the visible screen. */
const scope = () => Array.from(document.querySelectorAll<HTMLElement>('[data-scope]')).filter((s) => !isOff(s)).at(-1) ?? document.body

export function focus(el?: HTMLElement | null) { el?.focus({ preventScroll: true }) }

function enter(g: Element): boolean {
  const list = items(g)
  if (!list.length) return false
  const kept = last.get(g)
  focus(kept && list.includes(kept) ? kept : list.find((e) => e.hasAttribute('data-first')) ?? list[0])
  return true
}

/** Says whether there was anything to focus. */
export function focusFirst(root: Element = scope()): boolean {
  const wanted = root.querySelector<HTMLElement>('[data-autofocus]')
  if (wanted) { focus(wanted); return true }
  return groupsIn(root).some((g) => !g.hasAttribute('data-side') && enter(g))
}

/** Puts focus back when the element that had it is gone: on the poster grid if there is one, else on the page rather than the tabs above it. */
export function recover() {
  const a = document.activeElement
  if (a && a !== document.body) return
  const root = scope(), card = groupsIn(root, '[data-group="grid"]')[0]?.querySelector<HTMLElement>('[data-f]')
  if (card) { focus(card); return }
  if (root.querySelector('[data-autofocus]') || !groupsIn(root).some((g) => !g.hasAttribute('data-side') && !g.closest('nav') && enter(g))) focusFirst()
}

export function move(dir: Dir): boolean {
  const root = scope()
  const cur = document.activeElement as HTMLElement | null
  const g = cur?.closest('[data-group]')
  if (!cur || !g || !root.contains(cur)) { focusFirst(root); return true }
  const list = items(g), i = list.indexOf(cur), kind = g.getAttribute('data-group')
  const cols = kind === 'grid' ? Number(g.getAttribute('data-cols')) : 1
  const horizontal = dir === 'left' || dir === 'right'
  const step = dir === 'left' || dir === 'up' ? -1 : 1

  if (horizontal && kind !== 'col') {
    const next = list[i + step]
    if (next && (kind === 'row' || Math.floor(i / cols) === Math.floor((i + step) / cols))) { focus(next); return true }
  } else if (!horizontal && kind === 'col') {
    if (list[i + step]) { focus(list[i + step]); return true }
  } else if (!horizontal && kind === 'grid') {
    const next = list[i + step * cols] ?? (step > 0 && Math.floor(i / cols) < Math.floor((list.length - 1) / cols) ? list.at(-1) : undefined)
    if (next) { focus(next); return true }
  }

  const groups = groupsIn(root)
  if (horizontal) {
    // Sideways out of a group only reaches one that says it lies there.
    const side = groups.find((x) => x !== g && x.getAttribute('data-side') === dir)
    if (side) return enter(side)
    if (g.getAttribute('data-side') && g.getAttribute('data-side') !== dir) {
      for (const x of groups) if (!x.hasAttribute('data-side') && enter(x)) return true
    }
    return false
  }
  const flow = groups.filter((x) => !x.hasAttribute('data-side') || x === g)
  for (let k = flow.indexOf(g) + step; k >= 0 && k < flow.length; k += step) if (enter(flow[k])) return true
  return false
}

const KEYS: Record<number, Dir> = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' }
export const KEY = { ok: 13, back: 461, play: 415, pause: 19, stop: 413, rewind: 412, forward: 417, red: 403, green: 404, yellow: 405, blue: 406 }
export const isBack = (e: KeyboardEvent) => e.keyCode === KEY.back || e.key === 'Escape' || (e.key === 'Backspace' && !(e.target instanceof HTMLInputElement))

type Handler = (e: KeyboardEvent) => boolean | void
const handlers: Handler[] = []

/** Adds a key handler. The newest runs first, and returning true ends the key there. */
export function onKeys(h: Handler) {
  handlers.push(h)
  return () => { const i = handlers.indexOf(h); if (i >= 0) handlers.splice(i, 1) }
}

const REPEAT_MS = 85
let lastMove = 0

export function startNavigation() {
  document.addEventListener('focusin', (e) => {
    const el = e.target as HTMLElement
    const g = el.closest?.('[data-group]')
    if (g && el.hasAttribute('data-f')) last.set(g, el)
  })
  document.addEventListener('keydown', (e) => {
    moving()
    for (let i = handlers.length - 1; i >= 0; i--) if (handlers[i](e)) { e.preventDefault(); return }
    const dir = KEYS[e.keyCode]
    if (!dir) return
    if (e.target instanceof HTMLInputElement && (dir === 'left' || dir === 'right') && e.target.value) return
    e.preventDefault()
    if (e.repeat && e.timeStamp - lastMove < REPEAT_MS) return
    lastMove = e.timeStamp
    move(dir)
  })
}
