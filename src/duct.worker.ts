import { area, bypass, core, mesh, split } from './annulus';
import { solve } from './potential';

import { recover } from './harmonic';

onmessage = async ({data:{total,ratio}}) => {
  const start = performance.now();
  const rates=split(total,ratio);
  try {
    const nr=65;
    const files=await Promise.all(['core','bypass'].map(async name=>{
      const response=await fetch(new URL('/'+name+'-m1.bin',self.location.origin));
      if(!response.ok) throw Error('Mode unavailable');
      return new Float32Array(await response.arrayBuffer());
    }));
    const fields=[core,bypass].map((rows,i)=>{
      const grid=mesh(rows,nr,.01);
      const {field,psi,flux,error}=solve(grid,rates[i]/area(rows[0]),0,nr,.015);
      return {field,psi,flux,error,nr,mode:recover(field,nr,files[i])};
    });
    postMessage({fields,ms:performance.now()-start},{transfer:fields.flatMap(f=>[f.field.buffer,f.psi.buffer,f.mode.buffer])});
  } catch { postMessage(null); }
};
