import { build } from 'esbuild'

await build({
  entryPoints: { index: 'src/index.ts', server: 'src/server.ts' },
  bundle: true, platform: 'node', target: 'node22', format: 'esm', outdir: 'dist',
})
await build({
  entryPoints: ['src/client.tsx'], bundle: true, target: 'es2021',
  platform: 'browser', format: 'iife', outfile: 'dist/client.js',
})
