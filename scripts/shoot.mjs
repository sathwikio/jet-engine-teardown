#!/usr/bin/env node
// Browser-automation screenshots (system Chromium via playwright-core).
// Usage: node scripts/shoot.mjs [shotName ...]   (default: all final shots)
import { chromium } from 'playwright-core';
import { testPreview } from './test-preview.mjs';
import { mkdirSync, existsSync } from 'node:fs';

mkdirSync('test-results/screenshots', { recursive: true });

const SHOTS = {
  'gate2-geometry': { url: '/?still=1&t=0.15&select=fan', viewport: { width: 1440, height: 900 } },
  'gate3-materials': { url: '/?still=1&t=0&select=fan', viewport: { width: 1440, height: 900 } },
  'exploded': { url: '/?still=1', viewport: { width: 1440, height: 900 } },
  'assembled': { url: '/?still=1&t=0', viewport: { width: 1440, height: 900 } },
  'cutaway': { url: '/?still=1&mode=cross-section', viewport: { width: 1440, height: 900 } },
  'flow': { url: '/?still=1&mode=flow', viewport: { width: 1440, height: 900 } },
  'info': { url: '/?still=1&mode=info', viewport: { width: 1440, height: 900 } },
  'components': { url: '/?still=1&t=1&select=shafts', viewport: { width: 1440, height: 900 } },
  'selected-hpc': { url: '/?still=1&select=hpc', viewport: { width: 1440, height: 900 } },
  'mobile': { url: '/?still=1', viewport: { width: 390, height: 844 } },
  'fan-detail': { url: '/?still=1&view=front&select=fan-blades', viewport: { width: 1440, height: 900 } },
  'combustor-info': { url: '/?still=1&select=fuel-nozzles', viewport: { width: 1440, height: 900 } },
  'ogv-detail': { url: '/?still=1&select=ogv-vanes', viewport: { width: 1440, height: 900 } },
};

const names = process.argv.slice(2).length ? process.argv.slice(2) : ['exploded', 'assembled', 'cutaway', 'flow', 'mobile'];

const {base:BASE,close} = await testPreview();
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
].filter(Boolean);
const executablePath = CHROME_CANDIDATES.find(p => existsSync(p));
const isMac = process.platform === 'darwin';
const launchArgs = isMac && !process.env.USE_SWIFTSHADER
  ? ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist']
  : ['--no-sandbox', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'];
const settleMs = isMac && !process.env.USE_SWIFTSHADER ? 1200 : 10000;

let browser;
try {
  browser = await chromium.launch({ executablePath, args: launchArgs });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  // Warmup load: first-page shader/env compile under SwiftShader makes the first
  // capture dark; discard it so every saved shot is env-ready. (V2 Cycle 3)
  await page.goto(BASE + '/?still=1', { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.__app !== undefined, null, { timeout: 90000 });
  await page.waitForTimeout(settleMs);
  for (const name of names) {
    const shot = SHOTS[name];
    if (!shot) { console.error(`unknown shot ${name}`); continue; }
    await page.setViewportSize(shot.viewport);
    const errors = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(BASE + shot.url, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForFunction(() => window.__app !== undefined, null, { timeout: 90000 });
    await page.waitForTimeout(settleMs);
    const info = await page.evaluate(() => window.__app.info());
    await page.screenshot({ path: `test-results/screenshots/${name}.png`, timeout: 120000 });
    console.log(`${name}.png mode=${info.mode} t=${info.t.toFixed(2)} selected=${info.selected} tris=${info.triangles} calls=${info.calls} insetTris=${info.inset.tris} inset=${info.inset.w}x${info.inset.h} client=${info.inset.cw}x${info.inset.ch}${errors.length ? ' CONSOLE-ERRORS: ' + errors.join(' | ') : ''}`);
  }
} finally {
  if (browser) await browser.close();
  await close();
}
