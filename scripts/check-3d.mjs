import { testPreview } from './test-preview.mjs';
import {chromium} from 'playwright-core';
import {chromePath} from './chrome-path.mjs';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:chromePath,args:['--no-sandbox','--enable-unsafe-swiftshader']});
const {base,close} = await testPreview();
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:width===390?844:900},hasTouch:width===390});
  page.setDefaultTimeout(180000);
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.goto(base+'/?still=1');
  await page.waitForSelector('#loader.ready',{state:'attached'});
  await page.evaluate(()=>document.querySelector('#openCFD').click());
  await page.waitForSelector('#cfd output');
  await page.evaluate(()=>document.querySelector('#enterDuct').click());
  const check=async name=>{
    await page.waitForFunction(()=>document.querySelector('#duct output').textContent.includes('flux error'));
    await page.waitForTimeout(800);
    await page.screenshot({path:'test-results/cfd/'+name+width+'.jpg',quality:90});
    console.log('Duct buffers',await page.evaluate(()=>{
      let bytes=0;
      window.__app.scene.traverse(o=>{
        if(o.geometry?.attributes.direction){
          for(const a of [...Object.values(o.geometry.attributes),o.geometry.index])bytes+=a.array.byteLength;
        }
      });
      return bytes;
    }));
    console.log(width,name,await page.evaluate(()=>[document.querySelector('#duct output').textContent,window.__app.info().triangles,window.__app.info().calls,window.__app.renderer.info.memory]));
  };
  await check('front');
  await page.evaluate(()=>{
    for(const [id,value] of Object.entries({sectionType:'ring',scalar:'radial',station:'1.5',volume:'16',ratio:'6'})){
      const el=document.getElementById(id);el.value=value;
      el.dispatchEvent(new Event(el.type==='range'?'input':'change'));
    }
  });
  await check('slice');
  console.log('Mean field update ms',await page.evaluate(()=>{
    const el=document.querySelector('#volume');
    const start=performance.now();
    for(let i=0;i<10;i++){
      el.value=String(7+i);
      el.dispatchEvent(new Event('input'));
    }
    return (performance.now()-start)/10;
  }));
  if(width===1440){
    await page.evaluate(()=>{
      for(const [id,value] of Object.entries({scalar:'speed',angle:'-30',skew:'40',sectionType:'skin',passage:'bypass'})){
        const el=document.getElementById(id);el.value=value;el.dispatchEvent(new Event(el.type==='range'?'input':'change'));
      }
    });
    await check('surface');
  }
  assert.deepEqual(errors,[]);
  assert(await page.evaluate(()=>{
    document.querySelector('#exitDuct').click();
    const a=window.__app;
    const ids=a.selectableIds();
    return document.querySelector('#duct').hidden && ids.length===54 && ids.every(id=>{
      a.select(id,false);
      return a.info().selected===id&&document.querySelector('#infoName').textContent===a.componentInfo(id).name;
    });
  }));
  await page.close();
 }
}finally{await browser.close(); await close()}
