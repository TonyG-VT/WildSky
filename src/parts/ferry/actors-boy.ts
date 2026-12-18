import {
    Mesh, Quat, VertexBuffer,
    type AnimTrack, type Asset, type ContainerResource, type Entity, type MeshInstance, type RenderComponent,
} from 'playcanvas';
import { inPlaceClip, jumpActing, JUMP_CYCLE_SECONDS, landingBlend } from '../../game/morning/child-clip.ts';
import { footFloor } from '../../game/morning/foot-placement.ts';
import { groundGait, travelFacing } from '../../game/morning/ground-gait.ts';
import type { MorningWorld } from '../../game/morning/island-world.mjs';
import { meshPositions } from '../../game/morning/mesh-positions.ts';
import { group, type Shapes } from '../../game/morning/props.ts';
import { footDown, movementState, noteBoy } from '../../game/morning/movement-report.ts';
import { soleContact } from '../../game/morning/sole-contact.ts';
import { footstepCue } from '../../game/morning/sounds.ts';
import type { Shell } from '../../game/shell.ts';
import type { ActorFrame } from './actors.ts';

// aw-skywright 1.0.0 has one skinned mesh, from the soles (0) to the hair
// (1.25 m) in its bind pose. Exclude every triangle above the scarf seam
// from this instance. Even a camera inside the smooth head sees no old face.
// Never edit the cached model that the island will also load.
function belowScarf(instance: MeshInstance) {
    const source = instance.mesh!;
    const positions = meshPositions(source);
    const triangles: number[] = [];
    const keep: number[] = [];
    source.getIndices(triangles);
    for (let i = 0; i < triangles.length; i += 3) {
        const a = triangles[i], b = triangles[i + 1], c = triangles[i + 2];
        if (Math.max(positions[3 * a + 1], positions[3 * b + 1], positions[3 * c + 1]) < 1.0)
            keep.push(a, b, c);
    }
    if (!keep.length || keep.length === triangles.length) throw new Error('Unexpected Skywright mesh at the neck');
    const vb = source.vertexBuffer;
    const copy = new Mesh(vb.device);
    copy.vertexBuffer = new VertexBuffer(vb.device, vb.format, vb.numVertices, { data: vb.storage });
    copy.skin = source.skin;
    copy.setIndices(keep);
    copy.update();
    instance.mesh = copy;
}

export function createBoy(shell: Shell, parent: Entity, make: Shapes, model: ContainerResource, world: MorningWorld) {
    const boy = group(parent, 'Skywright');
    const body = model.instantiateRenderEntity();
    boy.addChild(body);
    body.setLocalEulerAngles(0, -90, 0);
    const meshes = (body.findComponents('render') as RenderComponent[]).flatMap(r => r.meshInstances);
    meshes.forEach(belowScarf);
    const rig = body.findByName('BoneRoot')!;
    const head = body.findByName('Head') as Entity;
    const scale = head.getWorldTransform().getScale().x;
    const smooth = make(head, 'Plain head', 'sphere', '#db986d', 0, 0, 0, 0.31 / scale, 0.34 / scale, 0.30 / scale);
    smooth.setPosition(0, 1.096, 0);
    smooth.setRotation(Quat.IDENTITY);
    const collar = make(head, 'Scarf fold', 'sphere', '#cc632d', 0, 0, 0, 0.272 / scale, 0.106 / scale, 0.252 / scale);
    collar.setPosition(0, 0.978, -0.012);
    collar.setRotation(Quat.IDENTITY);

    // Same gait, support windows, jump cycle and stair clips as the island walk.
    const hipParent = body.findByName('Hip')!.parent!.getWorldTransform().data;
    const up = [hipParent[1], hipParent[5], hipParent[9]];
    body.addComponent('anim', { activate: true });
    const anim = body.anim!;
    for (const asset of (model as unknown as { animations: Asset[] }).animations) {
        const track = asset.resource as AnimTrack;
        const name = track.name;
        if (!['walk', 'run', 'jump', 'idle', 'mantle', 'climb_up', 'climb_down'].includes(name)) continue;
        const clip = inPlaceClip(track, name === 'jump' ? up : undefined);
        anim.assignAnimation(name, clip, undefined, 1, name !== 'jump');
        if (name === 'idle') anim.assignAnimation('turn_step', clip);
        if (name === 'walk' || name === 'run') {
            anim.assignAnimation(name + '_back', clip, undefined, -1);
            const stairs = inPlaceClip(track, up);
            anim.assignAnimation('stairs_' + name, stairs);
            anim.assignAnimation('stairs_' + name + '_back', stairs, undefined, -1);
        }
    }
    anim.playing = false;
    const feet = ['L_Foot', 'R_Foot'].map(name => body.findByName(name)!);
    const soles = soleContact(rig, feet, meshes);
    const jump = jumpActing(rig);
    const gait = groundGait({ walk: soles.measure(anim, 'walk'), run: soles.measure(anim, 'run') });
    const floor = footFloor(world);
    const land = landingBlend(rig);
    const face = travelFacing();
    let playing = 'idle';
    let planted = [true, true];
    const footAnchor: ({ x: number; z: number } | null)[] = [null, null];
    anim.baseLayer!.transition(playing, 0);
    shell.hook('movement', { state: movementState });

    function pose({ dt, frame, position, gust }: ActorFrame) {
        const yaw = face(dt, frame.child, !!frame.touchMoving);
        const child = { ...frame.child, facing: yaw };
        soles.restore();
        // The shared foot solver uses world-space bones and probes. Temporarily
        // pose in the walker's coordinate system, then display on the ship.
        boy.setPosition(...position);
        boy.setEulerAngles(0, yaw, 0);
        const work = gait.step(dt, child, frame.touchMoving);
        const { clip, time } = work;
        const travel = child.grounded && /walk|run/.test(clip);
        const landing = playing === 'jump' && child.grounded && !child.jumping;
        const takeoff = playing !== 'jump' && clip === 'jump';
        const leftDown = planted[0];
        if (playing !== clip) {
            if (playing === 'jump') land.start();
            anim.baseLayer!.transition(clip, playing === 'jump' ? 0 : clip === 'idle' ? 0.15 : 0.12);
            playing = clip;
        }
        if (time !== undefined) anim.baseLayer!.activeStateCurrentTime = time + (work.back ? dt : -dt);
        if (clip === 'jump' && frame.jumpPhase !== undefined)
            anim.baseLayer!.activeStateCurrentTime = Math.max(0, JUMP_CYCLE_SECONDS * frame.jumpPhase - dt);
        anim.update(dt);
        land.apply(dt);
        const motion = jump(dt, yaw, position[1], frame.jumpPhase, Math.hypot(child.velocity[0], child.velocity[2]),
            child.grounded, takeoff, landing, leftDown);
        if (motion.loading) work.planted = [...planted];
        if (motion.y !== position[1]) boy.setPosition(position[0], motion.y, position[2]);
        const step = soles.apply(dt, clip, motion.y, frame.jumpPhase, child.grounded || motion.loading ? floor : undefined,
            child, work, motion.depth);
        planted = [...work.planted];
        const slides = feet.map((foot, i) => {
            const at = foot.getPosition();
            if (!work.planted[i]) {
                footAnchor[i] = null;
                return 0;
            }
            const mark = footAnchor[i] ??= { x: at.x, z: at.z };
            return Math.hypot(at.x - mark.x, at.z - mark.z);
        });
        const reading = work.planted.map((down, i) => ({ down, slideM: slides[i] ?? 0 }));
        noteBoy({
            id: 'Skywright', clip, rate: work.rate, footDown: footDown(reading), feet: reading,
        }, {
            standsOn: child.standsOn ?? null,
            blocked: child.blocked ?? null,
            purposefulAir: !!child.purposefulAir,
            rescue: child.rescue ?? null,
        });
        // Both the ferry and island have a rig. Only the drawing on
        // screen can step. The two boots landing from a jump share one cue.
        if (boy.enabled && (landing || (travel && step))) {
            const cue = footstepCue(clip, child.surface, {
                blocked: !!child.blocked, coasting: !!child.coasting, landing,
            });
            if (cue) void shell.cues.play(cue);
        }
        // Small recovery around the feet after the knot hits.
        const impact = (gust ?? -1) - 1.2;
        const recoil = impact >= 0 && impact < 0.7 ? Math.sin(impact * 9) * Math.exp(-impact * 5) : 0;
        boy.setLocalPosition(position[0], motion.y, position[2]);
        boy.setLocalEulerAngles(-11 * recoil, yaw, 5 * recoil);
    }
    return { boy, pose };
}
