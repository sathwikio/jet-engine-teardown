import assert from 'node:assert/strict';
import {area,bypass,core,mesh,split,stages} from '../src/annulus.ts';
assert.deepEqual(['ipc','hpc','lpt'].map(k=>stages(k).length),[8,6,6]);
for(const rows of [core,bypass]){
 const grid=mesh(rows,33,.02);
 for(let i=0;i<grid.length;i+=4){
  if(i%132) assert(grid[i+1]>grid[i-3]);
  else if(i) assert(grid[i]>grid[i-132]);
 }
 for(const [x,a,b] of rows){
  const i=grid.findIndex((v,k)=>k%132===0&&Math.abs(v-x)<1e-6);
  assert(i>=0 && Math.abs(grid[i+1]-a)<1e-6 && Math.abs(grid[i+129]-b)<1e-6);
 }
}
for(const [x,,r] of core){
 if(x>bypass.at(-1)[0]) continue;
 const i=bypass.findIndex(p=>p[0]>=x);
 const [X,R]=bypass[i], [a,b]=bypass[Math.max(i-1,0)];
 assert(r<(i?b+(R-b)*(x-a)/(X-a):R));
}
for(const ratio of [6,10,14]){
 const [c,b]=split(12,ratio);
 assert(Math.abs(c+b-12)<1e-10 && Math.abs(b/c-ratio)<1e-10);
}
// NASA Glenn CDV cosine-area landmarks (in²), translated to annuli.
for(const [x,A] of [[0,2.5],[5,1],[10,1.5]]){
 const target=(x<5?1.75:1.25)-(x<5?.75:.25)*Math.cos((.2*x-1)*Math.PI);
 assert(Math.abs(area([x,.5,Math.sqrt(.25+target/Math.PI)])-A)<1e-12);
}
console.log('Station, mesh, split and area checks passed');
