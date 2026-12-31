// Puts IMDb's ratings into dist/, for your own TV only: IMDb's file may not be passed on, so npm run
// package leaves it out. A copy no older than a day is kept in .cache/ and used again.
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const KEPT = '.cache/ratings.js', DAY = 864e5
mkdirSync('.cache', { recursive: true })
if (!existsSync(KEPT) || Date.now() - statSync(KEPT).mtimeMs > DAY) spawnSync(process.execPath, ['webos/update-ratings.cjs', KEPT], { stdio: 'inherit' })
if (existsSync(KEPT)) copyFileSync(KEPT, 'dist/ratings.js')
