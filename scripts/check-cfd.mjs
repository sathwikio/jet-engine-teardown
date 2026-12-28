import { testPreview } from './test-preview.mjs';
import { chromium } from 'playwright-core';
import { chromePath } from './chrome-path.mjs';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const browser = await chromium.launch({executablePath: chromePath,
  args: ['--no-sandbox','--enable-unsafe-swiftshader']});
const {base,close} = await testPreview();
try {
  const data = readFileSync('public/exhaust.bin');
  const k = 16*(55*241+120);
  const speed = Math.hypot(data.readFloatLE(k+8),data.readFloatLE(k+12));
  for (const mobile of [false,true]) {
    const page = await browser.newPage({viewport:mobile ? {width:390,height:844}:{width:1440,height:900},hasTouch:mobile});
    page.setDefaultTimeout(90000);
    let loads = 0;
    page.on('request', r => { if(r.url().endsWith('exhaust.bin')) loads++; });
    page.on('pageerror', e => {throw e;});
    await page.goto(base+'/?still=1');
    await page.waitForSelector('#loader.ready',{state:'attached'});
    assert.equal(loads,0);
    const shot = name => page.screenshot({path:'test-results/cfd/'+name+'.jpg',quality:85,timeout:90000});
    if (!mobile) {
      await page.evaluate(() => {
        const app = window.__app;
        const ids = app.selectableIds();
        const meshes = new Set();
        app.built.group.traverse(o => meshes.add(o.userData.partId));
        if (ids.length !== 54 || new Set(ids).size !== 54) throw Error('Unexpected manifest');
        for (const id of ids) {
          app.select(id, false);
          if (!meshes.has(id) || app.info().selected !== id ||
              document.querySelector('#infoName').textContent !== app.componentInfo(id).name)
            throw Error('Selection failed: '+id);
        }
        app.select('fan',false);
        document.querySelector('[data-mode="flow"]').click();
      });
      await page.waitForSelector('#illustration');
      await shot('flow');
    }
    const state = () => page.evaluate(() => {
      const {mode,selected,t} = window.__app.info();
      return [mode,selected,t];
    });
    const before = await state();
    await page.click('#openCFD');
    await page.waitForSelector('#cfd output');
    const read = () => page.textContent('#cfd output');
    assert.ok((await read()).includes('Speed '+speed.toFixed(1)));
    console.log(mobile,await read(), await page.evaluate(() => {
      const select = document.querySelector('#cfd select');
      const start = performance.now();
      for(let i=0;i<6;i++){
        select.selectedIndex = (i+1)%3;
        select.dispatchEvent(new Event('change'));
      }
      return (performance.now()-start)/6;
    }), 'ms per redraw');
    if(mobile) await page.selectOption('#cfd select',{index:2});
    await shot(mobile?'mobile':'desktop');
    const initial = await read();
    if (mobile) await page.tap('#cfd canvas',{position:{x:60,y:120}});
    else await page.press('#cfd canvas','ArrowRight');
    assert.notEqual(initial,await read());
    const offlineProbe = await read();
    await page.selectOption('#inlet','axial');
    const solved = () => page.waitForFunction(() => document.querySelector('#quality').textContent.startsWith('Solved'));
    await solved();
    assert.equal(await read(),offlineProbe);
    console.log(await page.textContent('#quality'));
    await page.selectOption('#inlet','0.4');
    await page.fill('#mean','20');
    await solved();
    console.log(await page.textContent('#quality'),await read());
    assert.equal(await page.inputValue('#mean'),'20');
    assert.notEqual(await read(),offlineProbe);
    await shot(mobile?'live-mobile':'live-desktop');
    await page.selectOption('#inlet','offline');
    await page.keyboard.press('Escape');
    assert.deepEqual(await state(),before);
    await page.click('#openCFD');
    await page.click('#cfd button');
    assert.equal(loads,1);
    await page.close();
  }
} finally { await browser.close(); await close(); }
