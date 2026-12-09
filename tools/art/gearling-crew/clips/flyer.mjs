import { ease, quat } from './lib.mjs';

const TAU = 2 * Math.PI;
const NAMES = ['idle', 'drive', 'turn.left', 'turn.right', 'follow', 'hold', 'fold', 'unfold', 'clasp',
  'unclasp', 'lap', 'happy', 'fly', 'blink'];

export function makeClips(rig, extra) {
  if (!extra) throw new Error('flyer.mjs needs engine-tests/gearlings/models/flyer/rig-map.json (--rig)');
  const need = (name) => {
    if (!rig.has(name)) throw new Error(`the flyer rig has no node "${name}"`);
    return name;
  };
  const listed = Object.keys(extra.clips ?? {});
  if (listed.length !== NAMES.length || NAMES.some((n) => !listed.includes(n))) {
    throw new Error(`the rig clips table must contain exactly: ${NAMES.join(', ')}`);
  }
  const root = need(extra.root);
  const body = need('body');
  const cowl = need('cowl');
  const eyes = [extra.eyes.L, extra.eyes.R];
  for (const e of eyes) [e.joint, e.mount, e.upper_lid, e.lower_lid].forEach(need);
  const block = extra.morphs?.block;
  if (!block) throw new Error('the rig map has no morphs.block');
  const shell = need(block.mesh);
  const targets = 1 + Math.max(...Object.values(extra.morphs).filter((m) => m.mesh === shell).map((m) => m.index));
  const weights = (w) => Array.from({ length: targets }, (_, k) => (k === block.index ? w : 0));
  const rotorData = extra.rotors;
  const front = need(rotorData.front.joint);
  const rear = need(rotorData.rear.joint);
  const rotorAxis = rotorData.axis;
  const mounts = Object.keys(extra.fold?.mounts ?? {});
  const parts = Object.keys(extra.fold?.parts ?? {});
  const fittingMounts = ['eye-mount.L', 'eye-mount.R', 'eye-rim.L', 'eye-rim.R', 'clasp.L', 'clasp.R'];
  if (fittingMounts.some((name) => !mounts.includes(name)) || parts.length !== 5) {
    throw new Error('fold.mounts needs both eye, rim and clasp mounts; fold.parts needs five mechanisms');
  }
  mounts.forEach(need);
  parts.forEach(need);

  const timing = (name) => {
    const { length, loop, ...fields } = extra.clips[name];
    return { name, length, loop, extras: fields };
  };
  const rest = (n) => rig.rest(n);
  const moved = (n, off) => {
    const r = rest(n).translation;
    return [r[0] + off[0], r[1] + off[1], r[2] + off[2]];
  };
  const rotated = (n, q) => quat.mul(rest(n).rotation, q);
  const turned = (n, axis, deg) => rotated(n, quat.axis(axis, deg));
  const spin = (pose, frontTurns, rearTurns, phase) => {
    pose[front] = { rotation: turned(front, rotorAxis, rotorData.front.direction * 360 * frontTurns * phase) };
    pose[rear] = { rotation: turned(rear, rotorAxis, rotorData.rear.direction * 360 * rearTurns * phase) };
    return pose;
  };
  const lids = (pose, shut) => {
    for (const e of eyes) {
      pose[e.upper_lid] = { rotation: turned(e.upper_lid, e.lid_axis, e.upper_shut_deg * shut) };
      pose[e.lower_lid] = { rotation: turned(e.lower_lid, e.lid_axis, e.lower_shut_deg * shut) };
    }
    return pose;
  };
  const idle = timing('idle');
  idle.fn = (t) => {
    const phase = t / idle.length;
    const pose = {
      [cowl]: { rotation: turned(cowl, [0, 0, 1], 0.55 * Math.sin(TAU * phase)) },
    };
    spin(pose, 7 * Math.sin(TAU * phase) / 360, 7 * Math.sin(TAU * phase) / 360, 1);
    return lids(pose, ease.bump(t, 1.3, 1.55));
  };

  const drive = timing('drive');
  drive.fn = (t) => {
    const phase = t / drive.length;
    const pose = {
      [body]: {
        translation: moved(body, [0, 0.028 + 0.0015 * (1 - Math.cos(TAU * 2 * phase)), 0]),
        rotation: rotated(body, quat.euler(2.5, 0, 0.6 * Math.sin(TAU * phase))),
      },
    };
    return spin(pose, 9, 9, phase);
  };

  const turns = ['turn.left', 'turn.right'].map((name, index) => {
    const clip = timing(name);
    const side = index === 0 ? 1 : -1;
    clip.fn = (t) => {
      const phase = t / clip.length;
      const pose = {
        [body]: {
          translation: moved(body, [0, 0.030 + 0.001 * (1 - Math.cos(TAU * 2 * phase)), 0]),
          rotation: rotated(body, quat.euler(2.0, side * 3.0, side * (3.2 + 0.6 * Math.sin(TAU * phase)))),
        },
      };
      return spin(pose, side > 0 ? 12 : 8, side > 0 ? 8 : 12, phase);
    };
    return clip;
  });

  const follow = timing('follow');
  follow.fn = (t) => {
    const phase = t / follow.length;
    const pose = {
      [body]: {
        translation: moved(body, [0, 0.030 + 0.0015 * (1 - Math.cos(TAU * 2 * phase)), 0]),
        rotation: rotated(body, quat.euler(3.2, 0, 0.8 * Math.sin(TAU * phase))),
      },
      [cowl]: { rotation: turned(cowl, [1, 0, 0], -0.8) },
    };
    return spin(pose, 12, 12, phase);
  };

  const hold = timing('hold');
  hold.fn = () => ({});

  const fold = timing('fold');
  const foldPose = (t) => {
    const w = ease.smooth(t, 0.8, 2.6);
    const e = ease.smoother(t, 0.3, 2.5);
    const pose = { [shell]: { weights: weights(w) } };
    for (const name of parts) {
      const target = extra.fold.parts[name];
      const r = rest(name);
      pose[name] = {
        translation: ease.lerp(r.translation, target.translation, e),
        rotation: quat.slerp(r.rotation, target.rotation, e),
        scale: ease.lerp(r.scale, target.scale, e),
      };
    }
    for (const name of mounts) {
      const target = extra.fold.mounts[name];
      const r = rest(name);
      pose[name] = {
        translation: ease.lerp(r.translation, target.translation, w),
        rotation: quat.slerp(r.rotation, target.rotation, w),
      };
    }
    const rock = e > 0 && e < 1 ? 18 * Math.sin(Math.PI * e) : 0;
    spin(pose, rock / 360, rock / 360, 1);
    return lids(pose, ease.bump(t, 0.05, 0.5));
  };
  fold.fn = foldPose;

  const unfold = timing('unfold');
  unfold.fn = (t) => foldPose(fold.length * (1 - t / unfold.length));

  const hookClip = (name, opening) => {
    const clip = timing(name);
    clip.fn = (t) => {
      const pose = foldPose(fold.length);
      const amount = opening ? ease.smoother(t, 0, clip.length) : 1 - ease.smoother(t, 0, clip.length);
      for (const side of ['L', 'R']) {
        const joint = need(extra.clasp.hooks[side]);
        pose[joint] = { rotation: turned(joint, extra.clasp.hook_axis[side], extra.clasp.open_deg * amount) };
      }
      return pose;
    };
    return clip;
  };
  const clasp = hookClip('clasp', true);
  const unclasp = hookClip('unclasp', false);

  const lap = timing('lap');
  lap.fn = (t) => {
    const phase = t / lap.length;
    const pose = {
      [body]: {
        translation: moved(body, [0, 0.032 + 0.0015 * (1 - Math.cos(TAU * 3 * phase)), 0]),
        rotation: rotated(body, quat.euler(3.0, 0, 1.2 * Math.sin(TAU * 2 * phase))),
      },
    };
    return spin(pose, 15, 15, phase);
  };

  const happy = timing('happy');
  happy.fn = (t) => {
    const phase = t / happy.length;
    const pose = {
      [body]: {
        translation: moved(body, [0, 0.022 + 0.010 * (1 - Math.cos(TAU * 2 * phase)), 0]),
        rotation: rotated(body, quat.euler(1.5, 2 * Math.sin(TAU * phase), 3 * Math.sin(TAU * 2 * phase))),
      },
      [cowl]: { rotation: turned(cowl, [0, 0, 1], -2 * Math.sin(TAU * 2 * phase)) },
    };
    spin(pose, 12, 12, phase);
    return lids(pose, 0.18 + 0.12 * (1 - Math.cos(TAU * phase)));
  };

  const fly = timing('fly');
  fly.fn = (t) => {
    const phase = t / fly.length;
    const rise = ease.smoother(t, 0.15, 1.10);
    const land = 1 - ease.smoother(t, 2.80, 3.95);
    const envelope = Math.min(rise, land);
    const hovering = ease.smooth(t, 0.85, 1.2) * (1 - ease.smooth(t, 2.60, 3.0));
    const lift = 0.156 * envelope + 0.004 * Math.sin(TAU * 3 * phase) * hovering;
    const pose = {
      [body]: {
        translation: moved(body, [0, lift, 0]),
        rotation: rotated(body, quat.euler(1.5 * envelope, 0, 0.7 * Math.sin(TAU * 2 * phase) * hovering)),
      },
    };
    return spin(pose, 30, 30, phase);
  };

  const blink = timing('blink');
  blink.fn = (t) => lids({}, ease.bump(t, 0.03, 0.37));

  return {
    noKeys: [root, eyes[0].joint, eyes[1].joint],
    clips: [idle, drive, ...turns, follow, hold, fold, unfold, clasp, unclasp, lap, happy, fly, blink],
  };
}
