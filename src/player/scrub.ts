// Seeking with the arrow keys. A tap is one step. Holding a key moves on in every frame, faster the longer it is held,
// whatever rate the remote repeats keys at. The bar is moved here, outside of Solid: the text beside it, which the TV
// has to lay out, follows some ten times a second.

const STEP_S = 10
/** A key held this long is no tap. The remote's own first repeat comes only after half a second. */
const HOLD_MS = 240
/** Without a repeat for so long the key must be up, even if nothing said so. The first one takes longer. */
const FIRST_REPEAT_MS = 1100, LOST_MS = 450
const TEXT_MS = 100
/** The bar covers most of a step in this time. */
const EASE_MS = 45
/** Seconds of film for each second held: at the start, more for each second, more for its square, and at most. A short film has less to cross. */
const SLOWEST = 60, FASTER = 110, FASTER_STILL = 35, FASTEST = 1200, CROSSING_S = 7, LEAST = 120
/** When the film goes there: soon after a key that was held, later after a tap, as more may follow. */
const AFTER_HOLD_MS = 220, AFTER_TAP_MS = 500

export interface ScrubView {
  /** Where the film is, and how long. */
  now: () => number; length: () => number
  /** Puts the bar there. */
  draw: (s: number) => void
  /** The time to show, or nothing once the seek was dropped. */
  aim: (s: number | undefined) => void
  seek: (s: number) => void
}

export class Scrub {
  /** Whether a place was chosen that the film has not been told of yet. */
  active = false
  private to = 0
  private at = 0
  private dir = 0
  private key = 0
  private since = 0
  private heard = 0
  private lost = 0
  private told = 0
  private last = 0
  private frame = 0
  private holding = 0
  private commit = 0
  constructor(private v: ScrubView) {}

  get moving() { return this.frame !== 0 }

  press(key: number, dir: -1 | 1, repeat: boolean) {
    const now = performance.now()
    if (repeat && key === this.key) {
      this.heard = now; this.lost = LOST_MS
      if (!this.dir) this.hold(dir)
      return
    }
    this.stop()
    if (!this.active) this.at = this.to = this.v.now()
    this.active = true
    this.key = key; this.heard = now; this.lost = FIRST_REPEAT_MS
    this.to = this.within(this.to + dir * STEP_S)
    this.v.aim(this.to)
    this.later(AFTER_TAP_MS)
    this.holding = window.setTimeout(() => this.hold(dir), HOLD_MS)
    this.run()
  }

  release(key: number) {
    if (key !== this.key) return
    this.key = 0
    const held = this.dir !== 0
    this.stop()
    if (held) this.rest()
  }

  /** Goes there at once. */
  now() { this.key = 0; this.stop(); if (this.active) this.go() }
  /** Forgets it. */
  drop() { this.key = 0; this.stop(); clearTimeout(this.commit); cancelAnimationFrame(this.frame); this.frame = 0; if (this.active) { this.active = false; this.v.aim(undefined) } }

  private within(s: number) { return Math.max(0, Math.min((this.v.length() || Infinity) - 2, s)) }
  private stop() { clearTimeout(this.holding); this.dir = 0 }
  private later(ms: number) { clearTimeout(this.commit); this.commit = window.setTimeout(() => this.go(), ms) }
  private go() { clearTimeout(this.commit); this.active = false; this.v.seek(this.to) }
  private hold(dir: number) { clearTimeout(this.holding); clearTimeout(this.commit); this.dir = dir; this.since = performance.now(); this.run() }
  private rest() { this.to = Math.round(this.to); this.v.aim(this.to); this.later(AFTER_HOLD_MS) }
  private run() { if (!this.frame) { this.last = performance.now(); this.frame = requestAnimationFrame(this.step) } }

  private step = (now: number) => {
    const ms = Math.max(0, Math.min(50, now - this.last))
    this.last = now
    if (this.dir) {
      if (performance.now() - this.heard > this.lost) { this.key = 0; this.stop(); this.rest() }
      else {
        const held = Math.max(0, now - this.since) / 1000, most = Math.max(LEAST, Math.min(FASTEST, (this.v.length() || Infinity) / CROSSING_S))
        const speed = Math.min(most, SLOWEST + FASTER * held + FASTER_STILL * held * held)
        this.to = this.within(this.to + this.dir * speed * ms / 1000)
        if (now - this.told > TEXT_MS) { this.told = now; this.v.aim(this.to) }
      }
    }
    this.at += (this.to - this.at) * (1 - Math.exp(-ms / EASE_MS))
    if (!this.dir && Math.abs(this.to - this.at) < (this.v.length() || 1) / 5000) { this.at = this.to; this.frame = 0 } else this.frame = requestAnimationFrame(this.step)
    this.v.draw(this.at)
  }
}
