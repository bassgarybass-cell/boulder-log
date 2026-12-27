import { defineConfig, mergeConfig } from 'vite'
import config from '../vite.config.ts'
export default mergeConfig(config, defineConfig({
  build: { outDir: '.batch-dist', rollupOptions: { input: 'tests/batch.html' } },
}))
