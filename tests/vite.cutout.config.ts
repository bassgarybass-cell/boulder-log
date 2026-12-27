import { defineConfig, mergeConfig } from 'vite'
import config from '../vite.config'
export default mergeConfig(config,defineConfig({
 build:{outDir:'.cutout-dist',rollupOptions:{input:['tests/cutout.html','tests/batch.html']}},
}))
