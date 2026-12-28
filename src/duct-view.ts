import { split } from './annulus';
import * as THREE from 'three';
import { interpolateTurbo, interpolateRdBu } from 'd3-scale-chromatic';
import { conditions, trace, type Passage } from './trace';

const speed=Array.from({length:257},(_,i)=>new THREE.Color(interpolateTurbo(.09+.84*i/256)));
const signed=Array.from({length:257},(_,i)=>new THREE.Color(interpolateRdBu(1-i/256)));

// D3 supplies byte-precision sRGB. Pack ribbon color at that precision.
function pack(colors:THREE.Color[]){
  return Uint8Array.from(colors.flatMap(color=>
    color.clone().convertLinearToSRGB().toArray().map(v=>Math.round(255*v))));
}
const speedRGB=pack(speed), signedRGB=pack(signed);

// Each ribbon sample has two vertices with exactly the same tint.
// Write both byte triplets without normalizing six channels per input event.
function recolor(out:THREE.TypedArray,velocity:Float32Array,factor:number,component:string,
    paths:boolean,diverging:boolean){
  const rgb=diverging?signedRGB:speedRGB;
  const palette=diverging?signed:speed;
  const offset=component==='radial'?1:component==='swirl'?2:0;
  const magnitude=component==='speed';
  for(let i=0,p=0;i<velocity.length;i+=3){
    let value=velocity[i+offset]*factor;
    if(magnitude){
      const r=velocity[i+1]*factor,w=velocity[i+2]*factor;
      value=Math.sqrt(value*value+r*r+w*w);
    }
    const t=diverging ? .5+value/8 : Math.sqrt(Math.max(0,value)/16);
    const k=Math.max(0,Math.min(256,Math.round(t*256)));
    if(paths){
      out[p]=out[p+3]=rgb[k*3];
      out[p+1]=out[p+4]=rgb[k*3+1];
      out[p+2]=out[p+5]=rgb[k*3+2];
      p+=6;
    }else{
      const c=palette[k];
      out[p++]=c.r; out[p++]=c.g; out[p++]=c.b;
    }
  }
}

// Screen-space ribbons with world-space depth. The tangent is the local
// velocity in Cartesian coordinates, not an arbitrary offset of the path.
function ribbon(){
  return new THREE.ShaderMaterial({
    side:THREE.DoubleSide,vertexColors:true,toneMapped:false,
    uniforms:{viewport:{value:new THREE.Vector2()}},
    vertexShader:`
      #include <colorspace_pars_fragment>
      attribute vec4 direction;
      uniform vec2 viewport;
      varying vec3 tint;
      varying float edge;
      void main(){
        vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
        vec4 d=projectionMatrix*modelViewMatrix*vec4(direction.xyz,0.);
        vec2 tangent=(d.xy*p.w-p.xy*d.w)*viewport;
        vec2 normal=vec2(-tangent.y,tangent.x)/max(length(tangent),1e-7);
        p.xy+=normal*direction.w*clamp(viewport.x/550.,1.35,2.35)*p.w/viewport;
        gl_Position=p;
        edge=direction.w;
        tint=sRGBTransferEOTF(vec4(color,1.)).rgb;
      }`,
    fragmentShader:`
      varying vec3 tint;
      varying float edge;
      void main(){
        gl_FragColor=vec4(tint*(1.-.57*edge*edge),1.);
        #include <colorspace_fragment>
      }`
  });
}

export function attach(scene:THREE.Scene,dirty:()=>void){
  const panel=document.querySelector<HTMLElement>('#duct')!;
  const get=(id:string)=>panel.querySelector<HTMLInputElement>('#'+id)!;
  const total=get('volume'),ratio=get('ratio'),section=get('station'),display=get('sectionType');
  const scalar=get('scalar'),angle=get('angle'),skew=get('skew'),passage=get('passage');
  const coverage=get('coverage');
  const legend=panel.querySelector<HTMLElement>('.bar')!, report=panel.querySelector('output')!;
  const group=new THREE.Group();
  scene.add(group);
  type Layer={object:THREE.Mesh,velocity:Float32Array,id:number,paths:boolean};
  const layers:Layer[]=[];
  let ducts:Passage[]=[], worker:Worker|undefined, duration=0;
  const clear=()=>{
    for(const {object} of layers){
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    }
    layers.length=0;
    group.clear();
    dirty();
  };

  function build(id:number,paths:boolean){
    const d=ducts[id],{field:f,nr,mode}=d;
    const nx=f.length/(4*nr), ring=display.value==='ring', skin=display.value==='skin';
    const {amplitude,circulation}=conditions(d,+angle.value,+skew.value/100);
    const seeds=id?7:5;
    const front=coverage.value==='front';
    const azimuths=front?(id?8:6):12;
    const cols=ring?97:nx, rows=skin?49:nr;
    const count=paths?seeds*azimuths*nx:cols*rows;
    const pos=new Float32Array(3*count*(paths?2:1)), velocity=new Float32Array(3*count);
    const direction=paths?new Int16Array(8*count):null;
    const index=new Uint16Array(6*(paths?seeds*azimuths*(nx-1):(cols-1)*(rows-1)));
    let cursor=0, used=0;
    function quad(a:number,b:number,c:number,e:number){
      index[cursor++]=a; index[cursor++]=b; index[cursor++]=e;
      index[cursor++]=a; index[cursor++]=e; index[cursor++]=c;
    }
    if(paths && direction){
      for(let j=0;j<seeds*azimuths;j++){
        const fraction=(Math.floor(j/azimuths)+1)/(seeds+1);
        const start=2*Math.PI*(j%azimuths+.25)/azimuths;
        let previous=-1;
        trace(d,+angle.value,+skew.value/100,fraction,start,(_k,x,r,t,u,v,w)=>{
          const c=Math.cos(t),s=Math.sin(t);
          // Keep disjoint visible arcs separate across the cut plane.
          if(front && s<0){previous=-1;return;}
          const p=used++;
          const scale=32767/Math.hypot(u,v,w);
          for(let l=0;l<2;l++){
            const b=2*p+l;
            pos[3*b]=x;pos[3*b+1]=r*c;pos[3*b+2]=r*s;
            direction[4*b]=scale*u;direction[4*b+1]=scale*(v*c-w*s);
            direction[4*b+2]=scale*(v*s+w*c);direction[4*b+3]=l?32767:-32767;
          }
          velocity[3*p]=u;velocity[3*p+1]=v;velocity[3*p+2]=w;
          if(previous>=0)quad(previous,previous+1,2*p,2*p+1);
          previous=2*p;
        });
      }
    }else{
      const x=+section.value;
      let left=0;
      while(left+8*nr<f.length && f[left+4*nr]<x)left+=4*nr;
      const mix=ring?(x-f[left])/(f[left+4*nr]-f[left]):0;
      for(let k=0;k<cols;k++)for(let j=0;j<rows;j++){
        const p=k*rows+j;
        const theta=ring?2*Math.PI*k/96:skin?Math.PI*j/48:0;
        const c=Math.cos(theta),s=Math.sin(theta);
        const b=ring?left/4+j:k*nr+(skin?0:j);
        const sample=(a:Float32Array,stride:number,h:number)=>{
          const i=b*stride+h;
          return ring?a[i]*(1-mix)+a[i+stride*nr]*mix:a[i];
        };
        const r=sample(f,4,1);
        pos[3*p]=ring?x:f[b*4];pos[3*p+1]=r*c;pos[3*p+2]=r*s;
        velocity[3*p]=sample(f,4,2)+amplitude*c*sample(mode,3,0);
        velocity[3*p+1]=sample(f,4,3)+amplitude*c*sample(mode,3,1);
        velocity[3*p+2]=circulation/r+amplitude*s*sample(mode,3,2);
        if(k&&j)quad(p-rows-1,p-1,p-rows,p);
      }
    }
    const g=new THREE.BufferGeometry();
    const clipped=paths&&used<count;
    const positions=clipped?pos.slice(0,used*6):pos;
    g.setAttribute('position',new THREE.BufferAttribute(positions,3));
    if(direction)g.setAttribute('direction',new THREE.BufferAttribute(clipped?direction.slice(0,used*8):direction,4,true));
    g.setAttribute('color',new THREE.BufferAttribute(paths?new Uint8Array(positions.length):new Float32Array(positions.length),3,paths));
    g.setIndex(new THREE.BufferAttribute(clipped?index.slice(0,cursor):index,1));
    g.setDrawRange(0,cursor);
    const mat=paths?ribbon():new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false,fog:false});
    const object=new THREE.Mesh(g,mat);
    if(mat instanceof THREE.ShaderMaterial)object.onBeforeRender=(renderer)=>{
      renderer.getSize(mat.uniforms.viewport.value);
    };
    group.add(object);
    layers.push({object,velocity:clipped?velocity.slice(0,3*used):velocity,id,paths});
  }
  let lastScale:boolean|undefined;
  function draw(sliceOnly=false){
    const component=scalar.value,diverging=component==='radial'||component==='swirl';
    if(lastScale!==diverging){
      lastScale=diverging;
      const palette=diverging?signed:speed;
      legend.style.backgroundImage='linear-gradient(90deg,'+palette.filter((_,i)=>i%16===0).map(c=>c.getStyle()).join(',')+')';
      legend.replaceChildren(...(diverging?['≤−4','0','≥4 m/s']:['0','4','≥16 m/s']).map(value=>{
        const el=document.createElement('span');el.textContent=value;return el;
      }));
    }
    section.parentElement!.hidden=display.value!=='ring';
    for(const input of [section,total,ratio,angle,skew]){
      const label=get(input.id+'Value');
      if(label.textContent!==input.value)label.textContent=input.value;
    }
    if(!ducts.length)return;
    const rates=split(+total.value,+ratio.value);
    for(const {object,id,velocity:v,paths} of layers){
      if(sliceOnly&&paths)continue;
      const factor=rates[id]/(2*Math.PI*ducts[id].flux);
      const colors=object.geometry.getAttribute('color');
      recolor(colors.array,v,factor,component,paths,diverging);
      colors.needsUpdate=true;
    }
    const summary=(diverging?'Linear':'√ scale')+' · '+duration+' ms base solve · flux error '+
      (100*Math.max(...ducts.map(d=>d.error))).toFixed(2)+'%';
    if(report.textContent!==summary)report.textContent=summary;
    dirty();
  }
  function rebuild(){
    clear();
    ducts.forEach((_,id)=>{
      if(passage.value==='core'&&id||passage.value==='bypass'&&!id)return;
      if(display.value!=='paths')build(id,false);
      if(coverage.value!=='none')build(id,true);
    });
    draw();
  }
  function refreshMode(){
    if(display.value==='paths' && coverage.value==='none')coverage.value='front';
    coverage.querySelector<HTMLOptionElement>('[value=none]')!.disabled=display.value==='paths';
    rebuild();
  }
  display.onchange=passage.onchange=coverage.onchange=angle.oninput=skew.oninput=refreshMode;
  section.oninput=()=>{
    if(display.value!=='ring')return;
    // Only the annular plane moves. Preserve the trajectory buffers.
    for(const item of [...layers]){
      if(item.paths)continue;
      const {object,id}=item;
      group.remove(object);
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
      layers.splice(layers.indexOf(item),1);
      build(id,false);
    }
    draw(true);
  };
  scalar.onchange=()=>draw();
  function run(){
    draw();
    report.textContent='Solving both passages…';
    const failed=()=>{report.textContent='Solve unavailable · change flow to retry';};
    try{
      const job=new Worker(new URL('./duct.worker.ts',import.meta.url),{type:'module'});
      worker=job;
      job.onmessage=({data})=>{
        job.terminate();
        if(job!==worker)return;
        worker=undefined;
        if(!data)return failed();
        ducts=data.fields;
        duration=Math.round(data.ms);
        refreshMode();
      };
      job.onerror=()=>{job.terminate();if(worker===job){worker=undefined;failed();}};
      job.postMessage({total:12,ratio:10});
    }catch{failed();}
  }
  total.oninput=ratio.oninput=()=>{if(!worker&&!ducts.length)run();else draw();};
  run();
  return ()=>{
    worker?.terminate();
    worker=undefined; ducts=[];
    display.onchange=coverage.onchange=passage.onchange=section.oninput=angle.oninput=skew.oninput=
      scalar.onchange=total.oninput=ratio.oninput=null;
    clear();scene.remove(group);
  };
}
