import { makeBladeGeometry } from '../src/geometry.ts';
import assert from 'node:assert/strict';
import s from '../src/stations.json' with {type:'json'};
for(const airfoilN of [15,8]){
  const [,r0,r1]=s.fan;
  const g=makeBladeGeometry({r0,r1,chordRoot:.40,chordTip:.23,twistRoot:47,twistTip:21,
    sweep:-.36,lean:.14,thickness:.06,sections:22,airfoilN,camber:.035});
  const p=g.getAttribute('position');
  let error=0, tip=0;
  for(let i=0;i<p.count-2;i++){
    const r=Math.hypot(p.getY(i),p.getZ(i));
    const target=r0+(r1-r0)*Math.floor(i/(2*airfoilN))/22;
    error=Math.max(error,Math.abs(r-target));
    tip=Math.max(tip,r);
  }
  console.log({airfoilN,error,tip});
  assert(error<1e-6);
}
