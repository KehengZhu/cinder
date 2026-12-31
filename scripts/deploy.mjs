// Installs the packed IPK on the TV: npm run deploy [-- --launch] [-- --host=lgtv]
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const host = process.argv.find((a) => a.startsWith('--host='))?.slice(7) ?? 'lgtv'
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const { id } = JSON.parse(readFileSync('webos/appinfo.json', 'utf8'))
const ipk = `out/${id}_${version}_all.ipk`, remote = `/tmp/${id}.ipk`
const fail = (m) => { console.error(m); process.exit(1) }
if (!existsSync(ipk)) fail(`${ipk} is missing. Run npm run package first.`)

if (spawnSync('ssh', ['-o', 'ConnectTimeout=8', host, `cat > ${remote}`], { input: readFileSync(ipk), stdio: ['pipe', 'inherit', 'inherit'] }).status) fail(`Could not copy to ${host}`)

// luna-send only prints to a terminal, hence -tt. The service reports progress until a final state.
const luna = (flags, uri, params, done) => new Promise((resolve) => {
  const p = spawn('ssh', ['-tt', '-o', 'ConnectTimeout=8', host, `timeout 60 luna-send ${flags} ${uri} '${JSON.stringify(params)}'`], { stdio: ['ignore', 'pipe', 'inherit'] })
  let text = '', result = null
  p.stdout.on('data', (d) => {
    text += d
    const lines = text.split('\n'); text = lines.pop()
    for (const l of lines) {
      let r; try { r = JSON.parse(l) } catch { continue }
      result ??= done(r)
      if (result) p.kill()
    }
  })
  p.on('close', () => resolve(result ?? { ok: false, why: 'no final answer from the TV' }))
})

const installed = await luna('-i', 'luna://com.webos.appInstallService/dev/install', { id, ipkUrl: remote, subscribe: true }, (r) => {
  const state = r.details?.state ?? ''
  if (r.returnValue === false || /fail|error/i.test(state)) return { ok: false, why: r.details?.reason ?? r.errorText ?? state }
  return state === 'installed' ? { ok: true } : null
})
spawnSync('ssh', [host, `rm -f ${remote}`])
if (!installed.ok) fail(`Install failed: ${installed.why}`)
console.log(`Installed ${id} ${version} on ${host}`)

if (process.argv.includes('--launch')) {
  const r = await luna('-n 1', 'luna://com.webos.applicationManager/launch', { id }, (x) => ({ ok: x.returnValue === true, why: x.errorText }))
  if (!r.ok) fail(`Launch failed: ${r.why}`)
  console.log('Launched')
}
