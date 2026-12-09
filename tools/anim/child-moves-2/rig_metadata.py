"""Write the measured travel and the source contact intervals for the exported clips."""
import json
import math
import sys
from pathlib import Path
import numpy as np
import fit_moves as A

from stance import stance_frames

def metadata(archive):
    path=A.HERE.parents[2]/'public/child-moves-2/rig-map.json'
    spec=json.loads(path.read_text()); moves=json.loads((path.parent/'moves.json').read_text())
    data=np.load(archive)
    clips={}
    for c in moves['clips']:
        n=c['id']; F=c['frames']; p=data[n+'_P'];travel=p[-1,A.V.HIP]-p[0,A.V.HIP]
        info=dict(frames=F,fps=30,seconds=(F-1)/30,shot='one-shot',visible_groups=c['groups'],
                  travel_xyz_m=[round(float(v),6) for v in [travel[0],travel[2],-travel[1]]],contact=c['contact'])
        if n=='climb-ladder':
            for k,spans in [('hand',{'L':[(0,4,5),(19,42,7)],'R':[(0,27,6),(38,42,8)]}),
                            ('foot',{'L':[(0,21,2),(41,42,4)],'R':[(0,1,1),(21,42,3)]})]:
                info[k+'_hold_frames']={s:[[math.ceil(a*(F-1)/42),math.floor(b*(F-1)/42),r] for a,b,r in v] for s,v in spans.items()}
        else:
            info['stance_frames']=stance_frames(n,F,A.RUN)
        clips[n]=info
    spec['clips']=clips;path.write_text(json.dumps(spec,indent=2)+'\n')

if __name__=='__main__':metadata(sys.argv[1])
