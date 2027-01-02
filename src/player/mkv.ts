// Reads single subtitles out of a Matroska file while the TV plays it. The index at the end of the file says where
// each one is, so a few kilobytes are asked for at a time and never the film. mkvmerge, which made nearly all of
// the files there are, puts subtitles in the index.

const SEGMENT = 0x18538067, SEEKS = 0x114d9b74, SEEK = 0x4dbb, SEEK_ID = 0x53ab, SEEK_AT = 0x53ac, INFO = 0x1549a966, SCALE = 0x2ad7b1
const TRACKS = 0x1654ae6b, TRACK = 0xae, NUMBER = 0xd7, TYPE = 0x83, CODEC = 0x86, SUBTITLE = 17
const ENCODINGS = 0x6d80, ENCODING = 0x6240, COMPRESSION = 0x5034, METHOD = 0x4254, STRIPPED = 0x4255, ZLIB = 0, STRIPPING = 3
const CUES = 0x1c53bb6b, CUE = 0xbb, TIME = 0xb3, PLACES = 0xb7, PLACE_TRACK = 0xf7, CLUSTER = 0xf1, RELATIVE = 0xf0
const GROUP = 0xa0, BLOCK = 0xa1, STAYS = 0x9b, SIMPLE = 0xa3
/** What is read of a file's start, and for one subtitle. Most are smaller. */
const HEAD = 262_144, BITE = 24_576, MOST_INDEX = 16_000_000, MOST_BLOCK = 2_000_000
/** How long the server may take to answer. Some take ten seconds to say where the file is. */
const PATIENCE_MS = 20_000
/** So many cues are read in one go, so the page can move in between. */
const IN_ONE_GO = 2000

interface Part { id: number; from: number; to: number }
/** A number of variable length. Ids keep the bit that gives their length. */
function vint(b: Uint8Array, p: number, id = false): [value: number, length: number] {
  let n = 1, m = 0x80
  while (n <= 8 && !(b[p] & m)) { n++; m >>= 1 }
  if (n > 8) return [NaN, 1]
  let v = id ? b[p] : b[p] & (m - 1)
  for (let i = 1; i < n; i++) v = v * 256 + b[p + i]
  return [v, n]
}
function part(b: Uint8Array, p: number): Part {
  const [id, a] = vint(b, p, true), [size, d] = vint(b, p + a), from = p + a + d
  return { id, from, to: from + size }
}
function parts(b: Uint8Array, from: number, to: number): Part[] {
  const out: Part[] = []
  for (let p = from; p < to && p < b.length - 1;) { const x = part(b, p); if (!(x.to > p)) break; out.push(x); p = x.to }
  return out
}
const within = (b: Uint8Array, x: Part | undefined) => (x ? parts(b, x.from, x.to) : [])
const one = (l: Part[], id: number) => l.find((x) => x.id === id)
const number = (b: Uint8Array, x?: Part) => { let v = 0; for (let i = x?.from ?? 0; i < (x?.to ?? 0); i++) v = v * 256 + b[i]; return v }

/** One subtitle: when it is due in seconds, and where its block is, counted from the end of its cluster's id. */
export interface Cue { time: number; at: number }
/** Stays is for how many seconds a subtitle is shown, where the file says so. */
export interface SubtitleTrack { codec: string; cues: Cue[]; read(c: Cue): Promise<{ data: Uint8Array; stays?: number }> }

/** The nth subtitle track of this file, or nothing when the file has no index of it. */
export async function subtitleTrack(address: string, nth: number, signal: AbortSignal): Promise<SubtitleTrack | undefined> {
  // A server often sends on to where the file is, which takes it seconds each time. That place is asked directly until it stops answering.
  let place = address
  const get = async (from: number, length: number): Promise<Uint8Array> => {
    for (let again = false; ; again = true) {
      try {
        // Kept out of the browser's cache, which would let only one part of a file through at a time.
        const r = await fetch(place, { cache: 'no-store', headers: { Range: `bytes=${from}-${from + length - 1}` }, signal: AbortSignal.any([signal, AbortSignal.timeout(PATIENCE_MS)]) })
        // The whole file instead of a part of it must not be read.
        if (r.status !== 206) { void r.body?.cancel(); throw new Error(`HTTP ${r.status}`) }
        if (r.redirected) place = r.url
        return new Uint8Array(await r.arrayBuffer())
      } catch (e) { if (again || signal.aborted) throw e; place = address }
    }
  }
  const head = await get(0, HEAD), segment = one(parts(head, 0, head.length), SEGMENT)
  if (!segment) return
  const top = parts(head, segment.from, head.length), list = within(head, one(top, TRACKS)).filter((x) => x.id === TRACK).map((x) => within(head, x)).filter((x) => number(head, one(x, TYPE)) === SUBTITLE)
  const track = list[nth], index = within(head, one(top, SEEKS)).filter((x) => x.id === SEEK).map((x) => within(head, x)).find((x) => number(head, one(x, SEEK_ID)) === CUES)
  if (!track || !index) return
  const wanted = number(head, one(track, NUMBER)), codec = new TextDecoder().decode(head.subarray(one(track, CODEC)?.from, one(track, CODEC)?.to))
  const scale = (number(head, one(within(head, one(top, INFO)), SCALE)) || 1_000_000) / 1e9
  const packed = one(within(head, one(within(head, one(track, ENCODINGS)), ENCODING)), COMPRESSION), how = packed && within(head, packed), method = how && number(head, one(how, METHOD))
  const stripped = how && one(how, STRIPPED), front = stripped ? head.slice(stripped.from, stripped.to) : new Uint8Array()
  if (method !== undefined && method !== ZLIB && method !== STRIPPING) return

  const start = segment.from + number(head, one(index, SEEK_AT)), size = part(await get(start, 16), 0)
  if (size.id !== CUES || size.to > MOST_INDEX) return
  const b = await get(start + size.from, size.to - size.from), cues: Cue[] = []
  let n = 0
  for (let p = 0; p < b.length - 1;) {
    const cue = part(b, p)
    if (!(cue.to > p)) break
    p = cue.to
    if (cue.id === CUE) {
      const l = within(b, cue)
      for (const x of l) if (x.id === PLACES) {
        const w = within(b, x), relative = one(w, RELATIVE)
        if (relative && number(b, one(w, PLACE_TRACK)) === wanted) cues.push({ time: number(b, one(l, TIME)) * scale, at: segment.from + number(b, one(w, CLUSTER)) + 4 + number(b, relative) })
      }
    }
    if (++n % IN_ONE_GO === 0) await new Promise((r) => setTimeout(r))
  }
  if (!cues.length) return

  /** Where the data of the block is. Its place counts from behind the size of the cluster, which is one to eight bytes long. */
  const find = (b: Uint8Array): { from: number; to: number; whole: Part } | undefined => {
    for (let p = 1; p <= 8; p++) {
      if (b[p] !== SIMPLE && b[p] !== GROUP) continue
      const x = part(b, p), block = x.id === GROUP ? part(b, x.from) : x
      if (x.id === GROUP && block.id !== BLOCK || !(block.to <= x.to) || x.to - x.from > MOST_BLOCK) continue
      const [number, length] = vint(b, block.from)
      // Behind the track's number: two bytes of time and one of flags.
      if (number === wanted) return { from: block.from + length + 3, to: block.to, whole: x }
    }
  }
  const unpack = async (x: Uint8Array): Promise<Uint8Array> => {
    if (method === ZLIB) return new Uint8Array(await new Response(new Blob([x as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer())
    if (!front.length) return x
    const whole = new Uint8Array(front.length + x.length)
    whole.set(front); whole.set(x, front.length)
    return whole
  }
  return {
    codec, cues: cues.sort((a, b) => a.time - b.time),
    async read(c) {
      let b = await get(c.at, BITE), x = find(b)
      if (!x) throw new Error('No block')
      if (x.whole.to > b.length) { b = await get(c.at, x.whole.to); x = find(b)! }
      const stays = x.whole.id === GROUP ? one(within(b, x.whole), STAYS) : undefined
      return { data: await unpack(b.subarray(x.from, x.to)), stays: stays && number(b, stays) * scale }
    },
  }
}
