import json
import numpy as np

def runs(mask):
    clipped=np.r_[False,mask,False].astype(int)
    return [[int(a),int(b-1)] for a,b in zip(np.where(np.diff(clipped)==1)[0],np.where(np.diff(clipped)==-1)[0])]

def stance_frames(n,F,run):
    if n in ('pickup-ground','put-down'):
        spans={'L':[(0,33),(42,61),(85,111)],'R':[(0,9),(23,93)]}
        t=np.arange(F) if n=='pickup-ground' else np.interp(np.arange(F),[0,24,55,76,107],[111,88,62,43,0])
    else:
        name='stone1' if n in ('pickup-waist','place-exact') else 'walkB' if n=='pull' else 'walk'
        spans=json.loads((run/'carry'/(name+'.json')).read_text())['foot_spans']
        if n=='place-exact': t=np.interp(np.arange(F),[0,18,38,50,64,91],[77,53,39,35,29,0])
        elif n=='pull':t=np.clip(np.linspace(0,72,F),0,72)
        else:t=np.linspace(0,77 if n=='pickup-waist' else 78,F)
        if n=='pull':spans={s:vals+[[a+36,b+36] for a,b in vals] for s,vals in spans.items()}
    return {s:runs(np.any([(t>=a)&(t<=b) for a,b in ww],axis=0)) for s,ww in spans.items()}
