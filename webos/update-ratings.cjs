// Fetches IMDb's public ratings file (datasets.imdbws.com, for personal use) and writes it as the
// script the app loads: node update-ratings.cjs <output>. It runs on the computer for npm run
// deploy and on the TV once a week (see src/state/ratings.ts), so it keeps to what Node 16 has.
// The old file stays unless the new one is complete.
const fs = require('fs'), https = require('https'), readline = require('readline'), zlib = require('zlib')

const SOURCE = 'https://datasets.imdbws.com/title.ratings.tsv.gz', MIN_VOTES = 50, WELL_KNOWN = 5000, FEWEST_TITLES = 300000
const out = process.argv[2], part = `${out}.part`

const get = () => new Promise((resolve, reject) => {
  const q = https.get(SOURCE, (r) => (r.statusCode === 200 ? resolve(r) : reject(new Error(`HTTP ${r.statusCode}`))))
  q.setTimeout(30000, () => q.destroy(new Error('Timed out')))
  q.on('error', reject)
})

async function main() {
  const r = await get(), text = r.pipe(zlib.createGunzip())
  const broken = new Promise((_, reject) => { r.on('error', reject); r.on('aborted', () => reject(new Error('Connection lost'))); text.on('error', reject) })
  // Each title is one number, id x 1000 + mark, which sorts by id. The mark is rating x 10, and 128 more for a well-known title.
  let rows = new Float64Array(1 << 20), n = 0
  await Promise.race([broken, (async () => {
    for await (const line of readline.createInterface({ input: text, crlfDelay: Infinity })) {
      const [id, rating, votes] = line.split('\t')
      if (!(+votes >= MIN_VOTES)) continue
      if (n === rows.length) { const more = new Float64Array(n * 2); more.set(rows); rows = more }
      rows[n++] = +id.slice(2) * 1000 + Math.round(+rating * 10) + (+votes >= WELL_KNOWN ? 128 : 0)
    }
  })()])
  if (n < FEWEST_TITLES) throw new Error(`Only ${n} titles`)
  rows = rows.subarray(0, n).sort()
  // Ids as steps from the one before (7 bits a byte, low bits first), each followed by the mark.
  const bytes = Buffer.alloc(n * 6)
  let k = 0, last = 0
  for (const row of rows) {
    const id = Math.floor(row / 1000)
    let step = id - last
    last = id
    while (step > 127) { bytes[k++] = (step & 127) | 128; step >>>= 7 }
    bytes[k++] = step; bytes[k++] = row % 1000
  }
  fs.writeFileSync(part, `window.__ratings=[${n},"${bytes.toString('base64', 0, k)}",${Date.now()}]`)
  fs.renameSync(part, out)
  console.log(`IMDb ratings: ${n} titles`)
}

main().then(() => process.exit(0), (e) => { fs.rmSync(part, { force: true }); console.error(`IMDb ratings not updated: ${e.message}`); process.exit(1) })
