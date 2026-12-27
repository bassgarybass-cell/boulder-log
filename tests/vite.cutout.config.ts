import { defineConfig, mergeConfig } from 'vite'
import config from '../vite.config.ts'
export default mergeConfig(config,defineConfig({
  build:{outDir:'.cutout-dist',rollupOptions:{input:['index.html','tests/cutout.html','tests/batch.html']}},
}))
