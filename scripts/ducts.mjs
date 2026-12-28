import assert from 'node:assert/strict';
import {solve} from '../src/potential.ts';
import {mesh,core,bypass,area,split} from '../src/annulus.ts';

for(const [index,rows] of [core,bypass].entries()){
  let previous;
  for(const refinement of [1,2,4]){
    const nr=32*refinement+1, grid=mesh(rows,nr,.02/refinement);
    const rate=split(12,10)[index];
    const {field,psi,flux,iterations,error,defect}=solve(grid,rate/area(rows[0]),0,nr,.03);
    assert(Math.abs(2*Math.PI*flux/rate-1)<1e-6);
    let peak=0;
    const samples=[];
    for(let i=0;i<psi.length;i+=nr){
      assert(Math.abs(psi[i])<1e-10 && Math.abs(psi[i+nr-1]-flux)<1e-10);
      for(let k=1;k<8;k++){
        const level=flux*k/8;
        let j=i;
        while(j<i+nr-2 && psi[j+1]<level)j++;
        assert(psi[j]<=level && level<=psi[j+1]);
      }
      for(let j=i;j<i+nr;j++)peak=Math.max(peak,Math.hypot(field[j*4+2],field[j*4+3]));
      if(rows.some(([x])=>Math.abs(x-field[4*i])<1e-6))
        for(let j=i;j<i+nr;j+=refinement)samples.push(field[4*j+2],field[4*j+3]);
    }
    let change;
    if(previous){
      assert.equal(samples.length,previous.length);
      change=Math.sqrt(samples.reduce((a,v,i)=>a+(v-previous[i])**2,0)/samples.reduce((a,v)=>a+v*v,0));
      assert(change<.08);
    }
    previous=samples;
    console.log({index,nr,iterations,error,defect,peak,change});
  }
}

// Check the display shortcut at opposite ends of both sliders.
for(const [i,rows] of [core,bypass].entries()){
  const g=mesh(rows,65,.01);
  const ref=solve(g,split(12,10)[i]/area(rows[0]),0,65,.015);
  for(const [q,b] of [[6,14],[16,6]]){
    const rate=split(q,b)[i];
    const direct=solve(g,rate/area(rows[0]),0,65,.015);
    const factor=rate/(2*Math.PI*ref.flux);
    let norm=0,difference=0;
    for(let k=0;k<direct.field.length;k++)if(k%4>=2){
      norm+=direct.field[k]**2;
      difference+=(ref.field[k]*factor-direct.field[k])**2;
    }
    console.log('Scaled vs direct',i,q,b,Math.sqrt(difference/norm));
    assert(Math.sqrt(difference/norm)<1e-6);
  }
}
