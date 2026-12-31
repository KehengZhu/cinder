// Builds the project page and the Homebrew Channel repository into _site/, for the newest release:
// node scripts/site.mjs <manifest.json>
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const manifest = JSON.parse(readFileSync(process.argv[2], 'utf8'))
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const { homepage } = JSON.parse(readFileSync('package.json', 'utf8'))
rmSync('_site', { recursive: true, force: true })
mkdirSync('_site')
cpSync('site', '_site', { recursive: true })
cpSync('webos/icon-130.png', '_site/icon.png')
cpSync('docs/images/trending.jpg', '_site/trending.jpg')
writeFileSync('_site/index.html', readFileSync('site/index.html', 'utf8').replaceAll('%VERSION%', manifest.version).replaceAll('%IPK%', manifest.ipkUrl))
writeFileSync('_site/repo.json', JSON.stringify({
  paging: { page: 1, count: 1, maxPage: 1, itemsTotal: 1 },
  packages: [{
    id: manifest.id, title: manifest.title, iconUri: manifest.iconUri, manifestUrl: `${homepage}manifest.json`, manifest,
    category: 'multimedia', pool: 'main', shortDescription: manifest.appDescription, fullDescriptionUrl: `${homepage}description.html`,
  }],
}, null, 2))
writeFileSync('_site/manifest.json', JSON.stringify(manifest, null, 2))
