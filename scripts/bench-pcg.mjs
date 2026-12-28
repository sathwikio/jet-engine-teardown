import {mesh,core,bypass,split,area} from '../src/annulus.ts';
import {solve} from '../src/potential.ts';
import {createHash} from 'node:crypto';
const cases=[core,bypass].map((rows,i)=>[mesh(rows,65,.01),split(12,10)[i]/area(rows[0])]);
const runs=[];
for(let k=0;k<6;k++){
 const start=performance.now();
 const fields=cases.map(([grid,mean])=>solve(grid,mean,0,65,.015));
 runs.push(performance.now()-start);
 if(k===0){
   for(const f of fields)console.log(f.iterations,f.error,createHash('sha256').update(new Uint8Array(f.field.buffer)).update(new Uint8Array(f.psi.buffer)).digest('hex'));
 }
}
console.log(runs,'median after warmup',runs.slice(1).sort((a,b)=>a-b)[2]);
