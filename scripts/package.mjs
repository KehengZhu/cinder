// Adds the webOS files to dist/ and packs it as out/app.cinder.tv_<version>_all.ipk, next to the
// manifest that the Homebrew Channel reads.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const { version, homepage, repository } = JSON.parse(readFileSync('package.json', 'utf8'))
const source = repository.url.replace(/^git\+|\.git$/g, '')
cpSync('webos', 'dist', { recursive: true })
const info = { ...JSON.parse(readFileSync('webos/appinfo.json', 'utf8')), version }
writeFileSync('dist/appinfo.json', JSON.stringify(info, null, 2))
// Both licenses ask to come along with what is built from them.
const licenses = ['cinder', '@fontsource-variable/inter', 'solid-js'].map((name) => `${name}\n\n${readFileSync(name === 'cinder' ? 'LICENSE' : `node_modules/${name}/LICENSE`, 'utf8').trim()}\n`)
writeFileSync('dist/licenses.txt', licenses.join(`\n${'-'.repeat(80)}\n\n`))
rmSync('out', { recursive: true, force: true })
mkdirSync('out')
execFileSync('node_modules/.bin/ares-package', ['--no-minify', 'dist', '-o', 'out'], { stdio: 'inherit' })

const file = `${info.id}_${version}_all.ipk`, ipk = readFileSync(`out/${file}`)
writeFileSync(`out/${info.id}.manifest.json`, JSON.stringify({
  id: info.id, version, type: info.type, title: info.title, appDescription: info.appDescription,
  iconUri: `${homepage}icon.png`, sourceUrl: source, rootRequired: false,
  ipkUrl: `${source}/releases/download/v${version}/${file}`, ipkHash: { sha256: createHash('sha256').update(ipk).digest('hex') }, ipkSize: ipk.length,
}, null, 2) + '\n')
