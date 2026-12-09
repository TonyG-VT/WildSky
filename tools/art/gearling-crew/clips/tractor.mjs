// The tow tractor plants its wheels, winds the swivel hook up to the fairlead, then packs its axles.
// With the kit in a separate worktree set GEARLING_KIT to its gearling-crew directory.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const adjacent = new URL('./lib.mjs', import.meta.url);
const checkout = resolve(homedir(), 'Code/nerdy-games/.helpers/aetherwild-gearling-digger/tools/art/gearling-crew');
const selected = process.env.GEARLING_KIT || (existsSync(adjacent) ? null : checkout);
const library = selected ? pathToFileURL(resolve(selected, 'clips/lib.mjs')) : adjacent;
const { ease, quat, v3 } = await import(library);

export function makeClips(rig, data) {
  const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
  const sides = ['L', 'R'];
  const rest = (name) => rig.rest(name).translation;
  const pitch = (deg) => ({ rotation: quat.axis(X, deg) });
  const sinus = (u) => Math.sin(2 * Math.PI * u);
  const lid = (pose, amount) => {
    for (const eye of Object.values(data.eyes)) {
      pose[eye.upper_lid] = { rotation: quat.axis(eye.lid_axis, eye.upper_shut_deg * amount) };
      pose[eye.lower_lid] = { rotation: quat.axis(eye.lid_axis, eye.lower_shut_deg * amount) };
    }
    return pose;
  };
  const winch = (pose, raise) => {
    // Seven chain links wind in by 49 mm. The hook follows the end without changing size.
    pose.winch = pitch(raise * 72);
    pose.pendant = { scale: [1, 1 - raise * 0.72, 1] };
    pose['tow-hook'] = { translation: v3.add(rest('tow-hook'), [0, .067 * .72 * raise, 0]) };
  };
  const rolling = (phase, turn, spring = 1) => {
    const pose = { cowl: pitch(spring * (0.9 * sinus(phase) + .42 * sinus(3 * phase))) };
    for (const side of sides) {
      const outside = (turn === 1 && side === 'R') || (turn === -1 && side === 'L');
      // Rear wheel advances two turns to the front's three over precisely the same ground distance.
      const turns = outside ? 4 : 2;
      pose['wheel.rear.' + side] = pitch(360 * turns * phase);
      pose['wheel.front.' + side] = pitch(360 * turns * 1.5 * phase);
      pose['knuckle.front.' + side] = { rotation: quat.axis(Y, turn * (outside ? 12 : 19)) };
    }
    return pose;
  };
  const fold = (u) => {
    const bodyTuck = ease.smoother(u, .25, .93);
    const shell = ease.smoother(u, .30, .95);
    const tuck = ease.smoother(u, .09, .68);
    const support = data.fold.ground_y_m;
    const frame = support ? Math.max(0, Math.min(1,u)) * (support.length - 1) : 0;
    const a = Math.floor(frame), b = Math.ceil(frame);
    const ground = support ? ease.lerp(support[a], support[b], frame - a) : 0;
    const pose = {
      body: { translation: v3.add(rest('body'), [0, ground, 0]) },
      chassis: { translation: v3.lerp(rest('chassis'), [0, .095, 0], bodyTuck),
                 scale: Array(3).fill(1 - .76 * bodyTuck) },
      [data.morphs.block.mesh]: { weights: [shell] },
    };
    for (const side of sides) {
      for (const family of ['front', 'rear']) {
        const name = 'knuckle.' + family + '.' + side;
        const at = rest(name);
        pose[name] = {
          translation: v3.lerp(at, [at[0]*.28, at[1]*.12, at[2]*.32], tuck),
          rotation: quat.axis(Z, (side === 'L' ? 1 : -1) * tuck * 72),
        };
      }
    }
    for (const [face, position] of Object.entries(data.parked_sockets)) {
      const name = 'socket.' + face;
      const destination = rig.toLocal({}, rig.parent(name), position);
      pose[name] = {translation: v3.lerp(rest(name), destination, shell)};
    }
    for (const [name, dest] of Object.entries(data.fold.mounts)) {
      pose[name] = {
        translation: v3.lerp(rest(name), dest.translation, shell),
        rotation: quat.slerp(rig.rest(name).rotation, dest.rotation, shell),
      };
    }
    winch(pose, ease.smoother(u, 0, .28));
    return lid(pose, ease.bump(u, .03, .13) + ease.bump(u, .82, .98));
  };
  const actions = {
    idle: (u) => {
      // A small questioning cock of the bonnet, followed slightly later by its return nod.
      const cock = ease.bump(u, .08, .52);
      const nod = ease.bump(u, .40, .78);
      return lid({
        cowl: {rotation: quat.mul(quat.axis(Z, 2.8 * cock), quat.axis(X, -1.4 * cock + 1.1 * nod))},
        'tow-hook': pitch(.85 * sinus(u)),
      }, ease.bump(u, .79, .86));
    },
    drive: (u) => rolling(u, 0),
    follow: (u) => rolling(u, 0, 1.1),
    'turn.left': (u) => rolling(u, 1),
    'turn.right': (u) => rolling(u, -1),
    hold: () => ({}),
    fold,
    unfold: (u) => fold(1-u),
    lap: (u) => rolling(u, 0, .75),
    happy: (u) => lid({cowl: {rotation: quat.mul(quat.axis(X, -3.2 * ease.bump(u,.04,.38)),
                                                        quat.axis(Z, 4 * sinus(2*u) * ease.bump(u,0,1)))},
                        'tow-hook': pitch(5 * sinus(2*u) * ease.bump(u,.1,.96))}, ease.bump(u,.78,.98)),
    haul: (u) => {
      const pull = ease.smoother(u,.12,.54) - ease.smoother(u,.68,.98);
      const pose = rolling(ease.smoother(u,.08,.82),0,.3);
      pose.cowl = pitch(-2.5*pull);
      winch(pose,pull);
      return pose;
    },
    // Hold the seam shut through a complete 30 Hz sample before the lids lift.
    blink: (u) => lid({}, ease.smooth(u,0,.33) * (1-ease.smooth(u,.47,1))),
  };
  for (const name of ['clasp','unclasp']) {
    actions[name] = (u) => {
      const pose = fold(1);
      const opened = ease.smoother(name === 'clasp' ? u : 1-u, .08, .90);
      for (const s of sides) pose[data.clasp.hooks[s]] = {rotation: quat.axis(data.clasp.hook_axis[s],data.clasp.open_deg*opened)};
      return pose;
    };
  }
  const clips = Object.entries(data.clips).map(([name, timing]) => ({
    name, length:timing.length, loop:timing.loop, fn: (t) => actions[name](t/timing.length),
  }));
  const noKeys = [data.root, ...Object.values(data.eyes).map(e => e.joint)];
  const excluded = new Set([...noKeys, ...Object.values(data.meshes)]);
  const joints = data.expect_nodes.filter(n => !excluded.has(n));
  joints.push('socket.top', 'socket.bottom');
  return {noKeys, joints, clips};
}
