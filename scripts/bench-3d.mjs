import { chromium } from 'playwright-core';
import { chromePath } from './chrome-path.mjs';
import { testPreview } from './test-preview.mjs';
const label = process.argv[2] || 'local';
if (!/^[a-zA-Z0-9_-]+$/.test(label)) throw Error('Use a simple benchmark name');
const browser=await chromium.launch({executablePath:chromePath,args:['--no-sandbox','--enable-unsafe-swiftshader']});
const {base,close} = await testPreview();
try {
 for(const width of [1440,390]){
 const page=await browser.newPage({viewport:{width,height:width===390?844:900},hasTouch:width===390});
 page.setDefaultTimeout(150000);
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Performance.enable');
 await page.goto(base+'/?still=1',{timeout:150000});
 await page.waitForSelector('#loader.ready',{state:'attached'});
 await page.waitForTimeout(1000);
 await page.screenshot({path:'test-results/'+label+width+'.png'});
 await cdp.send('HeapProfiler.collectGarbage');
 console.log(width,await page.evaluate(()=>{
 const a=window.__app, buffers=new Set();
 a.built.group.traverse(o=>{
 if(o.geometry) for(const b of [...Object.values(o.geometry.attributes),o.geometry.index,o.instanceMatrix]) if(b)buffers.add(b.array.buffer);
 });
 return {...a.info(),bytes:[...buffers].reduce((s,b)=>s+b.byteLength,0),memory:a.renderer.info.memory};
 }), (await cdp.send('Performance.getMetrics')).metrics.filter(m=>['TaskDuration','JSHeapUsedSize'].includes(m.name)));
 await page.close();
 }
} finally {await browser.close();await close()}
