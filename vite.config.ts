import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import solid from 'vite-plugin-solid'

// A packaged webOS app loads from file://, where Chromium refuses module scripts and anything marked
// crossorigin. The bundle is therefore one classic deferred script.
const classicScript = (): Plugin => ({
  name: 'classic-script',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => html.replace(/<script type="module" crossorigin/g, '<script defer').replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"'),
  },
})

// webOS 25 runs Chromium 120.
export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) },
  plugins: [solid(), classicScript()],
  build: { target: 'chrome120', modulePreload: false, assetsInlineLimit: 0, rolldownOptions: { output: { format: 'iife' } } },
})
