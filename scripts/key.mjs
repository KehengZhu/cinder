// Gives Cinder on the TV an API key of yours, to save typing it there: npm run tmdb or npm run opensubtitles [-- --host=lgtv]
// The key is read from ~/.config/cinder/<name>-key. It is never part of a package.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { launch } from './launch.mjs'

const KEYS = { tmdb: { param: 'tmdbKey', shape: /^[0-9a-f]{32}$/i }, opensubtitles: { param: 'subtitleKey', shape: /^[a-z0-9]{32}$/i } }
const args = process.argv.slice(2), name = args[0], host = args.find((a) => a.startsWith('--host='))?.slice(7) ?? 'lgtv', kind = KEYS[name]
if (!kind) { console.error(`Usage: node scripts/key.mjs ${Object.keys(KEYS).join('|')}`); process.exit(1) }
const file = `${homedir()}/.config/cinder/${name}-key`
let key = ''
try { key = readFileSync(file, 'utf8').trim() } catch { /* Reported below. */ }
if (!kind.shape.test(key)) { console.error(`${file} has no API key in it (32 letters and digits).`); process.exit(1) }
launch({ [kind.param]: key }, host)
console.log(`Sent to Cinder on ${host}.`)
