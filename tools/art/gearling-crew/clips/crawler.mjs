// Crawler motion in glTF space (+Z forward). Local wheel rotation follows distance, even through a turn.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const adjacent = new URL('./lib.mjs', import.meta.url);
const checkout = resolve(homedir(), 'Code/nerdy-games/.helpers/aetherwild-gearling-digger/tools/art/gearling-crew');
const selected = process.env.GEARLING_KIT || (existsSync(adjacent) ? null : checkout);
const library = selected ? pathToFileURL(resolve(selected, 'clips/lib.mjs')) : adjacent;
const { ease, quat, v3 } = await import(library);

export function makeClips(rig, map) {
  const shell = map.morphs.block.mesh;
  const X=[1,0,0], Y=[0,1,0], Z=[0,0,1];
  const smooth=(t,a,b)=>ease.smooth(t,a,b);
  const rest=n=>rig.rest(n).translation;
  const wave=t=>Math.sin(2*Math.PI*t);
  const wheels=rig.names.filter(n=>n.startsWith('wheel.'));
  const rollers=[...wheels,...rig.names.filter(n=>n.startsWith('sprocket.'))];
  function wink(value) {
    const pose={};
    for (const eye of Object.values(map.eyes)) {
      pose[eye.upper_lid]={rotation:quat.axis(eye.lid_axis, eye.upper_shut_deg*value)};
      pose[eye.lower_lid]={rotation:quat.axis(eye.lid_axis, eye.lower_shut_deg*value)};
    }
    return pose;
  }
  function blink(t,on) {
    return smooth(t,on,on+.07)*(1-smooth(t,on+.10,on+.25));
  }
  function roll(phase,turn=0) {
    return Object.fromEntries(rollers.map(name=>[name,{
      rotation:quat.axis(X,360*phase*(turn ? (name.endsWith('.L') ? turn : -turn) : 1))
    }]));
  }
  function fold(u) {
    const stow=smooth(u,.02,.64), square=smooth(u,.37,1);
    const tuck=smooth(u,0,.40), size=1-.79*stow;
    const pos=v3.lerp(rest('carriage'),[0,.094,0],smooth(u,.25,.93));
    // On its tyres during the first contraction; later the closed case takes the weight.
    pos[1]=Math.max(pos[1], .229*size);
    const ground=map.fold.ground_y_m;
    const correction=ground?.[Math.round(u*(ground.length-1))] ?? 0;
    const pose={
      body:{translation:v3.add(rest('body'),[0,correction,0])},
      carriage:{translation:pos,scale:[size,size,size]},
      drum:{rotation:quat.axis(X,126*tuck)},
      [shell]:{weights:[square]}
    };
    for(const [name,end] of Object.entries(map.fold.mounts)) {
      pose[name]={translation:v3.lerp(rest(name),end.translation,square),rotation:quat.slerp(quat.IDENT,end.rotation,square)};
    }
    for(const wheel of wheels) {
      const n=wheel.replace('wheel.','swing.');
      pose[n]={rotation:quat.axis(Y,(wheel.startsWith('wheel.f') ? 1 : -1)*(wheel.endsWith('.L') ? 1 : -1)*43*tuck)};
    }
    return pose;
  }
  function link(u) {
    const pose=fold(1);
    for(const side of ['L','R']) pose[map.clasp.hooks[side]]={
      rotation:quat.axis(map.clasp.hook_axis[side],map.clasp.open_deg*u)
    };
    return pose;
  }
  function climb(t) {
    // The rope peels off the rear drum, passes through the fairlead and stays tied to the grapnel.
    const cast=smooth(t,.12,.80)*(1-smooth(t,1.72,2.96));
    const haul=smooth(t,1.46,2.88);
    const length=1+1.8*cast;
    const dir=quat.axis(X,-101*cast);
    const end=v3.add(rest('line'),v3.mul(quat.rotate(dir,map.lead_vector),length));
    const brace=Math.sin(Math.PI*smooth(t,1.34,2.81));
    return {...roll(haul),line:{rotation:dir,scale:[1,length,length]},
      grapnel:{translation:end,rotation:quat.axis(X,-19*cast)},
      drum:{rotation:quat.axis(X, (length-1)*Math.hypot(...map.lead_vector)/.036*180/Math.PI)},
      cowl:{rotation:quat.axis(X,-4.2*brace)},
      ...wink(blink(t,.92))};
  }
  const builders={
    idle:(t,u)=>({...wink(blink(t,1.67)),cowl:{rotation:quat.mul(
      quat.axis(Y,2.8*wave(u)),quat.axis(X,-2.1*Math.sin(Math.PI*u)**2))}}),
    drive:(t,u)=>({...roll(u),cowl:{rotation:quat.axis(X,.85*wave(2*u))}}),
    'turn.left':(t,u)=>({...roll(u,-1),cowl:{rotation:quat.axis(Y,4.5*Math.sin(Math.PI*u)**2)}}),
    'turn.right':(t,u)=>({...roll(u,1),cowl:{rotation:quat.axis(Y,-4.5*Math.sin(Math.PI*u)**2)}}),
    follow:(t,u)=>({...roll(u),cowl:{rotation:quat.axis(X,-2.4*Math.sin(Math.PI*u)**2)}}),
    hold:()=>({}),fold:(t,u)=>fold(u),unfold:(t,u)=>fold(1-u),
    clasp:(t,u)=>link(smooth(u,0,1)),unclasp:(t,u)=>link(1-smooth(u,0,1)),
    lap:(t,u)=>({...roll(2*u),cowl:{rotation:quat.axis(Z,1.3*wave(u))}}),
    happy:(t,u)=>({...wink(blink(t,.72)),cowl:{rotation:quat.mul(quat.axis(Z,7*wave(u)*Math.sin(Math.PI*u)),
                                                                      quat.axis(X,-4*Math.sin(Math.PI*2*u)**2))},
                   drum:{rotation:quat.axis(X,23*wave(2*u)*Math.sin(Math.PI*u))}}),
    climb,blink:t=>wink(blink(t,.04))
  };
  return {noKeys:[map.root,'eye.L','eye.R'],clips:Object.entries(map.clips).map(([name,c])=>({
    name,length:c.length,loop:c.loop,fn:t=>builders[name](t,t/c.length)
  }))};
}
