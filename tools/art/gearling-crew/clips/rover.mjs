// Animation for Look C #7. The load rack and all four eye/clasp mounts are
// mechanical attachments. The wheel bearings stay concentric with their arms.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const adjacent = new URL('./lib.mjs', import.meta.url);
const checkout = resolve(homedir(), 'Code/nerdy-games/.helpers/aetherwild-gearling-digger/tools/art/gearling-crew');
const selected = process.env.GEARLING_KIT || (existsSync(adjacent) ? null : checkout);
const library = selected ? pathToFileURL(resolve(selected, 'clips/lib.mjs')) : adjacent;
const { ease, quat } = await import(library);
const tau = 2 * Math.PI;
const X = [1, 0, 0];
const Z = [0, 0, 1];
const sides = ['L', 'R'];

export function makeClips(rig, data) {
  const shell = data.morphs.block.mesh;
  const mounts = data.fold.mounts;
  const wheels = rig.names.filter(n => n.startsWith('wheel.'));
  if (wheels.length !== 6) throw new Error('The carrier needs six wheels');
  const rest = n => rig.rest(n);
  const turn = (n, axis, deg) => quat.mul(rest(n).rotation, quat.axis(axis, deg));
  function deck(y, pitch = 0, roll = 0) {
    const pos = [...rest('cowl').translation];
    pos[1] += y;
    return {translation:pos,rotation:quat.mul(quat.axis(X,pitch),quat.axis(Z,roll))};
  }
  function lids(pose, shut) {
    for (const eye of Object.values(data.eyes)) {
      pose[eye.upper_lid] = {rotation:turn(eye.upper_lid,eye.lid_axis,shut*eye.upper_shut_deg)};
      pose[eye.lower_lid] = {rotation:turn(eye.lower_lid,eye.lid_axis,shut*eye.lower_shut_deg)};
    }
    return pose;
  }
  // Rigid wheels turn about +X when the rover travels forward (+Z in glTF).
  function rolling(phase, left = 1, right = 1) {
    const pose = Object.fromEntries(wheels.map(n => [n,{rotation:turn(n,X,360*phase*(n.endsWith('.L')?left:right))}]));
    for (const side of sides) {
      const spin = 360*phase*(side==='L'?left:right);
      pose['drive-gear.'+side]={rotation:turn('drive-gear.'+side,X,spin)};
      pose['idler-gear.'+side]={rotation:turn('idler-gear.'+side,X,-2*spin)};
    }
    return pose;
  }
  const under = rest('undercarriage').translation;
  const rack = rest('cargo-rack').translation;
  function fold(p) {
    const tuck = ease.smoother(p,.12,.78);
    const box = ease.smoother(p,.18,.94);
    const pack = ease.smoother(p,.92,1.);
    const scale = 1 - .77 * tuck;
    const rackIn = ease.smoother(p,0,.39);
    const rackScale = 1 - .78 * rackIn;
    const rackTarget = [0, .122-rest('cowl').translation[1], 0];
    // Keep a pair of wheels on the floor while closing the bogies, then settle
    // the cube on its base before withdrawing those wheels inside.
    const rockerDeg = -32 * tuck;
    const bogieDeg = 74 * tuck;
    const rocker = rest('rocker.L').translation;
    const bogie = rest('bogie.L').translation;
    const rockerQ = quat.axis(X,rockerDeg);
    const bogieQ = quat.axis(X,bogieDeg);
    const hubHeights = ['front','middle','rear'].map(axle => {
      let v = rest('wheel.'+axle+'.L').translation;
      if (axle !== 'front') v = quat.rotate(bogieQ,v).map((e,i)=>e+bogie[i]);
      return rocker[1] + quat.rotate(rockerQ,v)[1];
    });
    const supportedY = scale * (.0842 - Math.min(...hubHeights));
    const pose = {
      [shell]: {weights:[box]},
      undercarriage:{translation:[under[0],ease.lerp(supportedY,.113,pack),under[2]],scale:[scale,scale,scale]},
      'cargo-rack':{translation:ease.lerp(rack,rackTarget,rackIn),scale:[rackScale,rackScale,rackScale]},
    };
    for (const side of sides) {
      pose['rocker.'+side] = {rotation:rockerQ};
      pose['bogie.'+side] = {rotation:bogieQ};
    }
    for (const [name,end] of Object.entries(mounts)) {
      pose[name] = {translation:ease.lerp(rest(name).translation,end.translation,box),
                    rotation:quat.slerp(rest(name).rotation,end.rotation,box)};
    }
    const ground = data.fold.ground_y_m;
    if (ground?.length) {
      const frame = p * (ground.length-1), i = Math.floor(frame);
      const correction = ease.lerp(ground[i],ground[Math.min(i+1,ground.length-1)],frame-i);
      pose.cowl = deck(correction);
      pose.undercarriage.translation[1] += correction;
    }
    return lids(pose,ease.bump(p,.82,.94));
  }
  function hook(p) {
    const pose = fold(1);
    for (const side of sides) {
      const n = data.clasp.hooks[side];
      pose[n] = {rotation:turn(n,data.clasp.hook_axis[side],p*data.clasp.open_deg)};
    }
    return pose;
  }
  function sample(name,p) {
    const wave = Math.sin(tau*p);
    switch (name) {
      case 'idle': {
        // A brief lift toward the child followed by a smaller answering nod.
        // The wheels stay planted and the curious open gaze remains unobstructed.
        const peek = ease.bump(p,.05,.49), settle = ease.bump(p,.50,.94);
        return {cowl:deck(.0041*peek+.0018*settle,-3.3*peek+1.35*settle,-.9*peek)};
      }
      case 'drive': return {...rolling(p),cowl:deck(.0012*wave,.65*Math.sin(2*tau*p))};
      case 'follow': return {...rolling(p),cowl:deck(.0018*wave,-1.4*wave)};
      case 'lap': return {...rolling(p),cowl:deck(.0022*wave,1.6*wave)};
      case 'turn.left': return {...rolling(p,-1,1),cowl:deck(0,0,1.8*(1-Math.cos(tau*p))*.5)};
      case 'turn.right': return {...rolling(p,1,-1),cowl:deck(0,0,-1.8*(1-Math.cos(tau*p))*.5)};
      case 'carry': {
        // The loaded springs settle first; while rolling, the bed stays level
        // and its payload anchor travels with the ribs, including on release.
        const load=ease.smoother(p,0,.24)*(1-ease.smoother(p,.81,1));
        const progress=ease.smoother(p,.14,.87);
        return {...rolling(progress),cowl:deck(-.014*load,.42*load*Math.sin(2*tau*p))};
      }
      case 'happy': {
        const nod=ease.bump(p,.05,.45),rebound=ease.bump(p,.46,.90);
        return lids({cowl:deck(.006*nod-.003*rebound,6.5*nod-3*rebound)},ease.bump(p,.57,.76));
      }
      case 'hold': return {cowl:deck(0)};
      case 'fold': return fold(p);
      case 'unfold': return fold(1-p);
      case 'clasp': return hook(ease.smoother(p,.04,.92));
      case 'unclasp': return hook(1-ease.smoother(p,.04,.92));
      case 'blink': return lids({},ease.smooth(p,0,.33)*(1-ease.smooth(p,.43,1)));
      default: throw new Error('No rover clip named '+name);
    }
  }
  return {noKeys:[data.root,...Object.values(data.eyes).map(eye=>eye.joint)],
    clips:Object.entries(data.clips).map(([name,{length,loop,...extras}])=>({
      name,length,loop,extras,fn:t=>sample(name,t/length),
    }))};
}
