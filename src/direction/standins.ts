// Face and pointing poses adapted from Phase 1 greeting/face.ts and glove.ts.
// Both faces and the captain are temporary, as in the study.
import { group, shapes } from '../game/morning/props.ts';
import type { ShellStage } from '../game/shell.ts';
import type { Scene } from './sheet.ts';
type Entity = ShellStage['camera'];
type Vec3like = ReturnType<Entity['getPosition']>;
type Role = 'child' | 'gale';
const clamp=(value:number)=>Math.max(-1,Math.min(1,value));
const rad=Math.PI/180;

// Uneven, and not a sine the eye can count. Shared by the pose and the arms.
function hash(n:number){
  const x=Math.sin(n*127.1+311.7)*43758.5453;
  return x-Math.floor(x);
}
export function helmBreath(time:number){
  const a=.5+.5*Math.sin(time*2.05+0.4);
  const b=.5+.5*Math.sin(time*1.31+1.7);
  return .006*a*a+.005*b;
}
export function helmWeight(time:number){
  const n=Math.floor(time/3.4);
  const u=(time-n*3.4)/3.4;
  const from=hash(n+4)*2-1, to=hash(n+5)*2-1;
  const w=u<.38?u/.38:1, s=w*w*(3-2*w);
  return from+(to-from)*s;
}
export function helmWheel(time:number){
  const n=Math.floor(time/2.6);
  const u=(time-n*2.6)/2.6;
  const from=(hash(n+20)*2-1)*.07, to=(hash(n+21)*2-1)*.07;
  const w=u<.45?u/.45:1, s=w*w*(3-2*w);
  return from+(to-from)*s;
}
const LOOKS:[[number,number], ...[number,number][]]=[[0,2],[-16,4],[7,-8],[18,3],[-9,5],[4,-3],[-12,6]];
let lookCacheT=Number.NaN, lookCache={yaw:0,pitch:0};
export function helmLook(time:number){
  if(time===lookCacheT) return lookCache;
  let t=0;
  for(let n=0;n<4000;n++){
    const dur=1.55+hash(n+40)*2.7;
    if(t+dur>time || n===3999){
      const u=dur>0?Math.max(0,Math.min(1,(time-t)/dur)):1;
      const a=LOOKS[n%LOOKS.length], b=LOOKS[(n+1)%LOOKS.length];
      let s=0;
      if(u<.3){const w=u/.3; s=w*w*(3-2*w);}
      else if(u<.72) s=1;
      else {const w=(u-.72)/.28; s=1-w*w*(3-2*w);}
      lookCache={yaw:a[0]+(b[0]-a[0])*s, pitch:a[1]+(b[1]-a[1])*s};
      lookCacheT=time;
      return lookCache;
    }
    t+=dur;
  }
  return lookCache;
}

// Shut fast, hold, open slower. Gaps are uneven so it is not a clock.
export function blinkAmount(time:number, who:Role){
  const close=.05, hold=.028, open=.105, dur=close+hold+open;
  const seed=who==='gale'?2:8;
  const gap0=who==='gale'?2.15:1.05;
  const gap1=who==='gale'?1.7:.95;
  let t=who==='gale'?.45:.28;
  const steps=Math.min(8000, Math.max(0, Math.ceil(time/1.2)+2));
  for(let n=0;n<steps;n++){
    if(time<t) return 0;
    if(time<t+dur){
      const u=time-t;
      if(u<close) return Math.sin((u/close)*Math.PI*.5);
      if(u<close+hold) return 1;
      return Math.cos(((u-close-hold)/open)*Math.PI*.5);
    }
    t+=dur+gap0+gap1*hash(n+seed);
  }
  return 0;
}

const CHEER=new Set(['1.01','1.05','1.06','1.07','1.10a','1.10b','1.10c','1.11','1.26','1.29','1.36','1.38','1.39','1.43']);
const WORRY=new Set(['1.12','1.14','1.25']);
const REST_X=.070, REST_Y=.015, REST_Z=.026;

function wordShape(text:string){
  const wide=/(?:ee|ea|ay|ai)/i.test(text);
  const round=/(?:oo|oh|ou|you)/i.test(text);
  return wide&&!round?'wide':round?'round':'mid';
}

// One eased opening per word, which is at most one per syllable.
// Between words of the same line the mouth stays soft. It rests only after.
function lips(sheet: Scene,who:Role,id:string,t:number){
  const line=sheet.lines[id];
  const speaking=!!line&&line.speaker===who&&t>=line.start&&t<=line.last;
  if(!speaking) return {open:0,round:0,wide:0,speaking:false};
  const i=line.words.findIndex(([,a,b],k)=>t>=(line.captionStarts?.[k]??a)&&t<=b);
  if(i>=0){
    const [text,a,b]=line.words[i];
    const start=Math.max(line.captionStarts?.[i]??a,line.start)+(/^[mbp]/i.test(text)?.025:0);
    const end=Math.min(b,line.last);
    if(t>start&&end>start){
      const u=(t-start)/(end-start);
      const shape=wordShape(text);
      const open=Math.sin(Math.PI*u)**.72;
      return {open, round:shape==='round'?1:0, wide:shape==='wide'?1:0, speaking:true};
    }
  }
  return {open:.2, round:0, wide:0, speaking:true};
}

// Keep the features on the original head pivots. Work in metres with +Z
// towards the nose, even under the scaled head of the skinned character.
export function standinFace(sheet: Scene,node:Entity,who:Role){
  const make=shapes(),gale=who==='gale';
  const mount=group(node,'Face');
  const scale=node.getWorldTransform().getScale();
  mount.setLocalScale(1/scale.x,1/scale.y,1/scale.z);
  const front=group(mount,'Gaze');
  if(gale)front.setLocalEulerAngles(0,90,0);
  const depth=gale?.16:.15;
  const skin=gale?'#bc7750':'#db986d';
  const eyes=[-1,1].map(side=>{
    const x=side*.061;
    const lid=group(front,'Lid',x,.003,depth-.016);
    const white=make(lid,'Eye','sphere','#fff9e5',0,0,0,.082,.085,.053);
    const iris=group(lid,'Look');
    make(iris,'Pupil','sphere','#241928',0,0,0,.046,.057,.026);
    make(iris,'Eye light','sphere','#fffdf2',-.006,.012,.011,.013,.014,.008);
    // A skin lid in front of an eye that keeps its size. Open, it sits
    // above the white. Shut, its centre covers the white and the iris.
    const cover=make(lid,'Skin lid','sphere',skin,0,.078,.02,.100,.092,.050);
    const brow=make(front,'Brow','sphere',gale?'#48211c':'#663226',x,.052,depth-.016,.071,.013,.020);
    brow.setLocalEulerAngles(0,side*22,0);
    return {side,white,iris,brow,cover};
  });
  make(front,'Nose','sphere',gale?'#b46545':'#cf8059',0,-.023,depth-.001,.041,.035,.036);
  const mouth=make(front,'Mouth','sphere','#552128',0,-.058,depth-.007,REST_X,REST_Y,REST_Z);
  const tongue=make(front,'Lower lip','sphere','#ec8166',0,-.07,depth,.055,.012,.014);
  const life=node.parent?.name==='Life'?node.parent:undefined;
  const jacket=gale&&life?.parent?.parent?.name==='Jacket'?life.parent.parent:undefined;

  let x=0,y=0,openS=0,roundS=0,wideS=0,ly=0,lp=0,roll=0;
  return (dt:number,time:number,target:Vec3like|undefined,id:string,t:number,_lift:number)=>{
    const aim=target&&target.clone().sub(front.getPosition()).normalize();
    const look=gale&&!aim?helmLook(time):undefined;
    // Eyes find the other actor or the cloud before the head finishes
    // turning. With nobody to look at, they follow the idle glance.
    const goalX=aim?.019*clamp(front.right.dot(aim)*1.65):look?.012*clamp(look.yaw/18):0;
    const goalY=aim?.013*clamp(front.up.dot(aim)*1.7):look?.008*clamp(look.pitch/10):0;
    const rate=1-Math.exp(-dt*65);
    x+=(goalX-x)*rate;y+=(goalY-y)*rate;
    const blink=blinkAmount(time,who);
    const said=lips(sheet,who,id,t);
    const follow=1-Math.exp(-dt*(said.open>openS?26:11));
    openS+=(said.open-openS)*follow;
    roundS+=(said.round-roundS)*follow;
    wideS+=(said.wide-wideS)*follow;
    if(!said.speaking&&openS<.001){openS=0;roundS=0;wideS=0;}
    const worried=gale&&said.speaking&&WORRY.has(id);
    const cheerful=gale&&said.speaking&&CHEER.has(id);
    const liftB=cheerful?.005:0;
    for(const {side,white,iris,brow,cover} of eyes){
      white.setLocalScale(.082,.085,.053);
      cover.setLocalPosition(0,.078*(1-blink),.02);
      iris.setLocalPosition(x-side*.003,y,.024-.004*(Math.abs(x)/.019)**2);
      brow.setLocalEulerAngles(0,side*22,worried?-side*8:0);
      brow.setLocalPosition(side*.061,.052+liftB-.003*blink,depth-.016);
    }
    if(openS===0){
      mouth.setLocalScale(REST_X,REST_Y,REST_Z);
      mouth.setLocalPosition(0,-.058,depth-.009);
    }else{
      const wide=wideS>.5, round=roundS>.5&&!wide;
      const oy=(wide?.012:.020)*openS;
      const ox=(wide?.030:round?-.020:.008)*openS;
      mouth.setLocalScale(REST_X+ox,REST_Y+oy,REST_Z+.006*openS);
      mouth.setLocalPosition(0,-.058-.004*openS,depth-.009);
    }
    tongue.enabled=openS>.12;
    tongue.setLocalPosition(0,-.059-.012*openS,depth+.001);
    tongue.setLocalScale(.048-.012*roundS,.010*openS,.012);
    if(life){
      const calm=!target&&!said.speaking;
      const want=calm?helmLook(time):{yaw:0,pitch:0};
      const k=1-Math.exp(-dt*(calm?1.7:5));
      ly+=(want.yaw-ly)*k; lp+=(want.pitch-lp)*k;
      if(!calm&&Math.abs(ly)<.04&&Math.abs(lp)<.04){ly=0;lp=0;}
      life.setLocalEulerAngles(lp,ly,0);
    }
    if(jacket){
      const calm=!target&&!said.speaking;
      const want=calm?helmWeight(time)*3.2:0;
      roll+=(want-roll)*(1-Math.exp(-dt*2.4));
      if(!calm&&Math.abs(roll)<.05) roll=0;
      const e=jacket.getLocalEulerAngles();
      jacket.setLocalEulerAngles(e.x,e.y,roll);
    }
    return {open:openS,blink,x,y};
  };
}

// Wheel tube, measured on ferry-high.glb: centre 35 mm forward of the hub,
// tube radius 32 mm, the hand ring at 40 cm. Palm sits on the near face.
const HAND=0.736, RIM_R=0.40, TUBE_X=0.035, TUBE_R=0.032;
const PALM_DIST=TUBE_R+0.032+0.003;
const FINGER_DIST=TUBE_R+0.010+0.002;
const THUMB_DIST=TUBE_R+0.012+0.002;
type RimLocal={x:number;y:number;z:number;tx:number;ty:number;tz:number};
function onRim(side:number,around:number,along:number,dist:number):RimLocal{
  const theta=side*HAND, c=Math.cos(around), s=Math.sin(around);
  const ct=Math.cos(theta), st=Math.sin(theta);
  return {
    x:TUBE_X-c*dist,
    y:RIM_R*ct+s*ct*dist-st*along,
    z:RIM_R*st+s*st*dist+ct*along,
    tx:s, ty:c*ct, tz:c*st,
  };
}
const FINGERS=[{around:.95,along:-.014},{around:1.18,along:-.005},{around:1.42,along:.005},{around:1.66,along:.014}];
export function rimLocals(side:number){
  return {
    palm:onRim(side,0,0,PALM_DIST),
    fingers:FINGERS.map(f=>onRim(side,f.around,f.along,FINGER_DIST)),
    thumb:onRim(side,-.75,-.012,THUMB_DIST),
  };
}
const GALE_WHEEL={x:0.645,y:0.59,z:0};
export function helmGrip(angle:number, side:number){
  const c=Math.cos(angle), s=Math.sin(angle);
  const map=(p:RimLocal)=>{
    return {
      x:GALE_WHEEL.x+p.x,
      y:GALE_WHEEL.y+p.y*c-p.z*s,
      z:GALE_WHEEL.z+p.y*s+p.z*c,
      tx:p.tx, ty:p.ty*c-p.tz*s, tz:p.ty*s+p.tz*c,
    };
  };
  const local=rimLocals(side);
  return {palm:map(local.palm), fingers:local.fingers.map(map), thumb:map(local.thumb)};
}

type Deck = { gale: Entity; cloud: Entity; wheel: Entity };
const ease=(t:number)=>Math.max(0,clamp(t))**2*(3-2*Math.max(0,clamp(t)));

function parts(d:Deck,name:string){
  // The pairs are siblings in port, starboard order under Captain Gale.
  const captain=d.gale.findByName('Captain Gale')!;
  return captain.children.filter(n=>n.name===name) as Entity[];
}

// Solve both sleeves from the moving jacket after the base pose. All points
// here are in Gale's standing frame. When she looks astern her far hand lets
// go first, then the hand nearest the wheel. One hand stays on the rim.
export function standinArms(d:Deck){
  const v = (x=0,y=0,z=0) => d.gale.getLocalPosition().clone().set(x,y,z);
  const rotation = () => d.gale.getLocalRotation().clone().set(0,0,0,1);
  const up=v(0,1,0);
  const jacket=d.gale.findByName('Jacket')!;
  const finger=parts(d,'Point')[0],wheel=d.wheel;
  const digits=parts(d,'Finger'), thumbs=parts(d,'Thumb');
  const arms=[-1,1].map((side,i)=>({side,glove:parts(d,'Glove')[i],sleeve:parts(d,'Sleeve')[i],
    cuff:parts(d,'Trim')[i],forearm:parts(d,'Forearm')[i],
    fingers:[0,1,2,3].map(k=>digits[i*4+k]).filter(Boolean),
    thumb:thumbs[i]}));
  function segment(node:Entity,a:Vec3like,b:Vec3like){
    node.setLocalPosition(v().lerp(a,b,.5));
    node.setLocalRotation(rotation().setFromDirections(up,b.clone().sub(a).normalize()));
  }
  const spin=d.gale.getLocalRotation().clone();
  return (phase:number)=>{
    const q=jacket.getLocalRotation(),forward=q.transformVector(v(1,0,0));
    const yaw=Math.atan2(-forward.z,forward.x)/rad;
    // Lead with the shoulder on a turn from aft. A finished motion clock
    // alone does not count as pointing while the jacket still faces away.
    const opened=ease((yaw+8)/47)*ease((178-yaw)/70);
    const amount=ease(phase)*opened,fingerExtension=ease((phase-.08)/.9)*opened;
    const body=(p:Vec3like)=>q.transformVector(p).add(jacket.getLocalPosition());
    const at=d.cloud.getLocalPosition().clone().sub(d.gale.getLocalPosition());
    const origin=d.gale.getLocalPosition();
    const wq=wheel.getLocalRotation();
    const raw=arms.map(({side})=>ease((-side*yaw)/59)+ease((side*yaw-72)/47));
    if(amount>0) raw[1]=0;
    if(raw[0]>0&&raw[1]>0){ if(raw[0]<=raw[1]) raw[0]=0; else raw[1]=0; }
    for (const point of parts(d,'Point')) point.enabled=false;
    arms.forEach(({side,sleeve,glove,forearm,cuff,fingers,thumb},i)=>{
      const point=side<0?amount:0;
      const release=raw[i];
      const shoulder=body(v(.082,1.204+.055*point,side*.219));
      const local=rimLocals(side);
      const onWheel=(p:RimLocal)=>{
        const placed=wq.transformVector(v(p.x,p.y,p.z));
        placed.add(wheel.getLocalPosition()).sub(origin);
        return placed;
      };
      // While this hand is pointing, aim from today's mitten so the arc
      // and the timing stay what the scenes already use.
      const grip=onWheel(local.palm);
      const oldGrip=wq.transformVector(v(.003-.0665-.0002,.385*Math.cos(HAND),side*.385*Math.sin(HAND)));
      oldGrip.add(wheel.getLocalPosition()).sub(origin);
      grip.lerp(grip,oldGrip,point);
      const hang=body(v(.10,.70,side*.32));
      const oldRest=body(v(.245,.735,side*(.36+.09*Math.sin(release*Math.PI))));
      const rest=v().lerp(hang,oldRest,point);
      const palm=v().lerp(grip,rest,release);
      if(point>0){
        // Lead with the outside elbow. The hand clears the coat even when
        // the torso is still coming around from an over-the-shoulder look.
        const ray=at.clone().sub(shoulder).normalize();
        const out=q.transformVector(v(0,0,side));
        ray.addScaled(out,Math.max(.10,.14-ray.dot(out))).normalize();
        const arc=Math.sin(point*Math.PI);
        palm.lerp(palm,shoulder.clone().addScaled(ray,.682),point);
        palm.addScaled(out,.12*arc);palm.y+=.13*arc;
      }
      const axis=palm.clone().sub(shoulder);
      const distance=Math.min(.688,axis.length());
      axis.normalize();
      palm.copy(shoulder).addScaled(axis,distance);
      const bend=q.transformVector(v(-.92,-.64+.74*ease((side*yaw-45)/37)*(1-release),side*1.1));
      bend.addScaled(axis,-bend.dot(axis)).normalize();
      const elbow=v().lerp(shoulder,palm,.5).addScaled(bend,Math.sqrt(.35**2-distance**2/4));
      segment(sleeve,shoulder,elbow);segment(forearm,elbow,palm);
      cuff.setLocalPosition(v().lerp(elbow,palm,.739));cuff.setLocalRotation(forearm.getLocalRotation());
      glove.setLocalPosition(palm);
      // A small palm, so a finger can stick out of it. The big mitten hid the
      // point once the extension eased off, while the arm was still raised.
      glove.setLocalScale(.064,.050,.056);
      const down=v(.02,-1,side*.05);
      const gripPoint=grip.clone();
      // Fully out once the arm is clearly up. It shortens only in the bottom
      // of the travel, which is the arm coming down, never a held point.
      const drawn=point<=.04?0:point<.30?(point-.04)/.26:1;
      const outward=palm.clone().sub(elbow);
      if(outward.lengthSq()<1e-6) outward.copy(up);
      outward.normalize();
      // Curl in the hand's own frame. A world-down offset hung the fingers
      // off the cuff while the arm was raised.
      const across=v().cross(outward,up);
      if(across.lengthSq()<1e-4) across.cross(outward,v(1,0,0));
      across.normalize();
      const palmDown=v().cross(across,outward).normalize();
      fingers.forEach((node,k)=>{
        if(!node) return;
        // The index is the Point capsule while this hand is up.
        if(drawn>0&&k===0){ node.enabled=false; return; }
        node.enabled=true;
        if(drawn>0){
          node.setLocalScale(.04,.06,.038);
          const curl=palm.clone().addScaled(outward,-.015).addScaled(across,(k-2)*.016).addScaled(palmDown,.012);
          node.setLocalPosition(curl);
          node.setLocalRotation(spin.setFromDirections(up,palmDown));
          return;
        }
        node.setLocalScale(.020,.040,.018);
        // Carry the curl on the hand, so a hand that lets go does not leave
        // its fingers in the air between the rim and the coat.
        const held=onWheel(local.fingers[k]).sub(gripPoint);
        const loose=v(.014*(k-1.5),-.05-.006*k,side*.012);
        node.setLocalPosition(palm.clone().add(v().lerp(held,loose,release)));
        const tangent=wq.transformVector(v(local.fingers[k].tx,local.fingers[k].ty,local.fingers[k].tz));
        const aim=v().lerp(tangent,down,release).normalize();
        node.setLocalRotation(spin.setFromDirections(up,aim));
      });
      if(thumb){
        thumb.enabled=true;
        if(drawn>0){
          thumb.setLocalScale(.042,.055,.04);
          thumb.setLocalPosition(palm.clone().addScaled(outward,.01).addScaled(across,side*-.03).addScaled(palmDown,.008));
          thumb.setLocalRotation(spin.setFromDirections(up,v().copy(across).mulScalar(side).add(palmDown).normalize()));
        }else{
          thumb.setLocalScale(.024,.030,.022);
          const held=onWheel(local.thumb).sub(gripPoint);
          thumb.setLocalPosition(palm.clone().add(v().lerp(held,v(.02,-.035,side*-.02),release)));
          const tangent=wq.transformVector(v(local.thumb.tx,local.thumb.ty,local.thumb.tz));
          thumb.setLocalRotation(spin.setFromDirections(up,v().lerp(tangent,down,release).normalize()));
        }
      }
      if(side<0){
        // Aim along the forearm. Aiming at the mark instead points the finger
        // back into the sleeve when the raised hand sits off that ray.
        finger.enabled=drawn>.02;
        if(drawn>.02){
          // A finger the shot can see: thick enough, and long enough to clear
          // the palm for the whole time the arm is up.
          finger.setLocalScale(.05,.12+.04*drawn,.05);
          finger.setLocalPosition(palm.clone().addScaled(outward,.02+.055*drawn));
          finger.setLocalRotation(spin.setFromDirections(up,outward));
        }
      }
    });
    return {point:amount>=.999,fingerExtension};
  };
}
