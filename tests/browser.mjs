import { existsSync } from 'node:fs'

// Use an explicit override, a system Chrome, or Playwright's installed Chromium.
export const browserOptions = {
  executablePath: process.env.CHROME_PATH || [
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync),
  args: ['--enable-features=SharedArrayBuffer', ...(process.env.SWIFTSHADER === '1'
    ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])],
}
