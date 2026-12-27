import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'

const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

// transformers.js loads the ONNX runtime wasm from jsDelivr at runtime (cached by our SW),
// so drop the 21MB copy Vite would otherwise emit.
const dropOrtWasm = (): Plugin => ({
  name: 'drop-ort-wasm',
  apply: 'build',
  generateBundle(_o, bundle) {
    for (const k of Object.keys(bundle)) if (k.endsWith('.wasm')) delete bundle[k]
  },
})

export default defineConfig({
  cacheDir: '.cutout-cache/vite',
  plugins: [react(), tailwindcss(), dropOrtWasm()],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@huggingface/transformers'] },
  server: { headers: isolation, host: true },
  preview: { headers: isolation, host: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
})
