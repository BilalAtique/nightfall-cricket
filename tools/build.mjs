import { build } from 'esbuild'
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
const bundle = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  write: false,
  minify: true,
  target: 'chrome95',
  format: 'iife',
  loader: { '.webp': 'dataurl', '.wav': 'dataurl', '.mp3': 'dataurl', '.woff2': 'dataurl' },
  outdir: 'dist',
  legalComments: 'none',
})
const file = (ext) => bundle.outputFiles.find((f) => f.path.endsWith(ext)).text
const licenses = ['three', '@fontsource-variable/inter', '@fontsource/anton']
  .map((dep) => dep + '\n' + read('node_modules/' + dep + '/LICENSE', 'utf8'))
  .join('\n')
mkdirSync('dist', { recursive: true })
const html = read('src/index.html', 'utf8')
  .replace('/*style*/', () => file('.css'))
  .replace('/*game*/', () => file('.js').replaceAll('</script', '<\\/script'))
  .replace('/*licenses*/', () => licenses)
write('dist/index.html', html)
console.log('Standalone build:', (Buffer.byteLength(html) / 1048576).toFixed(2), 'MiB')
