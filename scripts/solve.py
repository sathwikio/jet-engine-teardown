"""Offline axisymmetric streamfunction FEM. Run from repository root."""
from pathlib import Path
import json
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve

# Assembled exhaust, engine.ts latheX profiles (x, r in metres)
def solve(n, straight=False, bias=None):
    model = json.loads((Path(__file__).resolve().parents[1]/'src/stations.json').read_text())
    x = np.linspace(model['nozzle'][0][0], model['nozzle'][-1][0], 11*n+1)
    inner = np.interp(x, *np.array(model['plug']).T)
    outer = np.interp(x, *np.array(model['nozzle']).T)
    if straight:
        inner.fill(.42)
        outer.fill(.94)
    r = inner[:,None] + (outer-inner)[:,None]*np.linspace(0,1,24*n+1)
    points = np.stack(np.broadcast_arrays(x[:,None], r), axis=-1).reshape(-1,2)
    ids = np.arange(r.size).reshape(r.shape)
    a,b,c,d = [z.ravel() for z in (ids[:-1,:-1],ids[1:,:-1],ids[1:,1:],ids[:-1,1:])]
    tri = np.stack([[a,b,c],[a,c,d]],axis=-1).transpose(1,2,0).reshape(-1,3)
    p = points[tri]
    e, f = (p[:,1]-p[:,0]), (p[:,2]-p[:,0])
    det = e[:,0]*f[:,1]-e[:,1]*f[:,0]
    assert det.min() > 0
    delta = np.roll(p,-1,axis=1)-np.roll(p,1,axis=1)
    grad = delta[:,:,::-1]*[1,-1]/det[:,None,None]
    radius = p[:,:,1].mean(axis=1)
    local = (grad @ grad.transpose(0,2,1))*(det/(2*radius))[:,None,None]
    i,j = np.broadcast_arrays(tri[:,:,None],tri[:,None,:])
    K = coo_matrix((local.ravel(),(i.ravel(),j.ravel())),shape=(r.size,r.size)).tocsr()
    free = ids[:,1:-1].ravel()
    psi = np.zeros(r.size)
    psi[ids[:,-1]] = 30*(outer[0]**2-inner[0]**2)/2
    if bias is not None:
        free = ids[1:,1:-1].ravel()
        s = (r[0]**2-inner[0]**2)/(outer[0]**2-inner[0]**2)
        psi[ids[0]] = psi.max()*(s+bias*s*(1-s))
    psi[free] = spsolve(K[free][:,free], -(K@psi)[free])
    residual = abs((K@psi)[free]).max()
    # Area-weighted nodal recovery of triangle velocities
    v = np.einsum('ij,ijk->ik',psi[tri],grad)[:,::-1]*[1,-1]/radius[:,None]
    def lump(w):
        return np.bincount(tri.ravel(),np.repeat(det*w,3))
    u,w = [(lump(component)/lump(1)).reshape(r.shape) for component in v.T]
    flux = np.trapezoid(u*r,r,axis=1)
    error = abs(flux/psi.max()-1).max()
    print(r.shape,'residual',residual,'flux error',error,'peak',np.hypot(u,w).max())
    assert residual < 1e-10 and error < .005
    return np.stack(np.broadcast_arrays(x[:,None],r,u,w),axis=-1)

if __name__ == '__main__':
    test = solve(5,True)
    print('straight RMS',np.mean((test[:,:,2:]-[30,0])**2)**.5)
    assert np.mean((test[:,:,2:]-[30,0])**2)**.5 < .1
    coarse, field, fine = [solve(n) for n in (5,10,20)]
    for low,high in [(coarse,field),(field,fine)]:
        err = np.linalg.norm(low[:,:,2:]-high[::2,::2,2:])/np.linalg.norm(high[::2,::2,2:])
        print('relative L2',err)
        assert err < .03
    Path('public').mkdir(exist_ok=True)
    field.astype('<f4').tofile('public/exhaust.bin')
