#!/usr/bin/env node
// Headless verification: static manifest checks + live browser interaction tests.
// Usage: npm run build && node scripts/verify.mjs
import { chromium } from 'playwright-core';
import { testPreview } from './test-preview.mjs';
import { readFileSync, existsSync } from 'node:fs';

let failures = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); if (!ok) failures++; };

// ---- static checks ----
for (const f of ['README.md', 'ENGINE.md', 'THIRD-PARTY-NOTICES.md', 'docs/CREDITS.md', 'docs/ASSETS.md', 'screenshots/exploded.png', 'index.html', 'src/main.ts', 'src/engine.ts', 'dist/index.html']) {
  check(`file exists: ${f}`, existsSync(f));
}
check('no reference artwork present', ['reference.png','public/reference.png','dist/reference.png'].every(f => !existsSync(f)));
const partsSrc = readFileSync('src/parts-data.ts', 'utf8');
for (const id of ['fan', 'ogv', 'ipc', 'hpc', 'combustor', 'hpt', 'ipt', 'lpt', 'exhaust', 'nacelle', 'shafts', 'accessory', 'stand']) {
  check(`manifest component: ${id}`, partsSrc.includes(`id: '${id}'`));
}
const mainSrc = readFileSync('src/main.ts', 'utf8') + readFileSync('src/engine.ts', 'utf8');
const infoSrc = readFileSync('src/component-info.ts', 'utf8');
const geoSrc = readFileSync('src/geometry.ts', 'utf8');
check('component-info dataset present', existsSync('src/component-info.ts'));
check('cambered airfoil + root fillet in blade loft', geoSrc.includes('camber') && geoSrc.includes('rootW'));
check('fan loft denser/thinner', /thickness: 0\.06, sections: 22/.test(mainSrc));
check('compressor/turbine thickness reduced', !/thickness: o\.turbine \? 0\.17/.test(mainSrc) && /thickness: o\.turbine \? 0\.12 : 0\.08/.test(mainSrc));
check('OGV vanes rebuilt narrow/staggered/cambered (not widened plates)', mainSrc.includes('chordRoot: 0.20, chordTip: 0.145') && mainSrc.includes('twistRoot: 30, twistTip: 18'));
check('OGV struts are airfoil sections (no box slabs)', !/BoxGeometry\(0\.30, 0\.85/.test(mainSrc) && mainSrc.includes("ogvStrut"));
check('hover tooltip + instruction present', readFileSync('index.html', 'utf8').includes('hoverTip') && readFileSync('index.html', 'utf8').includes('Select any engine component to explore its function and technical details'));
check('V3: exhaust struts are airfoil ring (no box slabs)', !/exhaust-struts[\s\S]{0,120}BoxGeometry/.test(mainSrc) && mainSrc.includes('exhStrutGeo'));
check('V3: valid <dl> info details markup', readFileSync('index.html', 'utf8').includes('<dl class="info-details">'));
check('no external reference image used as texture/overlay', !/TextureLoader|reference\.png['"]\)|backgroundImage.*reference/.test(mainSrc));
check('no placeholder cylinder fan', !/fan[\s\S]{0,80}CylinderGeometry/.test(mainSrc));

// ---- browser checks ----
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

let browser;
try {
  browser = await chromium.launch({ executablePath, args: launchArgs });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}/?still=1`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.__app !== undefined, null, { timeout: 30000 });
  await page.waitForTimeout(3000);

  console.log('INFO WebGL renderer', await page.evaluate(() => {
    const gl = window.__app.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  }));
  const info = await page.evaluate(() => window.__app.info());
  check('app boots, default mode explore', info.mode === 'explore' && Math.abs(info.t - 0.75) < 0.01, JSON.stringify(info));
  check('scene has substantial geometry', info.triangles > 500000, `tris=${info.triangles} calls=${info.calls}`);
  check('V3: main geometry/calls optimized', info.triangles < 1500000 && info.calls < 250, `tris=${info.triangles} calls=${info.calls}`);
  check('inset renderer draws', info.inset.tris > 100000, `insetTris=${info.inset.tris}`);
  check('V3: inset LOD optimized', info.inset.tris < 400000, `insetTris=${info.inset.tris}`);
  const loaderReady = await page.evaluate(() => document.getElementById('loader')?.classList.contains('ready') === true);
  check('V3: loading overlay dismissed after first frame', loaderReady);

  // modules present with stable IDs
  const moduleIds = await page.evaluate(() => [...window.__app.built.modules.keys()].sort().join(','));
  check('engine modules registered', moduleIds === 'accessory,combustor,exhaust,fan,hpc,hpt,ipc,ipt,lpt,nacelle,ogv,shafts,stand', moduleIds);

  // mode buttons
  for (const [mode, t] of [['cross-section', 0], ['flow', 0.3], ['info', 0.38], ['explore', 0.75]]) {
    await page.evaluate(m => document.querySelector(`.modes button[data-mode="${m}"]`)?.click(), mode);
    await page.waitForTimeout(600);
    const s = await page.evaluate(() => window.__app.info());
    check(`mode ${mode} sets timeline`, s.mode === mode && Math.abs(s.t - t) < 0.02, `t=${s.t}`);
  }
  await page.evaluate(() => document.querySelector('.modes button[data-mode="info"]')?.click());
  await page.waitForTimeout(400);
  const infoPanelText = await page.textContent('#infoName');
  check('info mode shows engine overview', /Trent 1000/.test(infoPanelText || ''));

  // timeline stops
  await page.evaluate(() => document.querySelector('#timelineStops button[data-stop="0"]')?.click());
  await page.waitForTimeout(500);
  check('timeline stop Assembled', Math.abs((await page.evaluate(() => window.__app.info())).t) < 0.02);
  await page.evaluate(() => document.querySelector('#timelineStops button[data-stop="1"]')?.click());
  await page.waitForTimeout(500);
  check('timeline stop Components', Math.abs((await page.evaluate(() => window.__app.info())).t - 1) < 0.02);

  // programmatic selection updates panel
  await page.evaluate(() => window.__app.select('hpc'));
  await page.waitForTimeout(300);
  check('selection updates panel', /High-pressure compressor/.test(await page.textContent('#infoName') || ''));

  // label click selects
  await page.evaluate(() => window.__app.setTimeline(0.75, true));
  await page.waitForTimeout(400);
  await page.evaluate(() => document.querySelector('.lbl')?.click());
  await page.waitForTimeout(300);
  const sel = await page.evaluate(() => window.__app.info().selected);
  check('label click selects fan', sel === 'fan', `selected=${sel}`);

  // range input keyboard-accessible path: set value + dispatch input
  await page.evaluate(() => {
    const r = document.getElementById('timelineRange');
    r.value = '500'; r.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(300);
  check('range input drives timeline', Math.abs((await page.evaluate(() => window.__app.info())).t - 0.5) < 0.02);

  // view select changes camera target
  const camBefore = await page.evaluate(() => window.__app.camera.position.toArray().map(v => +v.toFixed(2)).join(','));
  await page.selectOption('#viewSelect', 'front');
  await page.waitForTimeout(800);
  const camAfter = await page.evaluate(() => window.__app.camera.position.toArray().map(v => +v.toFixed(2)).join(','));
  check('view select moves camera', camBefore !== camAfter, `${camBefore} -> ${camAfter}`);

  // ---- component coverage: every distinct educational component selectable + info card ----
  const coverage = await page.evaluate(() => {
    const ids = window.__app.selectableIds();
    const present = new Set();
    window.__app.built.group.traverse(o => { if (o.userData.partId) present.add(o.userData.partId); });
    const infos = ids.map(id => window.__app.componentInfo(id));
    return { ids, present: [...present], infos };
  });
  const meshMissing = coverage.ids.filter(id => !coverage.present.includes(id));
  check(`all selectable components have scene meshes (${coverage.ids.length} distinct)`, meshMissing.length === 0, meshMissing.join(','));
  const incomplete = coverage.infos.filter(i => !i || !i.name || !i.func || !i.principle || !i.position || !i.material || !i.spool || !i.specs?.length || !i.confidence || !i.sources?.length);
  check('every component has a complete info card (function/principle/position/spool/material/specs/sources/confidence)', incomplete.length === 0, incomplete.map(i => i?.id).join(','));
  console.log(`INFO distinct components=${coverage.ids.length} (13 modules + ${coverage.ids.length - 13} sub-assemblies), selectable=${coverage.ids.length}, infoCards=${coverage.infos.filter(i => i && i.func).length}, coverage=${Math.round(100 * (coverage.ids.length - incomplete.length) / coverage.ids.length)}%`);

  // programmatic selection of EVERY component updates the info panel correctly
  // (batched in one evaluate: select() renders the panel synchronously)
  const badSel = await page.evaluate((infos) => {
    const out = [];
    for (const info of infos) {
      window.__app.select(info.id, false);
      const nm = document.querySelector('#infoName')?.textContent || '';
      const fn = document.querySelector('#infoFunc')?.textContent || '';
      const pr = document.querySelector('#infoPrinciple')?.textContent || '';
      if (!nm.includes(info.name.split(' (')[0].split(' ')[0]) || !fn || !pr) out.push(`${info.id}: panel="${nm}"`);
      if (window.__app.info().selected !== info.id) out.push(`${info.id}: selected mismatch`);
    }
    return out.join(' | ');
  }, coverage.infos);
  check('selection updates info panel for every component', badSel === '', badSel);

  // mesh-click selection while labels are hidden: reload in Flow+still so the
  // home camera is snapped instantly (camera lerp runs on capped dt and lags
  // badly at SwiftShader frame rates with the denser blade lofts).
  await page.goto(`${BASE}/?still=1&mode=flow`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.__app !== undefined, null, { timeout: 60000 });
  await page.waitForTimeout(4000);
  const lblHidden = await page.evaluate(() => [...document.querySelectorAll('.lbl')].every(e => getComputedStyle(e).display === 'none' || !e.offsetWidth));
  console.log(`INFO labels hidden in Flow=${lblHidden}`);
  let meshClickSel = '';
  for (let attempt = 0; attempt < 3 && meshClickSel !== 'fan-blades'; attempt++) {
    const fp = await page.evaluate(() => window.__app.screenPosOf('fan-blades'));
    if (!fp) break;
    await page.mouse.click(fp.x, fp.y);
    await page.waitForTimeout(600);
    meshClickSel = await page.evaluate(() => window.__app.info().selected);
  }
  check('mesh click selects sub-component with labels hidden (fan-blades)', meshClickSel === 'fan-blades', `selected=${meshClickSel}`);

  // mesh-click a visible sub-part in the exploded view (fuel nozzles on the dome)
  await page.goto(`${BASE}/?still=1`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.__app !== undefined, null, { timeout: 60000 });
  await page.waitForTimeout(4000);
  let nozSel = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    const np = await page.evaluate(() => window.__app.screenPosOf('fuel-nozzles'));
    if (!np) break;
    await page.mouse.click(np.x, np.y);
    await page.waitForTimeout(600);
    nozSel = await page.evaluate(() => window.__app.info().selected);
    if (['fuel-nozzles', 'combustor-liner', 'combustor', 'fuel-feed-ring'].includes(nozSel)) break;
  }
  console.log(`INFO fuel-nozzle mesh-click selected=${nozSel}`);
  check('mesh click selects combustor sub-component', ['fuel-nozzles', 'combustor-liner', 'combustor', 'fuel-feed-ring'].includes(nozSel), `selected=${nozSel}`);

  // ---- hover discoverability: highlight + tooltip + pointer cursor, selection preserved ----
  await page.goto(`${BASE}/?still=1`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.__app !== undefined, null, { timeout: 60000 });
  await page.waitForTimeout(4000);
  await page.evaluate(() => window.__app.select('fan', false));
  const hp = await page.evaluate(() => window.__app.screenPosOf('fan-blades'));
  let hoverOk = false, tipText = '', cursor = '';
  if (hp) {
    for (let attempt = 0; attempt < 4 && !hoverOk; attempt++) {
      await page.mouse.move(hp.x, hp.y);
      await page.waitForTimeout(1200);
      hoverOk = await page.evaluate(() => window.__app.hoverId() === 'fan-blades');
    }
    tipText = await page.evaluate(() => { const t = document.getElementById('hoverTip'); return t && t.style.display !== 'none' ? t.textContent : ''; });
    cursor = await page.evaluate(() => document.getElementById('gl').style.cursor);
  }
  check('hover highlights component + tooltip + pointer cursor', hoverOk && /Fan blades/.test(tipText) && cursor === 'pointer', `hover=${hoverOk} tip="${tipText}" cursor="${cursor}"`);
  const selKept = await page.evaluate(() => window.__app.info().selected);
  check('hover does not disturb selected component', selKept === 'fan', `selected=${selKept}`);
  // click from hover position selects and opens the card
  if (hp) { await page.mouse.click(hp.x, hp.y); await page.waitForTimeout(700); }
  const afterClick = await page.evaluate(() => window.__app.info().selected);
  const cardName = await page.textContent('#infoName');
  check('click after hover selects component and opens its card', afterClick === 'fan-blades' && /Fan blades/.test(cardName || ''), `selected=${afterClick} card="${cardName}"`);
  // moving to empty background clears hover but keeps selection
  await page.mouse.move(720, 120);
  await page.waitForTimeout(1500);
  const hoverAfter = await page.evaluate(() => ({ h: window.__app.hoverId(), s: window.__app.info().selected }));
  check('hover clears over background, selection preserved', hoverAfter.h === null && hoverAfter.s === 'fan-blades', JSON.stringify(hoverAfter));

  check('no console/page errors', errors.length === 0, errors.join(' | ').slice(0, 300));

  // mobile viewport loads and panels collapse policy applies
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(1200);
  const mobile = await page.evaluate(() => ({
    insetVisible: getComputedStyle(document.getElementById('insetPanel')).display !== 'none',
    infoCollapsed: document.getElementById('infoPanel').classList.contains('collapsed'),
  }));
  check('mobile: inset hidden', mobile.insetVisible === false);
  // touch-path selection: tap (pointerdown/up) on a component at mobile size.
  // Reload still=1 at mobile viewport so the home camera is snapped.
  await page.goto(`${BASE}/?still=1`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.__app !== undefined, null, { timeout: 60000 });
  await page.waitForTimeout(4000);
  await page.evaluate(() => window.__app.select('hpc', false));
  const mp = await page.evaluate(() => window.__app.screenPosOf('fan-blades'));
  let mobSel = '';
  if (mp) {
    await page.mouse.click(mp.x, mp.y);
    await page.waitForTimeout(700);
    mobSel = await page.evaluate(() => window.__app.info().selected);
  }
  check('mobile tap selects sub-component (fan-blades)', mobSel === 'fan-blades', `selected=${mobSel} at=${JSON.stringify(mp)}`);
  const mobInset = await page.evaluate(() => window.__app.info().inset);
  check('V3: mobile skips inset WebGL allocation', mobInset.tris === 0 && mobInset.calls === 0, JSON.stringify(mobInset));
  console.log(`INFO mobile panel collapsed at load-state=${mobile.infoCollapsed} (class applied on load if narrow; resized viewport keeps state)`);

  // ---- Idle GPU optimization regression checks (desktop without ?still=1) ----
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => window.__app !== undefined, null, { timeout: 60000 });
  await page.waitForTimeout(800); // settle initial frame
  const idleStart = await page.evaluate(() => ({ m: window.__app.info().frames, i: window.__app.info().inset.frames, spin: window.__app.info().spinEnabled }));
  await page.waitForTimeout(1200);
  const idleEnd = await page.evaluate(() => ({ m: window.__app.info().frames, i: window.__app.info().inset.frames }));
  check('Idle GPU: default stationary Explore submits 0 main & 0 inset frames', idleStart.spin === false && idleEnd.m === idleStart.m && idleEnd.i === idleStart.i, `mainΔ=${idleEnd.m - idleStart.m} insetΔ=${idleEnd.i - idleStart.i}`);

  // A timeout still fails the suite. Recover a stationary page so that orbit
  // and Flow are measured independently even if a rotor action times out.
  try {
    // Rotor animation toggle (#spinBtn) starts and stops continuous rendering
    await page.click('#spinBtn');
    await page.waitForTimeout(150);
    const spinOnStart = await page.evaluate(() => ({ pressed: document.getElementById('spinBtn')?.getAttribute('aria-pressed'), m: window.__app.info().frames, i: window.__app.info().inset.frames }));
    await page.waitForTimeout(600);
    const spinOnEnd = await page.evaluate(() => ({ m: window.__app.info().frames, i: window.__app.info().inset.frames }));
    check('Idle GPU: #spinBtn enables continuous main & inset rotor rendering', spinOnStart.pressed === 'true' && (spinOnEnd.m - spinOnStart.m) >= 10 && (spinOnEnd.i - spinOnStart.i) >= 4, `mainΔ=${spinOnEnd.m - spinOnStart.m} insetΔ=${spinOnEnd.i - spinOnStart.i}`);
    await page.click('#spinBtn');
    await page.waitForTimeout(200);
    const spinOffStart = await page.evaluate(() => ({ pressed: document.getElementById('spinBtn')?.getAttribute('aria-pressed'), m: window.__app.info().frames, i: window.__app.info().inset.frames }));
    await page.waitForTimeout(800);
    const spinOffEnd = await page.evaluate(() => ({ m: window.__app.info().frames, i: window.__app.info().inset.frames }));
    check('Idle GPU: #spinBtn off returns to 0 idle main & inset frames', spinOffStart.pressed === 'false' && spinOffEnd.m === spinOffStart.m && spinOffEnd.i === spinOffStart.i, `mainΔ=${spinOffEnd.m - spinOffStart.m} insetΔ=${spinOffEnd.i - spinOffStart.i}`);
  } catch (error) {
    check('rotor toggle sequence completes', false, String(error).slice(0, 300));
    await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForFunction(() => window.__app !== undefined, null, { timeout: 60000 });
    await page.waitForTimeout(800);
  }

  // Immediate visual response to user interaction (camera orbit drag)
  const beforeInteract = await page.evaluate(() => window.__app.info().frames);
  await page.mouse.move(720, 450);
  await page.mouse.down();
  await page.mouse.move(780, 440, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const afterInteract = await page.evaluate(() => window.__app.info().frames);
  check('Idle GPU: user orbit drag triggers immediate rendering', afterInteract > beforeInteract, `framesΔ=${afterInteract - beforeInteract}`);

  // Flow mode preserves continuous rotor & particle animation with #spinBtn off
  await page.click('.modes button[data-mode="flow"]');
  await page.waitForTimeout(200);
  const flowStart = await page.evaluate(() => window.__app.info().frames);
  await page.waitForTimeout(500);
  const flowEnd = await page.evaluate(() => window.__app.info().frames);
  check('Idle GPU: Flow mode preserves continuous animation', (flowEnd - flowStart) >= 10, `framesΔ=${flowEnd - flowStart}`);
} catch (e) {
  check('browser run completes', false, String(e).slice(0, 300));
} finally {
  if (browser) await browser.close();
  await close();
}
console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
