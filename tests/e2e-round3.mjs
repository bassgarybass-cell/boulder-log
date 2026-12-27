import { execFileSync, spawn } from 'node:child_process'
import path from 'node:path'
import { checkRound3 } from './round3-checks.mjs'
const OUT = path.resolve(process.env.OUT ?? 'out-codex-3')
let server
try {
  const base = process.env.BASE ?? 'http://localhost:4183'
  if (!process.env.BASE) {
    execFileSync('node', ['node_modules/vite/bin/vite.js', 'build', '--config', 'tests/vite.batch.config.ts'], { stdio: 'inherit' })
    server = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--outDir', '.batch-dist', '--port', '4183', '--strictPort'], { stdio: 'inherit' })
    for (let i = 0; i < 100; i++) {
      try { if ((await fetch(base + '/tests/batch.html')).ok) break } catch {}
      if (server.exitCode != null) throw new Error('Batch server did not start')
      await new Promise(r => setTimeout(r, 100))
    }
  }
  execFileSync(process.execPath, ['tests/batch-routes.mjs'], { stdio: 'inherit', env: { ...process.env, BASE: base, OUT, SAM: '1' } })
  const checks = checkRound3(OUT, { frontal: process.env.BOULDER_FRONTAL === '1' })
  console.log(`Round 3: ${checks.length} routes passed pipeline sanity checks.`)
  execFileSync(process.execPath, ['tests/report-images.mjs', OUT], { stdio: 'inherit' })
} finally { server?.kill('SIGTERM') }
