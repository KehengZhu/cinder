// Shows a subtitle track read straight from a file, see mkv.ts: pictures as discs have them (PGS), which the TV takes and
// says yes to but does not show, and text from another file than the one that plays.
import { subtitleTrack, type Cue, type SubtitleTrack } from './mkv'

const PALETTE = 0x14, OBJECT = 0x15, SCREEN = 0x16, NEW_EPOCH = 0x80, CROPPED = 0x80, FIRST = 0x80
/** Seconds read ahead, subtitles read at the same time, and how many before the first are read for what it builds on. */
const AHEAD = 75, AT_ONCE = 2, TRIES = 3, WAIT_MS = 1500, BACK = 6
/** One picture on screen, in pixels of a 1080p screen. */
interface Picture { canvas: HTMLCanvasElement; x: number; y: number; width: number; height: number }
interface Shown { from: number; to: number; pictures: Picture[]; text: string }
interface Bits { width: number; height: number; data: Uint8Array }

/** Keeps what one subtitle hands on to the next: pictures and colors stay until a new epoch. */
export class Decoder {
  private objects = new Map<number, Bits>()
  private colors = new Map<number, Uint32Array>()
  private open?: { id: number; width: number; height: number; length: number; chunks: Uint8Array[] }

  /** What the screen shows from here on. Nothing is an answer too: it clears the screen. */
  decode(b: Uint8Array): Picture[] {
    const u16 = (p: number) => (b[p] << 8) | b[p + 1]
    let screen = -1
    for (let p = 0; p + 3 <= b.length;) {
      const type = b[p], from = p + 3, to = from + u16(p + 1)
      if (type === SCREEN) { screen = from; if (b[from + 7] & NEW_EPOCH) { this.objects.clear(); this.colors.clear() } }
      else if (type === PALETTE) {
        const c = this.colors.get(b[from])?.slice() ?? new Uint32Array(256)
        for (let i = from + 2; i + 5 <= to; i += 5) c[b[i]] = color(b[i + 1], b[i + 2], b[i + 3], b[i + 4])
        this.colors.set(b[from], c)
      } else if (type === OBJECT) {
        const first = b[from + 3] & FIRST
        if (first) this.open = { id: u16(from), width: u16(from + 7), height: u16(from + 9), length: (b[from + 4] << 16 | u16(from + 5)) - 4, chunks: [] }
        const o = this.open
        if (o) {
          o.chunks.push(b.subarray(from + (first ? 11 : 4), to))
          if (o.chunks.reduce((n, x) => n + x.length, 0) >= o.length) { this.objects.set(o.id, { width: o.width, height: o.height, data: unroll(o.chunks, o.width, o.height) }); this.open = undefined }
        }
      }
      p = to
    }
    if (screen < 0) return []
    const width = u16(screen), height = u16(screen + 2), colors = this.colors.get(b[screen + 9]), out: Picture[] = []
    const scale = Math.min(1920 / width, 1080 / height), left = (1920 - width * scale) / 2, top = (1080 - height * scale) / 2
    for (let i = 0, p = screen + 11; i < b[screen + 10]; i++) {
      const o = this.objects.get(u16(p)), crop = b[p + 3] & CROPPED, x = u16(p + 4), y = u16(p + 6)
      const cut = crop ? { x: u16(p + 8), y: u16(p + 10), width: u16(p + 12), height: u16(p + 14) } : o && { x: 0, y: 0, width: o.width, height: o.height }
      p += crop ? 16 : 8
      if (o && colors && cut?.width && cut.height) out.push({ canvas: paint(o, colors, cut), x: left + x * scale, y: top + y * scale, width: cut.width * scale, height: cut.height * scale })
    }
    return out
  }
}

/** A color as a canvas keeps it, from the one of video. */
function color(y: number, cr: number, cb: number, a: number): number {
  const l = 1.1644 * (y - 16), r = l + 1.7927 * (cr - 128), g = l - 0.2132 * (cb - 128) - 0.5329 * (cr - 128), b = l + 2.1124 * (cb - 128)
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  return ((a << 24) | (byte(b) << 16) | (byte(g) << 8) | byte(r)) >>> 0
}

/** Undoes the run lengths: a color, or 0 and then how many of which. */
function unroll(chunks: Uint8Array[], width: number, height: number): Uint8Array {
  const b = new Uint8Array(chunks.reduce((n, x) => n + x.length, 0)), out = new Uint8Array(width * height)
  let at = 0
  for (const x of chunks) { b.set(x, at); at += x.length }
  for (let p = 0, x = 0, y = 0; p < b.length && y < height;) {
    const c = b[p++]
    if (c) { if (x < width) out[y * width + x] = c; x++; continue }
    const k = b[p++]
    if (!k) { x = 0; y++; continue }
    const run = k & 0x40 ? ((k & 0x3f) << 8) | b[p++] : k & 0x3f, of = k & 0x80 ? b[p++] : 0
    if (of) out.fill(of, y * width + x, y * width + Math.min(width, x + run))
    x += run
  }
  return out
}

function paint(o: Bits, colors: Uint32Array, cut: { x: number; y: number; width: number; height: number }): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = cut.width; canvas.height = cut.height
  const g = canvas.getContext('2d')!, image = g.createImageData(cut.width, cut.height), to = new Uint32Array(image.data.buffer)
  for (let y = 0; y < cut.height; y++) for (let x = 0; x < cut.width; x++) to[y * cut.width + x] = colors[o.data[(y + cut.y) * o.width + x + cut.x]] ?? 0
  g.putImageData(image, 0, 0)
  return canvas
}

/** The words of a line of text. The one of an ASS track has eight fields before them and styles among them. */
function words(b: Uint8Array, codec: string): string {
  const raw = new TextDecoder().decode(b), text = /ASS|SSA/.test(codec) ? raw.split(',').slice(8).join(',').replace(/\{[^}]*\}/g, '').replace(/\\[Nn]/g, '\n').replace(/\\h/g, ' ') : raw.replace(/<[^>]*>/g, '')
  return text.replace(/\r/g, '').trim()
}

/** Shows one track over the film. Pictures are drawn here, text is left for the player to draw. Call at() with the film's time, often. */
export class Pictures {
  private stop = new AbortController()
  private track?: SubtitleTrack
  private ready: Shown[] = []
  private job = 0
  /** Seconds of the film that are ready. */
  private from = Infinity
  private until = -Infinity
  private now = 0
  /** When the first one that is not ready is due. What is due before it may be shown, later ones would be old. */
  private missing = -Infinity
  private wake?: () => void
  /** Some servers allow two connections, and the film has one. */
  private lanes = AT_ONCE
  private showing?: Shown
  text = ''
  constructor(private readonly host: HTMLElement) {}

  /** Whether this track can be shown: false when the file has no index of it, nothing when it could not be read. Takes the server a few seconds. */
  async open(address: string, nth: number): Promise<boolean | undefined> {
    try { this.track = await subtitleTrack(address, nth, this.stop.signal) } catch { return }
    return !!this.track && /PGS|TEXT/.test(this.track.codec)
  }

  close() { this.stop.abort(); this.job++; this.wake?.(); this.host.replaceChildren(); this.ready = [] }

  at(now: number) {
    if (!this.track || this.stop.signal.aborted) return
    this.now = now
    if (now < this.from || now > this.until) void this.fill(now)
    else if (this.until < now + AHEAD) this.wake?.()
    while (this.ready.length > 1 && this.ready[1].from <= now) { this.ready.shift(); this.from = this.ready[0].from }
    const due = this.ready[0]?.from <= now && now < this.missing && now < this.ready[0].to ? this.ready[0] : undefined
    if (due === this.showing) return
    this.showing = due
    this.text = due?.text ?? ''
    this.host.replaceChildren(...(due?.pictures ?? []).map((x) => { Object.assign(x.canvas.style, { left: `${x.x}px`, top: `${x.y}px`, width: `${x.width}px`, height: `${x.height}px` }); return x.canvas }))
  }

  /** One subtitle, again after a while when the server will not give it, and from then on one at a time. */
  private async fetch(c: Cue, read: SubtitleTrack['read'], on: () => boolean) {
    for (let n = 1; on(); n++) {
      try { return await read(c) } catch { this.lanes = 1; if (n === TRIES) return }
      await new Promise((r) => setTimeout(r, WAIT_MS))
    }
  }

  /** Reads from here on, always some time ahead, until the film is moved. */
  private async fill(start: number) {
    const job = ++this.job, { cues, read, codec } = this.track!, drawn = /PGS/.test(codec), decoder = new Decoder(), on = () => job === this.job
    const first = cues.findIndex((c) => c.time > start), begin = Math.max(0, (first < 0 ? cues.length : first) - 1 - BACK)
    this.wake?.()
    this.ready = []; this.from = start; this.until = start + AHEAD; this.missing = -Infinity
    const reading = new Map<number, Promise<{ data: Uint8Array; stays?: number } | undefined>>()
    const load = (c: Cue | undefined, n: number) => { if (c && !reading.has(n)) reading.set(n, this.fetch(c, read, on)) }
    for (let n = begin; n < cues.length && on(); n++) {
      while (on() && cues[n].time > this.now + AHEAD) { this.until = cues[n].time; await new Promise<void>((r) => { this.wake = r }) }
      if (!on()) return
      for (let k = n; k < n + this.lanes; k++) load(cues[k], k)
      const b = await reading.get(n)
      reading.delete(n)
      if (!on()) return
      try { if (b) this.ready.push({ from: cues[n].time, to: drawn || !b.stays ? Infinity : cues[n].time + b.stays, pictures: drawn ? decoder.decode(b.data) : [], text: drawn ? '' : words(b.data, codec) }) } catch { /* One that is broken is left out. */ }
      this.missing = cues[n + 1]?.time ?? Infinity
      this.until = Math.max(this.until, cues[n].time)
    }
    if (on()) this.until = Infinity
  }
}
