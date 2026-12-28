// Offline check against NASA Glenn CDV p89 analytic subsonic Mach data.
// curl -fsSL https://www.grc.nasa.gov/www/wind/valid/cdv/axial.Mex.p89.gen | node scripts/cdv.mjs
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {area} from '../src/annulus.ts';
const pairs=readFileSync(0,'utf8').split('\n').map(line=>line.trim().split(/\s+/).map(Number))
 .filter(a=>a.length===2 && a.every(Number.isFinite));
assert.equal(pairs.length,51);
const rates=pairs.map(([x,M])=>{
  const A=(x<5?1.75:1.25)-(x<5?.75:.25)*Math.cos((.2*x-1)*Math.PI);
  const section=area([x,.5,Math.sqrt(.25+A/Math.PI)]);
  // Isentropic mass flow apart from a constant at gamma=1.4.
  return section*M/(1+.2*M*M)**3;
});
const drift=Math.max(...rates.map(v=>Math.abs(v/rates[0]-1)));
console.log('Relative CDV rate drift',drift);
assert(drift<1e-4);
