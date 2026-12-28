#!/usr/bin/env node
// Targeted verification for v3.0.1 idle GPU optimization:
// 60 Hz continuous camera orbit & zoom, damping decay, post-motion 0-frame idle
// settle (main + inset), initial static V3 parity, and mobile #spinBtn ARIA name.
// Usage: npm run build && node scripts/verify-idle.mjs
import { chromium } from 'playwright-core';
import { testPreview } from './test-preview.mjs';
import { existsSync } from 'node:fs';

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

const {base:BASE,close} = await testPreview();
function frameStats(dts) {
  if (!dts.length) return { count: 0 };
  const s = [...dts].sort((a, b) => a - b);
  const avg = s.reduce((a, b) => a + b, 0) / s.length;
  return {
    count: s.length,
    avgMs: +avg.toFixed(2),
    fps: +(1000 / Math.max(avg, 0.01)).toFixed(1),
    p50Ms: +s[Math.floor(s.length * 0.5)].toFixed(2),
    p95Ms: +s[Math.min(s.length - 1, Math.floor(s.length * 0.95))].toFixed(2),
    maxMs: +s[s.length - 1].toFixed(2),
    over20ms: s.filter(x => x > 20).length,
  };
}

let failures = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); if (!ok) failures++; };

let browser;
try {
  browser = await chromium.launch({ executablePath, headless: true, args: launchArgs });

  // ---- Desktop checks ----
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));

  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.__app !== undefined, null, { timeout: 60000 });
  await page.waitForTimeout(500);

  const initialState = await page.evaluate(() => {
    const { state, camera, controls, built, info } = window.__app;
    const allRotorsZero = ['LP', 'IP', 'HP'].every(sp => built.rotors[sp].every(g => g.rotation.x === 0));
    return {
      mode: state.mode, t: state.t, nacelleF: state.nacelleF, explodeF: state.explodeF,
      compF: state.compF, cut: state.cut, flow: state.flow, selected: state.selected,
      spinEnabled: state.spinEnabled, spinAngle: { ...state.spinAngle }, allRotorsZero,
      cameraPos: camera.position.toArray().map(v => +v.toFixed(2)),
      targetPos: controls.target.toArray().map(v => +v.toFixed(2)),
      info: info(),
    };
  });
  check('initial static V3 parity (explore, t=0.75, rotors at 0, home camera)',
    initialState.mode === 'explore' && initialState.t === 0.75 && initialState.allRotorsZero &&
    initialState.spinEnabled === false && initialState.info.triangles === 1262784 && initialState.info.calls === 209,
    JSON.stringify({ cam: initialState.cameraPos, tgt: initialState.targetPos, spinAngle: initialState.spinAngle }));

  // 1a. Continuous 60 Hz camera orbit + damping
  await page.evaluate(() => {
    window.__orbitProbe = { active: true, dts: [], last: performance.now() };
    const p = window.__orbitProbe;
    function loop(now) { if (!p.active) return; p.dts.push(now - p.last); p.last = now; requestAnimationFrame(loop); }
    requestAnimationFrame(loop);
  });
  const orbitBefore = await page.evaluate(() => ({ m: window.__app.info().frames, i: window.__app.info().inset.frames, cam: window.__app.camera.position.toArray() }));
  await page.mouse.move(720, 450);
  await page.mouse.down();
  for (let i = 1; i <= 50; i++) {
    await page.mouse.move(720 + i * 5, 450 - Math.sin(i * 0.1) * 18);
    await new Promise(r => setTimeout(r, 16));
  }
  const atRelease = await page.evaluate(() => ({ m: window.__app.info().frames, cam: window.__app.camera.position.toArray() }));
  await page.mouse.up();
  await page.waitForTimeout(400);
  const afterDamp = await page.evaluate(() => {
    window.__orbitProbe.active = false;
    return { m: window.__app.info().frames, i: window.__app.info().inset.frames, cam: window.__app.camera.position.toArray(), dts: window.__orbitProbe.dts.slice(2) };
  });
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const orbitTiming = frameStats(afterDamp.dts);
  check('60 Hz orbit drag renders smoothly with damping',
    (atRelease.m - orbitBefore.m) >= 30 && (afterDamp.m - atRelease.m) >= 5 && dist(atRelease.cam, afterDamp.cam) > 0.1,
    `dragFrames=${atRelease.m - orbitBefore.m} dampFrames=${afterDamp.m - atRelease.m} fps=${orbitTiming.fps} p95=${orbitTiming.p95Ms}ms`);

  // 2a. Return to 0 idle frames over 2.0 s after orbit damping settles
  await page.waitForTimeout(1800);
  const idleOrbit0 = await page.evaluate(() => ({ m: window.__app.info().frames, i: window.__app.info().inset.frames }));
  await page.waitForTimeout(2000);
  const idleOrbit1 = await page.evaluate(() => ({ m: window.__app.info().frames, i: window.__app.info().inset.frames }));
  check('post-orbit 2.0 s idle submits 0 main & 0 inset frames',
    idleOrbit1.m === idleOrbit0.m && idleOrbit1.i === idleOrbit0.i,
    `mainΔ=${idleOrbit1.m - idleOrbit0.m} insetΔ=${idleOrbit1.i - idleOrbit0.i}`);

  // 1b. Continuous 60 Hz wheel zoom + 2.0 s idle settle
  const zoomBefore = await page.evaluate(() => ({ m: window.__app.info().frames, d: window.__app.camera.position.distanceTo(window.__app.controls.target) }));
  await page.mouse.move(720, 450);
  for (let i = 0; i < 20; i++) { await page.mouse.wheel(0, -40); await new Promise(r => setTimeout(r, 16)); }
  await page.waitForTimeout(250);
  const zoomAfter = await page.evaluate(() => ({ m: window.__app.info().frames, d: window.__app.camera.position.distanceTo(window.__app.controls.target) }));
  check('60 Hz wheel zoom updates camera smoothly', zoomAfter.m > zoomBefore.m && zoomAfter.d < zoomBefore.d - 1,
    `framesΔ=${zoomAfter.m - zoomBefore.m} dist=${zoomBefore.d.toFixed(2)}->${zoomAfter.d.toFixed(2)}`);

  await page.waitForTimeout(1800);
  const idleZoom0 = await page.evaluate(() => ({ m: window.__app.info().frames, i: window.__app.info().inset.frames }));
  await page.waitForTimeout(2000);
  const idleZoom1 = await page.evaluate(() => ({ m: window.__app.info().frames, i: window.__app.info().inset.frames }));
  check('post-zoom 2.0 s idle submits 0 main & 0 inset frames',
    idleZoom1.m === idleZoom0.m && idleZoom1.i === idleZoom0.i,
    `mainΔ=${idleZoom1.m - idleZoom0.m} insetΔ=${idleZoom1.i - idleZoom0.i}`);

  await ctx.close();

  // 4. Mobile #spinBtn accessible name & toggle
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const mpage = await mctx.newPage();
  const mErrors = [];
  mpage.on('console', m => { if (m.type() === 'error') mErrors.push(m.text()); });
  mpage.on('pageerror', e => mErrors.push(String(e)));
  await mpage.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 });
  await mpage.waitForFunction(() => window.__app !== undefined, null, { timeout: 60000 });
  await mpage.waitForTimeout(500);

  const aria = await mpage.locator('#spinBtn').ariaSnapshot();
  await mpage.click('#spinBtn');
  const pressed1 = await mpage.locator('#spinBtn').getAttribute('aria-pressed');
  await mpage.click('#spinBtn');
  const pressed2 = await mpage.locator('#spinBtn').getAttribute('aria-pressed');
  check('mobile #spinBtn has accessible name and toggles aria-pressed',
    aria.includes('Toggle rotor animation') && pressed1 === 'true' && pressed2 === 'false',
    `aria="${aria.trim()}" toggle=${pressed1}->${pressed2}`);
  check('no desktop or mobile console errors', errors.length === 0 && mErrors.length === 0, [...errors, ...mErrors].join(' | '));

  await mctx.close();
} finally {
  if (browser) await browser.close();
  await close();
}
console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL TARGETED IDLE CHECKS PASSED');
process.exit(failures ? 1 : 0);
