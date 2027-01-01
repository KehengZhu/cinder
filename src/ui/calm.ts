// Work that can wait until nothing moves. The TV has one thread to draw with, so whatever is built, decoded
// or painted while something slides costs that movement its frames. A key press starts a movement.
import { createEffect, createSignal, onCleanup, untrack } from 'solid-js'

/** A little longer than the longest movement (--move in global.css). */
const MOVE_MS = 460
/** Jobs run in short stretches with a gap between, so that a key pressed meanwhile is not kept waiting for all of them. */
const STRETCH_MS = 6, GAP_MS = 40
const BEHIND = 3
let until = 0, timer = 0
const jobs = new Map<() => void, number>()

/** Says that something starts to move. */
export const moving = (ms = MOVE_MS) => { until = Math.max(until, performance.now() + ms) }

const plan = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(run, ms) }
function run() {
  timer = 0
  const still = performance.now() - until
  let soonest = Infinity
  for (const [job, after] of jobs) {
    if (after > still) { soonest = Math.min(soonest, after - still); continue }
    jobs.delete(job)
    try { job() } catch (e) { reportError(e) }
    if (performance.now() - until - still > STRETCH_MS) { if (jobs.size) plan(GAP_MS); return }
  }
  if (jobs.size) plan(soonest)
}

/** Runs the job once nothing has moved for so long, after those that came before it. The returned function drops it. */
export function whenCalm(job: () => void, after = 0): () => void {
  // The same function may be waiting already, for another caller.
  const mine = () => job()
  jobs.set(mine, after)
  // One that waits longer may have set the timer.
  plan(Math.max(0, until + Math.min(...jobs.values()) - performance.now()))
  return () => { jobs.delete(mine) }
}
export const calm = (after?: number) => new Promise<void>((done) => { whenCalm(done, after) })

/** Pictures shown in one frame. Each is sent to the graphics chip as it first shows, which is busy drawing what moves. */
const PICTURES = 3
let sliding = 0, drawing = false
const pictures = new Set<() => void>()
/** Says that a page slides in. Pictures that arrive meanwhile wait for its end. */
export const slides = (ms: number) => { sliding = performance.now() + ms; moving(ms) }
function draw() {
  const left = sliding - performance.now()
  if (left > 0) { setTimeout(draw, left); return }
  let n = 0
  for (const show of pictures) { if (n++ === PICTURES) break; pictures.delete(show); show() }
  if (pictures.size) requestAnimationFrame(draw); else drawing = false
}
/** Shows a picture that is ready, a few in each frame. The returned function drops it. */
export function reveal(show: () => void): () => void {
  pictures.add(show)
  if (!drawing) { drawing = true; draw() }
  return () => { pictures.delete(show) }
}

/** How long nothing moves before something big is made ready, such as a whole page. */
export const LONG_MS = 700

/** Follows a place in a list, but only once nothing moves. It is never far behind, so that holding a key does not pile up what lies between. */
export function calmed(value: () => number): () => number {
  const [out, setOut] = createSignal(untrack(value))
  createEffect(() => { const v = value(); if (v !== untrack(out)) onCleanup(whenCalm(() => setOut(v))) })
  return () => (Math.abs(out() - value()) > BEHIND ? value() : out())
}
