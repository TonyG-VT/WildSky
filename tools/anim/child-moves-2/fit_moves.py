"""Fit studio-prepared Skywright capture to the ten review fixtures, in Z-up metres."""
import json
import math
import pickle
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter1d

import moves as V

C, M, K = V.C, V.M, V.K
RUN = Path(V.RUN)
FIRST = RUN.parent / "child-moves"
HERE = Path(__file__).resolve().parent
I = V.IDX
SG = C.SG
EYE = np.eye(3)
X, Y, Z = C.X, C.Y, C.Z
GRIP = {s: dict(M.HF['hand_grip'][s]) for s in 'LR'}
GRIP['L']['centre'] = np.array(GRIP['L']['centre']) + .0006*M.HANDS['L'].DOR
WRAP = {}
for side, angles in json.loads((HERE/'handle-fit.json').read_text()).items():
    h = M.HANDS[side]
    basis = h.base_from_world({**C.FP['hand_grip'][side], h.hand: EYE})
    WRAP[side] = h.pose(angles, basis)[0]
with (FIRST/'work/moves/fit_ball_R_40.pkl').open('rb') as stream:
    R_BEAD = pickle.load(stream)
L_BEAD, L_TURN = V.bead_grip()
NAMES = {'pickup-ground':'Pick up from the ground', 'pickup-waist':'Lift from the bench',
         'carry-small':'Carry a wind bead', 'carry-large':'Carry a two-handed crate',
         'carry-long':'Carry a survey staff', 'put-down':'Lower to the ground',
         'place-exact':'Seat the bead in the cup', 'push':'Push the workshop cart',
         'pull':'Pull the workshop cart', 'climb-ladder':'Climb the trellis'}


def ease(f, a, b):
    x = np.clip((f-a)/(b-a), 0, 1)
    return x*x*(3-2*x)


def mix(a,b,w):
    return (1-w)*a + w*b


def grasp_turn(side, tau=36, yaw=0):
    t = math.radians(tau)
    return C.ax(Z,yaw) @ C.hand_R(side,[0,-math.cos(t),-math.sin(t)], [0,-math.sin(t),math.cos(t)])


def bar_turn(s, along, back):
    axis = np.array(GRIP[s]['axis'])
    approximate = C.hand_R(s,[0,-.82,-.56],back)
    sign = 1 if (approximate @ axis) @ along > 0 else -1
    return C.map_R(axis,M.HANDS[s].DOR,along*sign,back)


def reach(R,P,s,target,turn,fit,weight,close,pole):
    h=C.HD[s]
    if weight<=1e-6:
        return P[h],R[h]
    if weight<1:
        original,_=M.pole_for(R,P,s+'_arm')
        pole=mix(original/np.linalg.norm(original),np.asarray(pole)/np.linalg.norm(pole),weight)
    pos=mix(P[h],target,weight)
    rot=V.slerp_R(R[h],turn,weight)
    C.arm(R,P,s,pos,Rh=rot,pole=pole)
    C.fingers(R,P,s,[(C.FP['hand_open'][s], weight*(1-close)),(fit,close)])
    return P[h],R[h]


def sample_bases(kind):
    if kind in ('pickup-ground','put-down'):
        d=np.load(RUN/'moves/pickup-ground.npz')
        mo=V.Mo.from_world(d['R'].astype(float),d['P'].astype(float))
        # Retain the previous lane's entire approach, change of support and rise.
        t=np.arange(mo.F,dtype=float)
        if kind=='put-down':
            t=np.interp(np.arange(108),[0,24,55,76,107],[111,88,62,43,0])
        # A change of plant anchors in the inherited kneel jumped one toe 14 cm
        # from one frame to the next. Join the two contacts with one lifted step.
        rr,pp=mo.world()
        for side,start,end in [('L',33,42),('R',9,23),('R',94,105)]:
            toe=C.TOE[side]
            a,b=pp[start,toe].copy(),pp[end,toe].copy()
            for frame in range(start+1,end):
                u=(frame-start)/(end-start)
                blend=ease(u,0,1); arc=math.sin(math.pi*u)**2
                target=mix(a,b,blend)+[0,0,.028*arc]
                ankle=pp[frame,C.FOOT[side]]+target-pp[frame,toe]
                K.ik2(rr[frame],pp[frame],side+'_leg',ankle,1)
                M.retwist(rr[frame],pp[frame],side+'_leg'); C.finish(rr[frame],pp[frame])
        Rs,Ps=V.Mo.from_world(rr,pp).at(t).world()
        support=ease(t,32,48)*(1-ease(t,78,96))
        for f,(R,P) in enumerate(zip(Rs,Ps)):
            anchors={s:P[C.FOOT[s]].copy() for s in 'LR'}
            P[M.SUB[V.HIP]]+=[0,0,.028*support[f]]
            for side in 'LR':
                K.ik2(R,P,side+'_leg',anchors[side],1)
            M.apply_swing(R,P,'R_leg',38*support[f])
            M.retwist(R,P,'R_leg')
            C.finish(R,P)
        return (Rs,Ps),t
    if kind in ('pickup-waist','place-exact'):
        mo=V.load('stone1')
        # Keep the child's shift, stagger, torso turn and reach, reducing the depth
        # of the bend for the higher target. Leave the captured footwork in place.
        ref=mo.cut(0,1)
        # The original stone pickup goes to the ground. The bench preserves its
        # stagger and approach, with only a shallow change of knee and trunk angle.
        _,original=mo.world()
        mo.Q=V.qslerp(ref.Q,mo.Q,.31)
        mo.H=mix(ref.H,mo.H,.31)
        rr,pp=mo.world()
        for f,(r,p) in enumerate(zip(rr,pp)):
            for side in 'LR':
                i=C.FOOT[side]
                foot=mix(original[0,i],original[f,i],.31)
                K.ik2(r,p,side+'_leg',foot,1)
                low=K.sole_low(r,p,side)
                if low<.004:
                    foot=p[i].copy();foot[2]+=.0003-low
                    K.ik2(r,p,side+'_leg',foot,1)
            C.finish(r,p)
        mo=V.Mo.from_world(rr,pp)
        t=np.arange(78,dtype=float)
        mo.H[:,1]+=.078
        if kind=='place-exact':
            t=np.interp(np.arange(92),[0,18,38,50,64,91],[77,53,39,35,29,0])
        return mo.at(t).world(),t
    if kind=='climb-ladder':
        # The passed studio boy has a capture-based, contact-corrected ladder cycle.
        d=C.FX
        mo=V.Mo.from_world(d['climb_up__R'].astype(float),d['climb_up__P'].astype(float))
        t=np.linspace(0,42,57)
        return mo.at(t).world(),t
    name='walkB' if kind=='pull' else 'walk'
    mo=V.load(name)
    if name=='walkB':
        # Join two backward captured cycles at their matching stance, skipping the duplicate.
        part=V.place(mo,shift=mo.H[-1]-mo.H[0])
        mo=V.concat(mo,part.cut(1,mo.F))
    stop=min(mo.F-1,78)
    count=round(stop*{'carry-large':1.22,'push':1.12,'pull':1.15}.get(kind,1.0))+1
    t=np.linspace(0,stop,count)
    Rs,Ps=mo.at(t).world()
    for R,P in zip(Rs,Ps):
        for side in 'LR':
            target=P[C.FOOT[side]].copy(); target[0]+=SG[side]*(.030 if kind=='carry-large' else .020)
            K.ik2(R,P,side+'_leg',target,1)
        C.finish(R,P)
    return (Rs,Ps),t


def bow(R,P,degrees):
    waist=I['Waist']
    left=R[waist]@V.RR0[waist].T@X
    M.rotate_sub(R,P,waist,C.ax(left,degrees))


def sight(R,P,point,weight,limit):
    # Look through the face at the contact with a level ear line even when
    # the source performer has rolled a shoulder below the waist.
    eye=(P[I['L_Eye']]+P[I['R_Eye']])*.5
    delta=point-eye
    yaw=math.degrees(math.atan2(delta[0],-delta[1]))
    base=V.yaw_of(R,'Hip')
    relative=(yaw-base+180)%360-180
    down=np.clip(math.degrees(math.atan2(-delta[2],np.linalg.norm(delta[:2]))),-18,limit)
    target=C.ax(Z,base+np.clip(relative,-48,48))@C.ax(X,down)
    for name,blend in [('NeckTwist01',weight*.55),('Head',weight)]:
        i=I[name]
        desired=V.slerp_R(R[i],target@V.RR0[i],blend)
        M.rotate_sub(R,P,i,desired@R[i].T)


def fit_pick(kind,Rs,Ps,ts):
    ground=kind in ('pickup-ground','put-down')
    side='L' if ground else 'R'
    bead=L_BEAD if ground else R_BEAD
    touch=61 if ground else 35
    R0=L_TURN if ground else grasp_turn(side,20,4)
    offset=np.array(bead['c'])
    seat=np.array([-.14,-.226,.614 if kind=='place-exact' else .609])
    # Locate the floor prop below the weighted shoulder at the bottom of the kneel.
    if ground:
        k=np.argmin(abs(ts-touch)); r,p=Rs[k].copy(),Ps[k].copy()
        bow(r,p,24)
        seat=(p[C.UPA[side]]+R0@offset).copy()
        seat[1]-=.018; seat[2]=.040
    centers=[]; turns=[]; errs=[]
    for f,t in enumerate(ts):
        R,P=Rs[f],Ps[f]
        near=math.exp(-((t-touch)/(13 if ground else 19))**2)
        if ground: bow(R,P,24*near)
        sh=P[C.UPA[side]].copy()
        start=touch-(22 if ground else 24)
        reach_w=ease(t,start,touch-3)
        close=ease(t,touch-4,touch+1)
        rise=ease(t,touch+2,touch+(25 if ground else 23))
        gaze=ease(t,3,19)*(1-.72*rise)
        sight(R,P,seat,.24+.71*gaze,53 if ground else 32)
        palm_end=sh+[SG[side]*.030,-.125,-.104]
        end_turn=grasp_turn(side,12,SG[side]*6)
        turn=V.slerp_R(R0,end_turn,rise)
        wrist=mix(seat-R0@offset,palm_end,rise)
        # Peel vertically clear of the tabletop on release.
        if not ground:
            wrist[2]+=.11*4*reach_w*(1-reach_w)
            wrist[1]+=.045*4*reach_w*(1-reach_w)
            wrist[0]-=.070*4*reach_w*(1-reach_w)
        if t>touch+2:
            # Follow the rising shoulder as soon as the bead has left its support.
            wrist[2]=max(wrist[2],sh[2]-.191)
        if ground:
            # Keep the free hand in front of the forward knee while bearing down.
            knee=P[I['R_Calf']]
            free=P[C.HD['R']].copy()
            mark=P[C.UPA['R']]+[-.136,-.060,-.025]
            goal=mix(free+[-.057,-.020,.020],mark,.94*ease(t,34,46)*(1-ease(t,80,92)))
            C.arm(R,P,'R',goal,Rh=R[C.HD['R']].copy(),pole=[-.8,.4,-.9])
        if reach_w<1 and not ground:
            # The fingertips clear the front lip before crossing over the top.
            raw=P[C.HD[side]].copy()
            if 0<reach_w<1:
                raw[2]+=.041*math.sin(math.pi*reach_w)
                wrist+=(1-reach_w)*(raw-P[C.HD[side]])/max(.01,reach_w)
        if ground and reach_w<1:
            h=C.HD[side]
            C.arm(R,P,side,P[h]+[.040*(1-reach_w),0,.012*(1-reach_w)],Rh=R[h].copy())
            wrist[0]+=.026*(1-reach_w)
        wrist,rot=reach(R,P,side,wrist,turn,bead['fit'],reach_w,close,
                        [SG[side]*.83,.45,-.95])
        if not ground:
            skin=M.skin_all(R,P,C.PIDX[side+'_hand'])
            over=(abs(skin[:,0])<.239)&(abs(skin[:,1]+.333)<.141)
            if over.any():
                lift=max(0,.5705-float(skin[over,2].min()))
                if lift>0:
                    mark=wrist.copy(); mark[2]+=lift
                    C.arm(R,P,side,mark,Rh=rot.copy(),pole=[SG[side]*.83,.45,-.95])
                    wrist,rot=P[C.HD[side]],R[C.HD[side]]
        C.finish(R,P)
        held=t>=touch+1
        center=wrist+rot@offset if held else seat
        centers.append(center.copy()); turns.append(rot@R0.T if held else EYE)
        if abs(t-touch)<=1: errs.append(float(np.linalg.norm(wrist+rot@offset-seat)))
    indices=np.flatnonzero(ts>=touch+1)
    return centers,turns,dict(side=side,first=int(indices[0]),last=int(indices[-1]),
                              contactErrorMm=round(max(errs,default=0)*1000,2))


def fit_travel(kind,Rs,Ps,ts):
    centers=[]; turns=[]; misses=[]
    rolling=kind in ('push','pull')
    hips=gaussian_filter1d(Ps[:,V.HIP].copy(),3,axis=0,mode='nearest')
    for f,t in enumerate(ts):
        R,P=Rs[f],Ps[f]
        # Load response is layered onto the recorded pelvis and independent footfall rhythm.
        if rolling or kind=='carry-large':
            bow(R,P, {'push':13,'pull':-9,'carry-large':-5}[kind])
        if rolling: sight(R,P,P[V.HIP]+[0,-.80,.24],.65,28)
        sh=(P[C.UPA['L']]+P[C.UPA['R']])/2
        yaw=V.yaw_of(R)
        root_turn=C.ax(Z,yaw*.62)
        sway=(P[I['L_Clavicle'],2]-P[I['R_Clavicle'],2])/.13
        roll=math.degrees(math.atan(sway))*.33
        phase=t*2*math.pi/34
        if kind=='carry-small':
            turn=root_turn@grasp_turn('R',16+3*math.sin(phase),-6)
            wrist=P[C.UPA['R']]+root_turn@np.array([-.019,-.127,-.094+.006*math.sin(phase)])
            target=wrist+turn@R_BEAD['c']
            reach(R,P,'R',wrist,turn,R_BEAD['fit'],1,1,[-1.2,.55,-1])
            center=P[C.HD['R']]+R[C.HD['R']]@R_BEAD['c']
            prop_rotation=R[C.HD['R']]@grasp_turn('R',45,15).T
        elif kind=='carry-long':
            prop_rotation=root_turn@C.ax(X,-17-3*math.sin(phase+.4))
            turn=prop_rotation@bar_turn('R',Y,np.array([-.95,0,.35]))
            wrist=P[C.UPA['R']]+root_turn@np.array([-.062,-.046,-.150])
            reach(R,P,'R',wrist,turn,WRAP['R'],1,1,[-1.35,.5,-1])
            center=P[C.HD['R']]+R[C.HD['R']]@GRIP['R']['centre']
        else:
            prop_rotation=EYE if rolling else root_turn@C.ax(Y,roll)@C.ax(X,3+2*math.sin(phase))
            if rolling:
                center=np.array([hips[f,0],sh[1]-(.237 if kind=='push' else .235),.715])
            else:
                center=sh+prop_rotation@np.array([0,-.210,-.112])
            offset=.12 if rolling else .155
            for side in 'LR':
                turn=prop_rotation@C.ax(X,-14)@bar_turn(side,X,np.array([0,-.27,.96]))
                target=center+prop_rotation@np.array([SG[side]*offset,0,0])
                wrist=target-turn@GRIP[side]['centre']
                reach(R,P,side,wrist,turn,WRAP[side],1,1,[SG[side]*1.2,.01,-.93])
                misses.append(np.linalg.norm(P[C.HD[side]]+R[C.HD[side]]@GRIP[side]['centre']-target))
        if kind in ('carry-long','carry-small'):
            hand=C.HD['L']; delta=R[I['Hip']]@V.RR0[I['Hip']].T@np.array([.049,0,.015])
            C.arm(R,P,'L',P[hand]+delta,Rh=R[hand].copy(),pole=[1,.55,-1])
        C.finish(R,P); centers.append(center.copy()); turns.append(prop_rotation.copy())
    return centers,turns,dict(side='R',first=0,last=len(ts)-1,contactErrorMm=round(1000*max(misses,default=0),2))


def fit_ladder(Rs,Ps,ts):
    fixed_R=C.FX['climb_up__R']; fixed_P=C.FX['climb_up__P']
    for f,t in enumerate(ts):
        R,P=Rs[f],Ps[f]
        for s,off,on in [('L',4,19),('R',27,38)]:
            h=C.HD[s]; center=np.asarray(GRIP[s]['centre']).copy()
            if s=='R': center+=.00015*M.HANDS[s].DOR
            old=np.asarray(M.HF['hand_grip'][s]['centre'])
            lo=min(off,int(t)) if t<off else off
            hi=on
            if off<t<on:
                w=ease(t,off,on); arc=math.sin(math.pi*w)**2
                start=fixed_P[lo,h]+fixed_R[lo,h]@old; end=fixed_P[hi,h]+fixed_R[hi,h]@old
                target=mix(start,end,w)+[SG[s]*.009*arc,.065*arc,.018*arc]
                turn=V.slerp_R(fixed_R[lo,h],fixed_R[hi,h],w)
            else:
                arc=0; turn=R[h].copy(); target=P[h]+turn@old
            C.arm(R,P,s,target-turn@center,Rh=turn,pole=[SG[s]*.9,.35,-1])
            C.fingers(R,P,s,[(WRAP[s],1),(C.FP['hand_open'][s],.70*arc)])
        C.finish(R,P)
    for side,holds in [('L',[(0,21,2),(41,42,4)]),('R',[(0,1,1),(21,42,3)])]:
        corrections={}
        for f,t in enumerate(ts):
            for start,end,rung in holds:
                if start<=t<=end:
                    sole=M.skin_all(Rs[f],Ps[f],C.sole_pts(side))
                    on=sole[np.abs(sole[:,1])<.0149]
                    top=rung*.21064-.015+np.sqrt(.015**2-on[:,1]**2)
                    corrections[f]=float(np.min(on[:,2]-top)-.0002)
        dz=np.interp(np.arange(len(ts)),list(corrections),list(corrections.values()))
        for f,(R,P) in enumerate(zip(Rs,Ps)):
            ankle=P[C.FOOT[side]].copy();ankle[2]-=dz[f]
            K.ik2(R,P,side+'_leg',ankle,1);M.retwist(R,P,side+'_leg');C.finish(R,P)
    return np.zeros((len(ts),3)), np.repeat(EYE[None],len(ts),axis=0), {}


def polish(kind,Rs,Ps):
    """Resolve skin clearance around the captured path without shifting a wrist or ankle."""
    if kind!='climb-ladder':
        from stance import stance_frames
        spans=stance_frames(kind,len(Rs),RUN)
        for side,intervals in spans.items():
            toe=C.TOE[side]
            adjustment=np.zeros((len(Rs),2))
            for a,b in intervals:
                fixed=np.median(Ps[a:b+1,toe,:2],axis=0)
                adjustment[a:b+1]=fixed-Ps[a:b+1,toe,:2]
            for f,(R,P) in enumerate(zip(Rs,Ps)):
                mark=P[C.FOOT[side]].copy()
                mark[:2]+=adjustment[f]
                K.ik2(R,P,side+'_leg',mark,1)
                if any(a<=f<=b for a,b in intervals):
                    mark=P[C.FOOT[side]].copy()
                    mark[2]+=.0002-K.sole_low(R,P,side)
                    K.ik2(R,P,side+'_leg',mark,1)
                C.finish(R,P)
    from clearance import solve
    for limb in ['L_leg','R_leg','L_arm','R_arm']:
        solve(M,C,Rs,Ps,limb)
    for f,(R,P) in enumerate(zip(Rs,Ps)):
        if kind!='climb-ladder':
            for side in 'LR':
                low=K.sole_low(R,P,side)
                if low<.0001:
                    ankle=P[C.FOOT[side]].copy()
                    ankle[2]+=.0002-low
                    K.ik2(R,P,side+'_leg',ankle,1)
        C.finish(R,P)
    # A skin patch beside a knee can move when its neighbor is solved. Recheck
    # the combined result and correct the short residual runs on that geometry.
    if kind in ('pickup-ground','put-down','pickup-waist','place-exact'):
        from clearance import residual
        for limb in ['L_leg','R_leg','L_arm','R_arm']:
            residual(M,C,Rs,Ps,limb)



def generate():
    pack={'names':np.array(M.NAMES)}; rows=[]
    for kind,label in NAMES.items():
        (Rs,Ps),ts=sample_bases(kind)
        if kind in ('pickup-ground','put-down','pickup-waist','place-exact'):
            pos,rot,contact=fit_pick(kind,Rs,Ps,ts)
            groups=['CM_Spool']+(['CM_Table'] if kind in ('pickup-waist','place-exact') else [])
            if kind=='place-exact': groups.append('CM_Target')
        elif kind=='climb-ladder':
            pos,rot,contact=fit_ladder(Rs,Ps,ts); groups=['CM_Ladder']
        else:
            pos,rot,contact=fit_travel(kind,Rs,Ps,ts)
            groups=[{'carry-small':'CM_Spool','carry-long':'CM_Pole','carry-large':'CM_Crate','push':'CM_Cart','pull':'CM_Cart'}[kind]]
        polish(kind,Rs,Ps)
        row=dict(id=kind,label=label,frames=len(ts),groups=groups,contact=contact)
        rows.append(row)
        for key,data in [('R',Rs),('P',Ps),('prop',pos),('turn',rot)]:
            pack[kind+'_'+key]=np.asarray(data,np.float32)
        print(kind,len(ts),contact,file=sys.stderr,flush=True)
    pack['manifest']=np.array(json.dumps(dict(fps=30,clips=rows)))
    return pack


if __name__=='__main__':
    np.savez_compressed(sys.argv[1],**generate())
