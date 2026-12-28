import {recover} from '../src/harmonic.ts';
import {core,bypass,mesh} from '../src/annulus.ts';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
for(const [name,rows] of Object.entries({core,bypass})){
 const g=mesh(rows,65,.01), file=new Float32Array(Uint8Array.from(readFileSync('public/'+name+'-m1.bin')).buffer);
 const m=recover(g,65,file);
 let err=0,cancel=0;
 for(let i=0;i<65;i++)err+=(m[3*i]-1)**2;
 for(let i=0;i<m.length;i+=3){
   assert(Number.isFinite(m[i]+m[i+1]+m[i+2]));
   let sum=0;
   for(let j=0;j<16;j++)sum+=m[i]*Math.cos(j*Math.PI/8);
   cancel=Math.max(cancel,Math.abs(sum/16));
 }
 console.log(name,Math.sqrt(err/65),cancel);
 assert(Math.sqrt(err/65)<.08&&cancel<1e-12);
 file[0]=0;
 assert.throws(()=>recover(g,65,file));
}
