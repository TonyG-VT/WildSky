"""Keep swing corrections smooth while retaining the captured contact positions."""
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree


def measure_limb(M,C,R,P,limb):
    mesh=M.skin_all(R,P)
    other=C.OTH[limb]
    return 1000*M.depth_into(mesh[C.MINE[limb]],C.MINE[limb],cKDTree(mesh[other]),mesh[other],
                              M.vertex_normals(mesh)[other],other)


def solve(M,C,Rs,Ps,limb):
    # Try the same anatomical correction across the troublesome run. Penalize
    # changes of pole so a near-straight knee cannot flip between two solutions.
    affected=np.array([measure_limb(M,C,R,P,limb)>1.65 for R,P in zip(Rs,Ps)])
    if not affected.any(): return
    from scipy.ndimage import maximum_filter1d
    active=maximum_filter1d(affected,size=11)
    step=6
    angles=np.arange(-72,73,step)
    zero=len(angles)//2
    energy=np.full((len(Rs),len(angles)),1e6)
    energy[:,zero]=0
    compressed=M.SWING[limb]
    for f in np.flatnonzero(active):
        R,P=Rs[f],Ps[f]
        base=M.skin_all(R,P)
        other=C.OTH[limb]; tree=cKDTree(base[other]); normal=M.vertex_normals(base)[other]
        for j,angle in enumerate(angles):
            if angle:
                rr,pp=R.copy(),P.copy()
                M.apply_swing(rr,pp,limb,angle)
                M.retwist(rr,pp,limb)
                C.finish(rr,pp)
                points=M.skin_all(rr,pp,compressed)
            else:
                points=base[compressed]
            depth=1000*M.depth_into(points,compressed,tree,base[other],normal,other)
            energy[f,j]=max(0,depth-1.25)**2+.00004*angle**2
    cost=energy[0].copy(); track=np.zeros_like(energy,dtype=int)
    transition=.004*(angles[:,None]-angles[None,:])**2
    for f in range(1,len(Rs)):
        choices=cost[:,None]+transition
        track[f]=np.argmin(choices,axis=0);cost=energy[f]+choices.min(axis=0)
    path=[int(np.argmin(cost))]
    for f in range(len(Rs)-1,0,-1):path.append(track[f,path[-1]])
    turns=gaussian_filter1d(angles[path[::-1]].astype(float),.9)
    for f,angle in enumerate(turns):
        if abs(angle)>.01:
            M.apply_swing(Rs[f],Ps[f],limb,angle)
            M.retwist(Rs[f],Ps[f],limb)
            C.finish(Rs[f],Ps[f])


def residual(M,C,Rs,Ps,limb):
    """Choose a local correction on actual skinned geometry and spread it over adjacent frames."""
    for _ in range(3):
        values=np.array([measure_limb(M,C,R,P,limb) for R,P in zip(Rs,Ps)])
        bad=np.where(values>1.55)[0]
        if not len(bad): return
        correction=np.zeros(len(Rs))
        for f in bad:
            best=(max(0,values[f]-1.2),0)
            for deg in [d for amp in range(3,46,3) for d in (amp,-amp)]:
                r,p=Rs[f].copy(),Ps[f].copy()
                M.apply_swing(r,p,limb,deg); M.retwist(r,p,limb); C.finish(r,p)
                cost=max(0,measure_limb(M,C,r,p,limb)-1.20)+.002*abs(deg)
                if cost<best[0]:best=(cost,deg)
                if cost<.12:break
            correction[f]=best[1]
        # An ease over neighboring samples keeps the corrected elbow continuous.
        sharp=correction.copy()
        for f in np.flatnonzero(sharp):
            for delta,weight in [(-2,.22),(-1,.58),(1,.58),(2,.22)]:
                j=f+delta
                if 0<=j<len(sharp) and abs(correction[j])<abs(sharp[f]*weight):
                    correction[j]=sharp[f]*weight
        for f,angle in enumerate(correction):
            if angle:
                M.apply_swing(Rs[f],Ps[f],limb,angle); M.retwist(Rs[f],Ps[f],limb); C.finish(Rs[f],Ps[f])
