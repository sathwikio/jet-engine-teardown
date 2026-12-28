import {mesh,core,bypass,split,area} from '../src/annulus.ts';
import {recover} from '../src/harmonic.ts';
import {trace} from '../src/trace.ts';
import {solve} from '../src/potential.ts';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const nr=65;
for(const [name,rows] of Object.entries({core,bypass})){
 const flow=solve(mesh(rows,nr,.01),split(12,10)[Number(name==='bypass')]/area(rows[0]),0,nr,.015);
 const file=new Float32Array(Uint8Array.from(readFileSync('public/'+name+'-m1.bin')).buffer);
 const d={...flow,nr,mode:recover(flow.field,nr,file)};
 let stopped=0, count=0, maxTurn=0;
 for(const angle of [-45,0,32,45])for(const distortion of [0,.25,.4]){
  for(const [spans,angles] of [[7,12],name==='core'?[5,12]:[7,8],...(name==='core'?[[5,6]]:[])])
  for(let j=1;j<=spans;j++)for(let a=0;a<angles;a++){
   const start=2*Math.PI*(a+.25)/angles;
   const points=trace(d,angle,distortion,j/(spans+1),start,(k,x,r,t,u,v,w)=>{
    assert(r>d.field[k*nr*4+1]&&r<d.field[(k+1)*nr*4-3]);
    assert(Number.isFinite(u+v+w+t));
    if(angle===0&&!distortion)assert.equal(t,start);
    maxTurn=Math.max(maxTurn,Math.abs(t-start));
   });
   if(points!==d.psi.length/nr)stopped++;
   count++;
  }
 }
 console.log({name,stopped,count,maxTurn});
 assert.equal(stopped,0);
}
// Closed-form helix in a straight annulus at the area midpoint.
const n=3,field=new Float32Array(4*n*101),psi=new Float64Array(n*101);
for(let i=0;i<101;i++)for(let j=0;j<n;j++){
 const r=Math.sqrt(1+j*1.5);
 field.set([i/100,r,1,0],4*(i*n+j));psi[i*n+j]=j*.75;
}
trace({nr:n,field,psi,flux:1.5,mode:new Float32Array(3*n*101)},45,0,.5,0,
 (k,x,r,t)=>assert(Math.abs(t-x/Math.sqrt(2.5))<1e-6));
