import s from './stations.json' with {type:'json'};
export const profile = (pairs:number[][]) => pairs.map(([x,r]):[number,number]=>[r,x]);
export function stages(key:'ipc'|'hpc'|'lpt') {
  const [start,end,n] = s[key] as [number[],number[],number];
  return Array.from({length:n},(_,i)=>start.map((a,k)=>a+(end[k]-a)*i/(n-1)));
}
export function dimensions([x,rIn,rOut]:number[]) { return {x,rIn,rOut}; }

function interpolate(points:number[][], x:number, column:number) {
  const i = points.findIndex(p=>p[0]>=x-1e-10);
  if (i<0 || x<points[0][0]-1e-10) throw Error('Station outside passage');
  if (!i) return points[0][column];
  const a=points[i-1], b=points[i];
  return a[column]+(b[column]-a[column])*(x-a[0])/(b[0]-a[0]);
}
export const core = [...stages('ipc'),...stages('hpc'),...s.liner,s.hpt,s.ipt,...stages('lpt'),
  ...[2.16,2.28,2.30,2.36,2.38].map(x=>[x,interpolate(s.plug,x,1),interpolate(s.nozzle,x,1)])];
const shell = [...s.forward,...s.aft];
export const bypass = [...new Set([...shell,...s.fairing].map(p=>p[0]))]
  .filter(x=>x>=s.fairing[0][0] && x<=s.fairing.at(-1)![0]).sort((a,b)=>a-b)
  .map(x=>[x,interpolate(s.fairing,x,1),interpolate(shell,x,1)]);
export function area([,a,b]:number[]) {return Math.PI*(b*b-a*a);}
export function split(total:number,ratio:number) {
  const primary=total/(1+ratio);
  return [primary,total-primary];
}
// Preserve each wall breakpoint. Flatten in increasing x, then increasing r.
export function mesh(rows:number[][], nr:number, spacing:number) {
  const xs=[rows[0][0]];
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1][0], dx=rows[i][0]-a;
    const count=Math.ceil(dx/spacing);
    for(let k=1;k<=count;k++) xs.push(a+dx*k/count);
  }
  const grid=new Float32Array(xs.length*nr*4);
  xs.forEach((x,i)=>{
    const a=interpolate(rows,x,1), b=interpolate(rows,x,2);
    if (!(b>a && a>0)) throw Error('Invalid annulus');
    for(let j=0;j<nr;j++){
      const k=4*(i*nr+j);
      grid[k]=x;
      grid[k+1]=a+(b-a)*j/(nr-1);
    }
  });
  return grid;
}
