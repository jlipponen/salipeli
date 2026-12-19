import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

// Each archive contains just index.mjs; Lambda supplies the AWS SDK v3.
await build({
  absWorkingDir: fileURLToPath(new URL('.', import.meta.url)),
  entryPoints: ['src/session.ts', 'src/get-scores.ts', 'src/post-score.ts'],
  outdir: 'dist',
  entryNames: '[name]/index',
  outExtension: { '.js': '.mjs' },
  external: ['@aws-sdk/*'],
  platform: 'node',
  target: 'node22',
  format: 'esm',
  bundle: true,
  minify: true,
  logLevel: 'info'
})
