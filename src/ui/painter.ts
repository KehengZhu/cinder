// Paints backdrops on a worker thread: fetching, decoding, scaling and shading a full-screen picture
// takes this TV most of a second, which would otherwise freeze the remote.
export const W = 1920, H = 1080
/** The blur has nothing fine in it. */
export const SOFT_W = 1280, SOFT_H = 720
/** Width is that of the picture as it came, or 0 when there was none. */
export interface Painted { sharp: ImageBitmap; soft?: ImageBitmap; width: number }

// Runs in the worker, so it may only use what is inside it. A worker file can't be loaded from
// file://, hence the source goes in through a blob.
function work(W: number, H: number, SOFT_W: number, SOFT_H: number, FIRST_MS: number) {
  const BG = '11,11,13'
  type C = OffscreenCanvasRenderingContext2D
  const jobs = new Map<number, AbortController>()
  // These are used again and again: one that is thrown away keeps its graphics memory for quite a while.
  const make = (w: number, h: number) => { const c = new OffscreenCanvas(w, h); return { c, x: c.getContext('2d', { alpha: false }) as C } }
  const page = make(W, H), haze = make(SOFT_W, SOFT_H), few = make(24, 14)
  const clear = ({ c, x }: typeof page) => { x.imageSmoothingQuality = 'low'; x.fillStyle = `rgb(${BG})`; x.fillRect(0, 0, c.width, c.height) }
  // A few pixels stretched wide make the blur.
  const blur = ({ c, x }: typeof page, im: ImageBitmap) => {
    few.x.drawImage(im, 0, 0, 24, 14)
    x.imageSmoothingQuality = 'high'; x.drawImage(few.c, 1, 1, 22, 12, 0, 0, c.width, c.height)
    x.fillStyle = `rgba(${BG},.7)`; x.fillRect(0, 0, c.width, c.height)
  }
  const wash = (x: C, g: CanvasGradient, stops: number[][]) => { for (const [at, a] of stops) g.addColorStop(at, `rgba(${BG},${a})`); x.fillStyle = g; x.fillRect(0, 0, W, H) }
  self.onmessage = async (e: MessageEvent<{ id: number; src?: string; plain?: boolean; both?: boolean; stop?: boolean; patience?: number }>) => {
    const { id, src, plain, both, stop, patience } = e.data
    if (stop) { jobs.get(id)?.abort(); jobs.delete(id); return }
    const ctl = new AbortController(); jobs.set(id, ctl)
    let im: ImageBitmap | undefined
    // What follows a # is another address of the same picture, for when the first fails or keeps it waiting.
    const places = src ? src.split('#') : []
    for (const [n, place] of places.entries()) {
      const ms = n < places.length - 1 ? FIRST_MS : patience
      try { const r = await fetch(place, { signal: ms ? AbortSignal.any([ctl.signal, AbortSignal.timeout(ms)]) : ctl.signal }); if (r.ok) im = await createImageBitmap(await r.blob()) } catch { /* Plain background. */ }
      if (im || ctl.signal.aborted) break
    }
    if (ctl.signal.aborted) { im?.close(); return }
    jobs.delete(id)
    const { c, x } = page
    let soft: ImageBitmap | undefined
    if (both) { clear(haze); if (im) blur(haze, im); soft = haze.c.transferToImageBitmap() }
    clear(page)
    if (im && plain) blur(page, im)
    else if (im) {
      const k = Math.max(W / im.width, H / im.height), w = im.width * k, h = im.height * k
      x.drawImage(im, (W - w) / 2, (H - h) * 0.3, w, h)
      wash(x, x.createLinearGradient(0, 0, W, 0), [[0, 0.86], [0.32, 0.52], [0.64, 0]])
      wash(x, x.createLinearGradient(0, H, 0, 0), [[0.04, 1], [0.34, 0.72], [0.66, 0]])
      wash(x, x.createLinearGradient(0, 0, 0, H), [[0, 0.55], [0.18, 0]])
    }
    const sharp = c.transferToImageBitmap(), width = im?.width ?? 0
    im?.close()
    ;(self as unknown as Worker).postMessage({ id, sharp, soft, width }, soft ? [sharp, soft] : [sharp])
  }
}

const FIRST_MS = 6000
let worker: Worker | undefined, serial = 0
const waiting = new Map<number, (p: Painted) => void>()

/** Paints src, or only its blur when plain. Both adds the blur as a second picture. Without patience it waits as long as it takes. The returned function drops the job. */
export function paint(src: string | undefined, plain: boolean, both: boolean, done: (p: Painted) => void, patience?: number): () => void {
  if (!worker) {
    worker = new Worker(URL.createObjectURL(new Blob([`(${work.toString()})(${W},${H},${SOFT_W},${SOFT_H},${FIRST_MS})`], { type: 'text/javascript' })))
    worker.onmessage = (e: MessageEvent<Painted & { id: number }>) => {
      const f = waiting.get(e.data.id); waiting.delete(e.data.id)
      if (f) f(e.data); else { e.data.sharp.close(); e.data.soft?.close() }
    }
  }
  const id = ++serial
  waiting.set(id, done)
  worker.postMessage({ id, src, plain, both, patience })
  return () => { if (waiting.delete(id)) worker!.postMessage({ id, stop: true }) }
}
