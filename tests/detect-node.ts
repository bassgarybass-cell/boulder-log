// node harness: npx tsx tests/detect-node.ts in.rgba W H fullW out.json
import fs from 'node:fs'
import { detectHolds } from '../src/lib/colorDetect'
const [inp, W, H, fullW, out] = process.argv.slice(2)
const buf = new Uint8ClampedArray(fs.readFileSync(inp))
const r = detectHolds(buf, +W, +H, +fullW)
fs.writeFileSync(out, JSON.stringify({ ms: r.ms, palette: r.palette, blobs: r.blobs.map((b) => ({ ...b, pts: b.pts })) }))
console.log(inp, 'ms', Math.round(r.ms), 'blobs', r.blobs.length, r.palette.map((p) => `${p.name}:${p.count}${p.volumes ? '+' + p.volumes + 'v' : ''}`).join(' '))
