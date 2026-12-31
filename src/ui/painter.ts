// Paints backdrops on a worker thread: fetching, decoding, scaling and shading a full-screen picture
// takes this TV most of a second, which would otherwise freeze the remote.
export const W = 1280, H = 720
export interface Painted { sharp: ImageBitmap; soft: ImageBitmap }

// Runs in the worker, so it may only use what is inside it. A worker file can't be loaded from
// file://, hence the source goes in through a blob.
function work(W: number, H: number) {
  const BG = '11,11,13'
  type C = OffscreenCanvasRenderingContext2D
  const jobs = new Map<number, AbortController>()
  const page = () => { const c = new OffscreenCanvas(W, H), x = c.getContext('2d', { alpha: false }) as C; x.fillStyle = `rgb(${BG})`; x.fillRect(0, 0, W, H); return { c, x } }
  const wash = (x: C, g: CanvasGradient, stops: number[][]) => { for (const [at, a] of stops) g.addColorStop(at, `rgba(${BG},${a})`); x.fillStyle = g; x.fillRect(0, 0, W, H) }
  self.onmessage = async (e: MessageEvent<{ id: number; src?: string; plain?: boolean; stop?: boolean }>) => {
    const { id, src, plain, stop } = e.data
    if (stop) { jobs.get(id)?.abort(); jobs.delete(id); return }
    const ctl = new AbortController(); jobs.set(id, ctl)
    let im: ImageBitmap | undefined
    try { if (src) { const r = await fetch(src, { signal: ctl.signal }); if (r.ok) im = await createImageBitmap(await r.blob()) } } catch { /* Plain background. */ }
    if (ctl.signal.aborted) return
    jobs.delete(id)
    const a = page(), b = page()
    if (im) {
      // A few pixels stretched wide make the blur.
      const few = new OffscreenCanvas(24, 14); few.getContext('2d')!.drawImage(im, 0, 0, 24, 14)
      b.x.imageSmoothingQuality = 'high'; b.x.drawImage(few, 1, 1, 22, 12, 0, 0, W, H)
      b.x.fillStyle = `rgba(${BG},.7)`; b.x.fillRect(0, 0, W, H)
      if (plain) a.x.drawImage(b.c, 0, 0)
      else {
        const k = Math.max(W / im.width, H / im.height), w = im.width * k, h = im.height * k
        a.x.drawImage(im, (W - w) / 2, (H - h) * 0.3, w, h)
        wash(a.x, a.x.createLinearGradient(0, 0, W, 0), [[0, 0.86], [0.32, 0.52], [0.64, 0]])
        wash(a.x, a.x.createLinearGradient(0, H, 0, 0), [[0.04, 1], [0.34, 0.72], [0.66, 0]])
        wash(a.x, a.x.createLinearGradient(0, 0, 0, H), [[0, 0.55], [0.18, 0]])
      }
      im.close()
    }
    const sharp = a.c.transferToImageBitmap(), soft = b.c.transferToImageBitmap()
    ;(self as unknown as Worker).postMessage({ id, sharp, soft }, [sharp, soft])
  }
}

let worker: Worker | undefined, serial = 0
const waiting = new Map<number, (p: Painted) => void>()

/** Paints src, or only its blur when plain. The returned function drops the job. */
export function paint(src: string | undefined, plain: boolean, done: (p: Painted) => void): () => void {
  if (!worker) {
    worker = new Worker(URL.createObjectURL(new Blob([`(${work.toString()})(${W},${H})`], { type: 'text/javascript' })))
    worker.onmessage = (e: MessageEvent<Painted & { id: number }>) => {
      const f = waiting.get(e.data.id); waiting.delete(e.data.id)
      if (f) f(e.data); else { e.data.sharp.close(); e.data.soft.close() }
    }
  }
  const id = ++serial
  waiting.set(id, done)
  worker.postMessage({ id, src, plain })
  return () => { if (waiting.delete(id)) worker!.postMessage({ id, stop: true }) }
}
