// Optional warm cache for unreliable networks. These are the actual published
// SlimSAM files, never inference stubs. No model files are committed.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
const files = {
  'config.json': '6339884f168658d3ca6473b486973913fb33e84e625e06ae2dd7b4a808187419',
  'preprocessor_config.json': '225545a743c654e3c495ec6f545a0eaba57c8ba3fbbd8483b3cb1c0fc58db517',
  'vision_encoder_quantized.onnx': 'cce23c7b2e5d4f330932738fb67ba518e04b0d99ccdd1cccd22a7da4e01f2971',
  'prompt_encoder_mask_decoder_quantized.onnx': 'cb90b279f549d2cab7fd6e20c38522438c65d84bdcca3d2a764cff7d857fdce2',
}
export async function primeModelCache(page) {
  const dir = process.env.BOULDER_MODEL_CACHE
  if (!dir) return
  // The installed package ships the same versioned runtime requested from the
  // CDN. Serve those bytes locally during this optional warm-cache test.
  const pkgDir = path.resolve('node_modules/@huggingface/transformers')
  const version = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'))).version
  await page.context().route(`https://cdn.jsdelivr.net/npm/@huggingface/transformers@${version}/dist/ort-wasm-simd-threaded.jsep.*`, async route => {
    const file = new URL(route.request().url()).pathname.split('/').pop()
    await route.fulfill({ path: path.join(pkgDir, 'dist', file),
      contentType: file.endsWith('.wasm') ? 'application/wasm' : 'application/javascript',
      headers: { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' } })
  })
  for (const [file, sha] of Object.entries(files)) {
    const bytes = fs.readFileSync(path.join(dir, file))
    if (createHash('sha256').update(bytes).digest('hex') !== sha) throw new Error(`Wrong SlimSAM cache digest: ${file}`)
    const url = 'https://huggingface.co/Xenova/slimsam-77-uniform/resolve/main/' + (file.endsWith('.onnx') ? 'onnx/' : '') + file
    await page.evaluate(async ({ url, data, json }) => {
      const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0))
      await (await caches.open('transformers-cache')).put(url, new Response(bytes, {
        headers: { 'Content-Type': json ? 'application/json' : 'application/octet-stream', 'Content-Length': String(bytes.length) },
      }))
    }, { url, data: bytes.toString('base64'), json: file.endsWith('.json') })
  }
  console.log('Verified warm SlimSAM cache: revision 5850ab45f587c112167512ffef949107115e26a0')
}
