export type Passage = {
  field:Float32Array,psi:Float64Array,flux:number,error:number,nr:number,mode:Float32Array
};

// All velocities here use the worker's reference flow rate.
export function conditions(d:Passage, angle:number, distortion:number) {
  const a=d.field[1], b=d.field[4*d.nr-3];
  const mean=2*d.flux/(b*b-a*a);
  return {amplitude:mean*distortion, circulation:mean*Math.sqrt(.5*(a*a+b*b))*Math.tan(angle*Math.PI/180)};
}

// Integrate in base streamfunction and azimuth to avoid spurious radial drift.
// Heun predictor/corrector uses the two endpoints of every axial mesh interval.
export function trace(d:Passage, angle:number, distortion:number, fraction:number, azimuth:number,
  visit:(k:number,x:number,r:number,theta:number,u:number,v:number,w:number)=>void){
  const {field:f,mode:m,nr,psi,flux}=d;
  const {amplitude,circulation}=conditions(d,angle,distortion);
  let q=flux*fraction,theta=azimuth;
  let r=0,u=0,v=0,w=0,dq=0,dt=0;
  function sample(i:number,level:number,t:number){
    if(!(level>0 && level<flux))return false;
    let l=i,h=i+nr-1;
    while(h-l>1){
      const j=(l+h)>>1;
      if(psi[j]<level)l=j;else h=j;
    }
    const b=(level-psi[l])/(psi[h]-psi[l]),a=1-b;
    r=f[4*l+1]*a+f[4*h+1]*b;
    const U=f[4*l+2]*a+f[4*h+2]*b,V=f[4*l+3]*a+f[4*h+3]*b;
    const c=amplitude*Math.cos(t);
    u=U+c*(m[3*l]*a+m[3*h]*b);
    v=V+c*(m[3*l+1]*a+m[3*h+1]*b);
    w=circulation/r+amplitude*Math.sin(t)*(m[3*l+2]*a+m[3*h+2]*b);
    if(!(u>1e-7))return false;
    dq=r*(U*v/u-V);
    dt=w/(r*u);
    return true;
  }
  for(let i=0;i<psi.length;i+=nr){
    if(!sample(i,q,theta))return i/nr;
    visit(i/nr,f[4*i],r,theta,u,v,w);
    if(i+nr===psi.length)break;
    const dx=f[4*(i+nr)]-f[4*i],kq=dq,kt=dt;
    if(!sample(i+nr,q+dx*kq,theta+dx*kt))return i/nr+1;
    q+=dx*(kq+dq)/2;
    theta+=dx*(kt+dt)/2;
  }
  return psi.length/nr;
}
