"""Generate unit inlet velocity m=1 potential modes on the exact browser grids."""
from pathlib import Path
import subprocess
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve
from scipy.special import jv, yv, jvp, yvp
from scipy.optimize import brentq

ROOT = Path(__file__).resolve().parents[1]


def solve(x, r, inlet):
    # phi = f(x,r) cos(theta). Natural slip, prescribed dphi/dx at
    # inlet and f=0 at outlet. The stiffness includes the angular derivative.
    n = r.size
    ids = np.arange(n).reshape(r.shape)
    a, b, c, d = (v.ravel() for v in (ids[:-1,:-1], ids[1:,:-1],
                                      ids[1:,1:], ids[:-1,1:]))
    t = np.array([[a,b,c],[a,c,d]]).transpose(0,2,1).reshape(-1,3)
    points = np.stack([np.broadcast_to(x[:,None],r.shape),r],axis=-1).reshape(-1,2)[t]
    delta = np.roll(points,-1,1)-np.roll(points,1,1)
    u,v = points[:,1]-points[:,0], points[:,2]-points[:,0]
    det = u[:,0]*v[:,1]-u[:,1]*v[:,0]
    assert det.min()>0
    g = delta[:,:,::-1]*[1,-1]/det[:,None,None]
    rc = points[:,:,1].mean(axis=1)
    local = (g@g.transpose(0,2,1))*(det*rc/2)[:,None,None]
    local += (1+np.eye(3))*(det/(24*rc))[:,None,None]
    i,j = np.broadcast_arrays(t[:,:,None],t[:,None,:])
    K = coo_matrix((local.ravel(),(i.ravel(),j.ravel())),shape=(n,n)).tocsr()
    load = np.zeros(n)
    q = -inlet*r[0]
    for k in (0,1):
        load[ids[0,k:k+len(q)-1]] += np.diff(r[0])*(q[:-1]+q[1:]+q[k:k+len(q)-1])/6
    free = ids[:-1].ravel()
    f = np.zeros(n)
    f[free] = spsolve(K[free][:,free],load[free])
    residual = abs((K@f-load)[free]).max()
    assert residual<1e-10
    return f.reshape(r.shape)


def verify():
    # Separable straight-annulus eigenmode. Neumann at both radial walls.
    a,b,L = .5,1.,1.5
    k = brentq(lambda z:jvp(1,z*a)*yvp(1,z*b)-yvp(1,z*a)*jvp(1,z*b),1,2)
    R = lambda r:jv(1,k*r)*yvp(1,k*a)-yv(1,k*r)*jvp(1,k*a)
    for n in (16,32,64):
        x = np.linspace(0,L,3*n+1)
        r = np.tile(np.linspace(a,b,n+1),(len(x),1))
        f = solve(x,r,R(r[0]))
        exact = R(r)*np.sinh(k*(x[:,None]-L))/(k*np.cosh(k*L))
        err = np.linalg.norm(f-exact)/np.linalg.norm(exact)
        print('analytic potential',n,err)
        assert err < .003
    assert err < .0002


def grid(name, factor):
    js = f"""
    import {{mesh,{name}}} from './src/annulus.ts';
    process.stdout.write(Buffer.from(mesh({name},{64*factor+1},{.01/factor}).buffer));
    """
    data = subprocess.check_output(['node','--input-type=module','-e',js], cwd=ROOT)
    p = np.frombuffer(data,'<f4').reshape(-1,64*factor+1,4).astype(float)
    return p[:,0,0],p[:,:,1]


if __name__ == '__main__':
    verify()
    for name in ('core','bypass'):
        x,r = grid(name,1)
        f = solve(x,r,1.)
        xf,rf = grid(name,2)
        refined = solve(xf,rf,1.)
        sample = np.column_stack([np.interp(x,xf,v) for v in refined[:,::2].T])
        error=np.linalg.norm(f-sample)/np.linalg.norm(sample)
        print(name, f.shape, 'relative change', error)
        assert error<.005
        # Include station and wall radii to reject stale binaries.
        np.column_stack((x,r[:,0],r[:,-1],f)).astype('<f4').tofile(ROOT/f'public/{name}-m1.bin')
