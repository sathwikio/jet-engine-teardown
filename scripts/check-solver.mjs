import {solve} from '../src/potential.ts';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const grid = new Float32Array(Uint8Array.from(readFileSync('public/exhaust.bin')).buffer);
for (const bias of [null,-.4,0,.4]) {
  const start = performance.now();
  const {field,iterations,defect,error} = solve(grid,30,bias);
  let diff = 0, norm = 0;
  for (let i=2;i<grid.length;i+=4) {
    diff += (grid[i]-field[i])**2+(grid[i+1]-field[i+1])**2;
    norm += grid[i]**2+grid[i+1]**2;
  }
  const relative = Math.sqrt(diff/norm);
  console.log({bias,iterations,defect,error,relative,ms:performance.now()-start});
  if (bias===null) assert(relative<.0001);
  else {
    assert(relative>.01);
    assert(Math.abs(field[4*80+2]-30*(1+bias*(1-2*(grid[321]**2-.42**2)/(.94**2-.42**2))))<.5);
  }
}
