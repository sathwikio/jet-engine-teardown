// Linear triangular FEM on the offline grid. No reference velocities enter the solve.
export function solve(grid: Float32Array, mean: number, bias: number | null, nr = 241, tolerance = .005) {
  const n = grid.length/4;
  const vector = () => new Float64Array(n);
  const x = vector(), r = vector(), psi = vector(), first = bias===null ? 0 : nr;
  const K = new Float64Array(7*n);
  const offsets = [-nr-1,-nr,-1,0,1,nr,nr+1];
  const flux = mean*(grid[4*(nr-1)+1]**2-grid[1]**2)/2;
  for (let i=0;i<n;i++) {
    x[i] = grid[4*i];
    r[i] = grid[4*i+1];
  }
  for (let i=0;i<n;i++) {
    const j = i%nr, base = i-j;
    const s = (r[i]**2-r[base]**2)/(r[base+nr-1]**2-r[base]**2);
    psi[i] = flux*(s+(bias ?? 0)*s*(1-s));

  }
  const u = vector(), v = vector(), weight = vector();
  function triangles(recover: boolean) {
    for (let i=0;i<n-nr;i++) if (i%nr!==nr-1) {
      element(i,i+nr,i+nr+1);
      element(i,i+nr+1,i+1);
    }
    function element(a:number,b:number,c:number) {
      const ids = [a,b,c];
      const dx = [r[b]-r[c],r[c]-r[a],r[a]-r[b]];
      const dr = [x[c]-x[b],x[a]-x[c],x[b]-x[a]];
      const area2 = (x[b]-x[a])*(r[c]-r[a])-(x[c]-x[a])*(r[b]-r[a]);
      const radius = (r[a]+r[b]+r[c])/3;
      if (recover) {
        const dot = (g:number[]) => (psi[a]*g[0]+psi[b]*g[1]+psi[c]*g[2])/radius;
        const axial = dot(dr), radial = -dot(dx);
        for (const i of ids) {
          u[i]+=axial; v[i]+=radial; weight[i]+=area2;
        }
      } else {
        for (let j=0;j<3;j++) for (let k=0;k<3;k++)
          K[7*ids[j]+offsets.indexOf(ids[k]-ids[j])] +=
            (dx[j]*dx[k]+dr[j]*dr[k])/(2*radius*area2);
      }
    }
  }
  triangles(false);
  const residual = vector(), p = vector(), Ap = vector();
  function multiply(q:Float64Array) {
    let dot = 0;
    for(let row=first;row<n;row+=nr) for(let i=row+1;i<row+nr-1;i++) {
      // Free rows exclude both walls. Handle only the two axial boundaries
      // specially, leaving the seven diagonal coefficients in assembly order.
      const j=7*i;
      let sum = row ? K[j]*q[i-nr-1]+K[j+1]*q[i-nr] : 0;
      sum+=K[j+2]*q[i-1];
      sum+=K[j+3]*q[i];
      sum+=K[j+4]*q[i+1];
      if(row+nr<n){
        sum+=K[j+5]*q[i+nr];
        sum+=K[j+6]*q[i+nr+1];
      }
      Ap[i] = sum;
      dot += q[i]*sum;
    }
    return dot;
  }
  // Jacobi-preconditioned conjugate gradients on the free rows.
  multiply(psi);
  let rho = 0;
  for(let row=first;row<n;row+=nr) for(let i=row+1;i<row+nr-1;i++) {
    residual[i] = -Ap[i];
    p[i] = residual[i]/K[7*i+3];
    rho += residual[i]*p[i];
  }
  const initial = rho;
  let iterations = 0;
  while (rho>initial*1e-16 && iterations<2500) {
    const alpha = rho/multiply(p);
    let next = 0;
    for(let row=first;row<n;row+=nr) for(let i=row+1;i<row+nr-1;i++) {
      psi[i] += alpha*p[i];
      residual[i] -= alpha*Ap[i];
      next += residual[i]**2/K[7*i+3];
    }
    for(let row=first;row<n;row+=nr) for(let i=row+1;i<row+nr-1;i++) p[i] = residual[i]/K[7*i+3]+next/rho*p[i];
    rho = next;
    iterations++;
  }
  multiply(psi);
  let defect = 0;
  for(let row=first;row<n;row+=nr) for(let i=row+1;i<row+nr-1;i++) defect = Math.max(defect,Math.abs(Ap[i]));
  if (!(defect<1e-6)) throw Error('Failed convergence check');
  triangles(true);
  const field = grid.slice();
  let error = 0, integral = 0;
  for (let i=0;i<n;i++) {
    field[4*i+2] = u[i]/weight[i];
    field[4*i+3] = v[i]/weight[i];
    if (i%nr===0) integral = 0;
    else integral += (r[i]-r[i-1])*(r[i]*field[4*i+2]+r[i-1]*field[4*i-2])/2;
    if (i%nr===nr-1) error = Math.max(error,Math.abs(integral/flux-1));
  }
  if (!(error<tolerance)) throw Error('Failed flux check');
  return {field,iterations,defect,error,psi,flux};
}
