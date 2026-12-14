// Simple head, tunic, limbs and boots. No face, skin or character asset.
// Feet stay planted. Distances in the table are measured BEFORE any lean.
import * as pc from 'playcanvas';
import { addPrim } from './standins.mjs';
import { shoulderAt } from './contacts.mjs';

const V = p => new pc.Vec3(...p);
const a = v => [v.x,v.y,v.z];
const between = (u,v,t) => new pc.Vec3().lerp(u,v,t);
const dir = (u,v) => new pc.Vec3().sub2(v,u).normalize();
function joint(start, end, first, second, bend) {
    const n = dir(start,end), d = Math.max(start.distance(end),1e-6);
    const along = (d*d + first*first - second*second) / (2*d);
    const rise = Math.sqrt(Math.max(0, first*first - along*along));
    const across = bend.sub(n.clone().mulScalar(n.dot(bend))).normalize();
    return start.clone().add(n.mulScalar(along)).add(across.mulScalar(rise));
}

export function mannequin(parent, stand, reach, kit) {
    const root = new pc.Entity('work-stand-in');
    parent.addChild(root);
    const {pos, yaw = 0, drop = 0} = stand;
    const fwd = new pc.Vec3(Math.sin(yaw*Math.PI/180),0,Math.cos(yaw*Math.PI/180));
    const left = new pc.Vec3(fwd.z,0,-fwd.x);
    const feet = V(pos);
    const at = (x,h,z) => feet.clone().add(left.clone().mulScalar(x)).add(fwd.clone().mulScalar(z)).add(new pc.Vec3(0,h,0));
    const shift = reach ? dir(V(reach.shoulder),V(reach.point)).mulScalar(Math.max(0,reach.dist3d-reach.easy)) : new pc.Vec3();
    const up = y => new pc.Vec3(0,y,0);
    const teal = '#19707a', dark = '#263849', leather = '#79412b', glove = '#e08a40';
    const ball = (name,p,size,col) => addPrim(root,name,'sphere',a(p),size,col,{rot:[0,yaw,0]});
    function link(name,p,q,width,col,depth = width) {
        const node = addPrim(root,name,'cylinder',a(between(p,q,.5)),[width,p.distance(q),depth],col);
        const turn = new pc.Quat().setFromDirections(pc.Vec3.UP,dir(p,q));
        node.setRotation(turn.mul(new pc.Quat().setFromEulerAngles(0,yaw,0)));
        return node;
    }
    const hip = at(0, Math.max(.17,.48-drop*.82), -drop*.38);
    const neck = at(0, kit.shoulderHeightFromGround-drop,0).add(shift);
    link('coat',hip,neck,.27,teal,.194);
    ball('hem',hip,[.275,.142,.204],dark);
    ball('collar',neck,[.271,.142,.198],teal);
    ball('scarf',neck.clone().add(up(.064)),[.23,.088,.214],'#cf642b');
    ball('head',neck.clone().add(up(kit.height-kit.shoulderHeightFromGround-.155)),[.266,.310,.263],'#e8d3aa');

    for (const side of ['L','R']) {
        const sign = side === 'L' ? 1 : -1;
        const ankle = at(sign*.102,.084,sign*.037);
        const socket = hip.clone().add(left.clone().mulScalar(sign*.079));
        const knee = joint(ankle,socket,.222,.212,fwd.clone().add(left.clone().mulScalar(sign*.46)));
        ball('boot',at(sign*.102,.054,sign*.037+.03),[.117,.108,.20],leather);
        link('leg',ankle,knee,.1,dark);
        link('thigh',knee,socket,.117,dark);
        ball('knee',knee,[.11,.11,.11],dark);
        const shoulder = V(shoulderAt(stand,side,kit)).add(shift);
        const working = reach?.side === side;
        // Rest the spare hand beside the knee on a deep crouch. A straight
        // hanging arm would put the glove through the deck at the cargo stop.
        const restDrop = Math.min(.303, shoulder.y-feet.y-.085);
        const forward = restDrop < .303 ? .047 + (.303-restDrop)*.94 : .047;
        const end = working ? V(reach.point) : shoulder.clone().add(left.clone().mulScalar(sign*.09))
            .add(up(-restDrop)).add(fwd.clone().mulScalar(forward));
        const hand = working && reach.kind === 'tap' ? kit.handTip : kit.handGrip;
        const elbow = joint(shoulder,end,kit.upperarm,kit.forearm+hand,
            left.clone().mulScalar(sign*.65).add(up(-1)).sub(fwd.clone().mulScalar(.4)));
        const wrist = between(elbow,end,kit.forearm/(kit.forearm+hand));
        ball('sleeve',shoulder,[.102,.102,.102],teal);
        link('upper',shoulder,elbow,.094,teal);
        ball('elbow',elbow,[.092,.092,.092],teal);
        link('lower',elbow,wrist,.082,teal);
        const palm = between(wrist,end,working && reach.kind === 'tap' ? .49 : 1);
        link('glove',wrist,palm,.067,glove);
        ball('palm',palm,[.072,.071,.071],glove);
        if (working && reach.kind === 'tap') link('fingertip',palm,end,.029,glove);
    }
    return root;
}
