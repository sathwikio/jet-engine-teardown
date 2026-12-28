// Shared browser executable lookup: CHROME_PATH, then common macOS/Linux locations.
import { existsSync } from 'node:fs';

export const chromePath = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
].filter(Boolean).find(p => existsSync(p));
