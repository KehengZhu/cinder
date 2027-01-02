// Gets things ready before they are asked for. Once focus rests near something, its pictures
// are fetched, a few at a time and never while something moves. Pictures stay in the TV's own cache for a year.
import type { Item } from '../api/types'
import * as art from './art'
import { whenCalm } from './calm'

const AT_ONCE = 3, WAITING = 80, REMEMBERED = 3000
const had = new Set<string>()
let queue: (() => Promise<unknown>)[] = [], active = 0
let starting = false
function start() {
  while (active < AT_ONCE && queue.length) { active++; queue.shift()!().catch(() => {}).finally(() => { active--; pump() }) }
}
function pump() { if (!starting && queue.length) { starting = true; whenCalm(() => { starting = false; start() }) } }
function add(src: string | undefined, get: (src: string) => Promise<unknown>) {
  if (!src || had.has(src)) return
  // Asking for one again only finds it in the TV's cache.
  if (had.size > REMEMBERED) had.clear()
  had.add(src)
  queue.push(() => get(src))
  // Focus has moved on from what waited longest.
  if (queue.length > WAITING) queue = queue.slice(-WAITING)
}
const picture = (src: string) => new Promise((done) => { const i = new Image(); i.onload = i.onerror = done; i.src = src })
export function warm(items: Item[], kind: 'poster' | 'wide' = 'poster') { for (const i of items) add(kind === 'wide' ? art.wide(i) : art.poster(i), picture); pump() }
