// Unit axial inlet perturbation cos(theta), phi=f(x,r)cos(theta).
// Recover area-weighted gradients on the same triangles as scripts/harmonic.py.
export function recover(field:Float32Array,nr:number,data:Float32Array){
  const n=field.length/4, nx=n/nr;
  if(data.length!==nx*(nr+3)||!data.every(Number.isFinite))throw Error('Invalid mode file');
  const weight=new Float64Array(n),f=new Float64Array(n);
  const u=new Float64Array(n),v=new Float64Array(n);
  for(let i=0;i<nx;i++){
    const k=i*(nr+3),p=i*nr;
    if(field[p*4]!==data[k]||field[p*4+1]!==data[k+1]||field[4*(p+nr-1)+1]!==data[k+2])
      throw Error('Mode geometry mismatch');
    f.set(data.subarray(k+3,k+3+nr),p);
  }
  function triangle(a:number,b:number,c:number){
    const dx=field[4*b]-field[4*a],dy=field[4*b+1]-field[4*a+1];
    const ex=field[4*c]-field[4*a],ey=field[4*c+1]-field[4*a+1];
    const df=f[b]-f[a],ef=f[c]-f[a];
    for(const i of [a,b,c]){
      u[i]+=df*ey-ef*dy;
      v[i]+=dx*ef-ex*df;
      weight[i]+=dx*ey-dy*ex;
    }
  }
  for(let i=0;i<n-nr;i++)if(i%nr!==nr-1){
    triangle(i,i+nr,i+nr+1);
    triangle(i,i+nr+1,i+1);
  }
  const mode=new Float32Array(3*n);
  for(let i=0;i<n;i++){
    mode[3*i]=u[i]/weight[i];
    mode[3*i+1]=v[i]/weight[i];
    mode[3*i+2]=-f[i]/field[4*i+1];
  }
  return mode;
}
