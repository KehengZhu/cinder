// Ratings worth showing: IMDb's when enough people voted there (see webos/update-ratings.cjs), else the
// server's unless it looks like one or two votes.
import { createSignal } from 'solid-js'
import type { Item } from '../api/types'
import { luna, onTV } from '../platform/webos'
import { stack } from './app'

declare global { interface Window { __ratings?: [count: number, data: string, made: number] } }

let ids = new Uint32Array(0), marks = new Uint8Array(0), made = 0
const [ready, setReady] = createSignal(false)
let arrived!: () => void
/** Done once it is known whether there is a table. */
export const ratingsIn = new Promise<void>((r) => { arrived = r })
const [version, setVersion] = createSignal(0)

function unpack() {
  if (window.__ratings) {
    const [count, data] = window.__ratings, s = atob(data)
    ids = new Uint32Array(count); marks = new Uint8Array(count)
    for (let i = 0, n = 0, id = 0; n < count; n++) {
      let step = 0, shift = 0, b: number
      do { b = s.charCodeAt(i++); step |= (b & 127) << shift; shift += 7 } while (b & 128)
      ids[n] = id += step; marks[n] = s.charCodeAt(i++)
    }
    made = window.__ratings[2]
    window.__ratings = undefined
  }
  setReady(true); setVersion((n) => n + 1); arrived()
}

export function loadRatings() {
  if (import.meta.env.DEV) { setReady(true); arrived(); return }
  const s = document.createElement('script')
  s.src = `ratings.js?${Date.now()}`; s.async = true
  s.onload = s.onerror = () => { unpack(); s.remove() }
  document.head.append(s)
}

// ---- Weekly update ----
// IMDb lets no web page read its file, so on a rooted TV the Homebrew Channel's root service runs the
// script that comes with the app. A released package has no ratings in it, since IMDb's file is for
// personal use only, so there the first update fetches them. Without that service the server's show.
const APP = '/media/developer/apps/usr/palm/applications/app.cinder.tv'
const UPDATE = `nice -n 19 node ${APP}/update-ratings.cjs ${APP}/ratings.js`
const TRIED = 'cinder.ratings.tried'
const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR

async function update() {
  if (Date.now() - made < 7 * DAY || Date.now() - Number(localStorage.getItem(TRIED) ?? 0) < (made ? DAY : HOUR)) return
  if (document.hidden || stack().some((s) => s.name === 'player')) return
  localStorage.setItem(TRIED, String(Date.now()))
  const r = await luna('luna://org.webosbrew.hbchannel.service/exec', { command: UPDATE }, 5 * MINUTE)
  if (r?.returnValue) loadRatings()
}

/** Looks a minute after the start and then every hour, never while something plays. */
export function keepRatingsFresh() {
  if (!onTV) return
  setTimeout(() => void update(), MINUTE)
  setInterval(() => void update(), HOUR)
}

/** What the table has for a title: ten times the rating, and 128 more if many people voted. */
function mark(i: Item): number | undefined {
  const id = Number(Object.entries(i.ProviderIds ?? {}).find(([k]) => k.toLowerCase() === 'imdb')?.[1]?.match(/^tt(\d+)$/)?.[1])
  if (!id) return
  let a = 0, b = ids.length - 1
  while (a <= b) { const m = (a + b) >> 1; if (ids[m] === id) return marks[m]; if (ids[m] < id) a = m + 1; else b = m - 1 }
}

/** The rating to show, or nothing when none can be trusted. Empty until the table is in. */
export function rating(i: Item): number | undefined {
  if (!ready()) return
  version()
  const r = i.CommunityRating
  const m = mark(i)
  return m ? (m & 127) / 10 : (r && !Number.isInteger(r) && r >= 3 && r < 9.5 ? r : undefined)
}

/** Whether thousands of people rated it on IMDb. */
export const wellKnown = (i: Item) => (mark(i) ?? 0) > 127
