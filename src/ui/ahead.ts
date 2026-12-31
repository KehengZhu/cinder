// Gets things ready before they are asked for. Once focus rests near something, its lists and pictures
// are fetched, a few at a time and never while something moves. Pictures stay in the TV's own cache for a year.
import type { Item } from '../api/types'
import { BY_ADDED, firstPage, isFresh, type Sort } from '../state/library'
import { hotOrder, openShelves, shelvesOf } from '../state/shelves'
import * as art from './art'
import { calm, whenCalm } from './calm'
import { W } from './painter'

const AT_ONCE = 3, WAITING = 80, ROW = 7, SCREEN = 14, REMEMBERED = 3000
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

/** Gets these orders of a library ready. */
export async function prepareOrders(v: Item, orders: Sort[]) {
  for (const s of orders) try { await calm(); warm((await firstPage(v, s)).items.slice(0, SCREEN)) } catch { /* It is asked for again when opened. */ }
}
/** Gets a library ready to open. */
export async function prepareLibrary(v: Item) {
  await openShelves(v)
  const s = shelvesOf(v), top = s?.rows[0]?.items ?? [], order = (s && hotOrder(s)) ?? BY_ADDED
  // The big picture is read by a worker, with fetch.
  if (top[0]) add(art.backdrop(top[0], W), (src) => fetch(src).then((r) => r.blob()))
  warm(top.slice(0, ROW))
  if (!isFresh(v, order)) await prepareOrders(v, [order])
}
