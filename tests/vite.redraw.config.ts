import { defineConfig, mergeConfig } from 'vite'
import config from '../vite.config.ts'
export default mergeConfig(config,defineConfig({
 build:{outDir:'.redraw-dist',rollupOptions:{input:['index.html','tests/redraw.html']}},
}))
