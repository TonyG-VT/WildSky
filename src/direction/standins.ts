// Face and pointing poses adapted from Phase 1 greeting/face.ts and glove.ts.
// Both faces and the captain are temporary, as in the study.
import { group, shapes } from '../game/morning/props.ts';
import type { ShellStage } from '../game/shell.ts';
import type { Scene } from './sheet.ts';
type Entity = ShellStage['camera'];
type Vec3 = ReturnType<Entity['getPosition']>;
type Role = 'child' | 'gale';
const clamp=(value:number)=>Math.max(-1,Math.min(1,value));

// Animate the actor whose recording is playing. Use its own clip time, so
// preview, trim, pause and interruption all use the same mouth shapes.
function lips(sheet: Scene,who:Role,id:string,t:number){
  const line=sheet.lines[id];
  if(line?.speaker===who&&t>=line.start&&t<=line.last){
    const i=line.words.findIndex(([,a,b],i)=>t>=(line.captionStarts?.[i]??a)&&t<=b);
    if(i>=0){
      const [text,a,b]=line.words[i];
      const start=Math.max(line.captionStarts?.[i]??a,line.start)+(/^[mbp]/i.test(text) ? .025 : 0);
      const end=Math.min(b,line.last);
      if(t>start&&end>start){
        const u=(t-start)/(end-start);
        const vowel=/\b(?:morning|skywright|moving|nearly|hungry|behind|bumpy|baker|going|before)\b/i.test(text)
          ? .68+.32*Math.cos(4*Math.PI*(u-.23)) : 1;
        const open=Math.sin(Math.PI*u)**.72*vowel;
        return {open,round:/\b(?:morning|too|all|moving|cloud|you)\b/i.test(text)?open:0};
      }
    }
  }
  return {open:0,round:0};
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
  const depth=gale ? .16 : .15;
  const eyes=[-1,1].map(side=>{
    const x=side*.061;
    const lid=group(front,'Lid',x,.003,depth-.016);
    const white=make(lid,'Eye','sphere','#fff9e5',0,0,0,.082,.085,.053);
    const iris=group(lid,'Look');
    make(iris,'Pupil','sphere','#241928',0,0,0,.046,.057,.026);
    make(iris,'Eye light','sphere','#fffdf2',-.006,.012,.011,.013,.014,.008);
    const brow=make(front,'Brow','sphere',gale?'#48211c':'#663226',x,.052,depth-.016,.071,.013,.020);
    brow.setLocalEulerAngles(0,side*22,-side*8);
    return {side,lid,white,iris,brow};
  });
  make(front,'Nose','sphere',gale?'#b46545':'#cf8059',0,-.023,depth-.001,.041,.035,.036);
  const mouth=make(front,'Mouth','sphere','#552128',0,-.058,depth-.007,.079,.011,.024);
  const tongue=make(front,'Lower lip','sphere','#ec8166',0,-.07,depth,.055,.012,.014);

  let x=0,y=0;
  return (dt:number,time:number,target:Vec3|undefined,id:string,t:number,lift:number)=>{
    const aim=target&&target.clone().sub(front.getPosition()).normalize();
    // Eyes find the other actor or the cloud before the head finishes
    // turning. Keep the irises on the whites even at a backward glance.
    const goalX=aim ? .019*clamp(front.right.dot(aim)*1.65):0;
    const goalY=aim ? .013*clamp(front.up.dot(aim)*1.7):0;
    const rate=1-Math.exp(-dt*65);
    x+=(goalX-x)*rate;y+=(goalY-y)*rate;
    const phase=(time+(gale?1.87:.84))%(gale?4.41:3.71);
    const blink=phase<.155?Math.sin(Math.PI*phase/.155)**2:0;
    const {open,round}=lips(sheet,who,id,t);
    for(const {side,lid,white,iris,brow} of eyes){
      lid.setLocalScale(1,1-.93*blink,1);
      white.setLocalScale(.082,.085+.006*lift,.053);
      iris.setLocalPosition(x-side*.003,y,.024-.004*(Math.abs(x)/.019)**2);
      brow.setLocalPosition(side*.061,.052+.009*lift-.004*blink,depth-.016);
    }
    mouth.setLocalPosition(0,-.058-.009*open,depth-.009);
    mouth.setLocalScale(.083-.026*round,.011+.041*open,.032);
    tongue.enabled=open>.06;
    tongue.setLocalPosition(0,-.059-.022*open,depth+.001);
    tongue.setLocalScale(.052-.017*round,.015*open,.012);
    return {open,blink,x,y};
  };
}

type Deck = { gale: Entity; cloud: Entity; wheel: Entity };
const ease=(t:number)=>Math.max(0,clamp(t))**2*(3-2*Math.max(0,clamp(t)));
const rad=Math.PI/180;

function parts(d:Deck,name:string){
  // The pairs are siblings in port, starboard order under Captain Gale.
  const captain=d.gale.findByName('Captain Gale')!;
  return captain.children.filter(n=>n.name===name) as Entity[];
}

// Solve both sleeves from the moving jacket after the base pose. All points
// here are in Gale's standing frame. When she looks astern her far hand lets
// go first, then the hand nearest the wheel. Both come back on the same arc.
export function standinArms(d:Deck){
  const v = (x=0,y=0,z=0) => d.gale.getLocalPosition().clone().set(x,y,z);
  const rotation = () => d.gale.getLocalRotation().clone().set(0,0,0,1);
  const up=v(0,1,0);
  const jacket=d.gale.findByName('Jacket')!;
  const finger=parts(d,'Point')[0],wheel=d.wheel;
  const arms=[-1,1].map((side,i)=>({side,glove:parts(d,'Glove')[i],sleeve:parts(d,'Sleeve')[i],
    cuff:parts(d,'Trim')[i],forearm:parts(d,'Forearm')[i]}));
  function segment(node:Entity,a:Vec3,b:Vec3){
    node.setLocalPosition(v().lerp(a,b,.5));
    node.setLocalRotation(rotation().setFromDirections(up,b.clone().sub(a).normalize()));
  }
  return (phase:number)=>{
    const q=jacket.getLocalRotation(),forward=q.transformVector(v(1,0,0));
    const yaw=Math.atan2(-forward.z,forward.x)/rad;
    // Lead with the shoulder on a turn from aft. A finished motion clock
    // alone does not count as pointing while the jacket still faces away.
    const opened=ease((yaw+8)/47)*ease((178-yaw)/70);
    const amount=ease(phase)*opened,fingerExtension=ease((phase-.08)/.9)*opened;
    const body=(v:Vec3)=>q.transformVector(v).add(jacket.getLocalPosition());
    const at=d.cloud.getLocalPosition().clone().sub(d.gale.getLocalPosition());
    for(const {side,sleeve,glove,forearm,cuff} of arms){
      const point=side<0?amount:0;
      const shoulder=body(v(.082,1.204+.055*point,side*.219));
      const release=ease((-side*yaw)/59)+ease((side*yaw-72)/47);
      // Rim centre +35 mm from the hub, tube radius 32 mm. Rest the
      // 66.5 mm half-width mitten against the near face, not its centre.
      const grip=wheel.getLocalRotation().transformVector(v(.003-.0665-.0002,
        .385*Math.cos(.736),side*.385*Math.sin(.736)));
      grip.add(wheel.getLocalPosition()).sub(d.gale.getLocalPosition());
      const rest=body(v(.245,.735,side*(.36+.09*Math.sin(release*Math.PI))));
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
      if(side<0){
        const dir=at.clone().sub(palm).normalize();
        const rot=rotation().slerp(rotation(),rotation().setFromDirections(up,dir),fingerExtension);
        finger.enabled=true;
        finger.setLocalPosition(palm.clone().addScaled(rot.transformVector(up),.110*fingerExtension));
        finger.setLocalRotation(rot);
      }
    }
    return {point:amount>=.999,fingerExtension};
  };
}
