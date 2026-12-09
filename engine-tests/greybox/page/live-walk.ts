// Opt-in player input for the same fixed-step simulation and follow camera as the recorded walks.
import type { Entity } from 'playcanvas';
import type { StartedStage } from '../../../src/stage/stage.ts';
import type { Grass } from '../../../src/world/grass/index.ts';
import type { FerryDisplay } from './ferry-display.ts';
import { GreySim, STEP } from '../src/world.mjs';
import { FollowCamera } from '../../movement/src/camera.mjs';

const movementKeys = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','Space']);

export function startLiveWalk(stage: StartedStage, sim: InstanceType<typeof GreySim>, child: Entity, barrel: Entity,
    ferry: FerryDisplay, grass: Grass | null, canvas: HTMLCanvasElement, spawn: { pos: number[]; yaw: number }) {
    const body = sim.barrel;
    if (!body) throw new Error('The dock barrel has no body');
    const panel = document.getElementById('walk-controls')!;
    const stick = document.getElementById('walk-stick')!;
    const knob = document.getElementById('walk-knob')!;
    const jumpButton = document.getElementById('walk-jump')!;
    const returnButton = document.getElementById('walk-return')!;
    const keys = new Set<string>();
    const events = new AbortController();
    const on = { signal: events.signal };
    let stickPointer: number | null = null, viewPointer: number | null = null;
    let sx = 0, sy = 0, lastX = 0, lastY = 0, dragYaw = 0, dragPitch = 0;
    let pendingJump = false, remainder = 0;
    let camera = new FollowCamera(sim.w);
    const pusher = grass?.pusher({radius: 0.55, lead: true});
    const cam = stage.camera;

    function resetInputs(): void {
        keys.clear();
        sx = sy = dragYaw = dragPitch = 0;
        stickPointer = viewPointer = null;
        pendingJump = false;
        knob.style.transform = '';
    }
    function render(dt: number): void {
        const drawTime = sim.t - STEP + remainder;
        const d = sim.drawnPose(drawTime);
        // Draw the same ride-frame time as the child, including interpolation between physics steps.
        ferry.setPose(drawTime >= sim.motion.arriveAt ? sim.ferryFrame.pose : sim.ferryFrame.poseAt(drawTime));
        ferry.setState(sim.gateOpen);
        child.setPosition(d.pos[0], d.pos[1], d.pos[2]);
        barrel.setPosition(body!.pos[0], body!.pos[1], body!.pos[2]);
        child.setEulerAngles(0, d.yaw, 0);
        pusher?.move(d.pos[0], d.pos[2], 0);
        const moving = Math.hypot(sim.ch.vel[0], sim.ch.vel[2]) > 0.15;
        const follow = camera.update(dt, { pos: d.camPos, yaw: d.yaw, moving, frame: sim.ch.frame,
            framePose: d.framePose }, { dragYaw, dragPitch });
        dragYaw = dragPitch = 0;
        cam.setPosition(follow.pos[0], follow.pos[1], follow.pos[2]);
        cam.lookAt(follow.look[0], follow.look[1], follow.look[2]);
        cam.camera!.fov = follow.fov;
    }
    function reset(): void {
        resetInputs();
        sim.place(spawn);
        camera = new FollowCamera(sim.w);
        remainder = 0;
        render(STEP);
    }

    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Explore Highwind Haven');
    canvas.setAttribute('aria-describedby','walk-help');
    canvas.classList.add('live-walk');
    panel.hidden = false;
    window.addEventListener('keydown', ev => {
        if (!movementKeys.has(ev.code) || ev.metaKey || ev.ctrlKey || ev.altKey) return;
        if (ev.target instanceof HTMLButtonElement && ev.code === 'Space') return;
        ev.preventDefault();
        if (ev.code === 'Space' && !ev.repeat) pendingJump = true;
        keys.add(ev.code);
    }, on);
    window.addEventListener('keyup', ev => { keys.delete(ev.code); }, on);
    window.addEventListener('blur', resetInputs, on);
    document.addEventListener('visibilitychange', () => { if (document.hidden) resetInputs(); }, on);

    canvas.addEventListener('pointerdown', ev => {
        if (ev.button !== 0 || viewPointer !== null) return;
        canvas.focus({preventScroll:true});
        viewPointer = ev.pointerId;
        lastX = ev.clientX;
        lastY = ev.clientY;
        canvas.setPointerCapture(ev.pointerId);
    }, on);
    canvas.addEventListener('pointermove', ev => {
        if (viewPointer !== ev.pointerId) return;
        dragYaw += (ev.clientX-lastX)*0.22;
        dragPitch += (ev.clientY-lastY)*0.16;
        lastX = ev.clientX;
        lastY = ev.clientY;
    }, on);
    canvas.addEventListener('lostpointercapture', () => { viewPointer = null; }, on);

    function moveStick(ev: PointerEvent): void {
        const box = stick.getBoundingClientRect(), radius = box.width * 0.35;
        sx = (ev.clientX-box.left-box.width/2)/radius;
        sy = (box.top+box.height/2-ev.clientY)/radius;
        const divisor = Math.max(1, Math.hypot(sx,sy));
        sx /= divisor;
        sy /= divisor;
        knob.style.transform = 'translate('+sx*radius+'px,'+(-sy*radius)+'px)';
    }
    stick.addEventListener('pointerdown', ev => {
        if (stickPointer !== null) return;
        ev.preventDefault();
        stickPointer = ev.pointerId;
        stick.setPointerCapture(ev.pointerId);
        moveStick(ev);
    }, on);
    stick.addEventListener('pointermove', ev => { if (stickPointer === ev.pointerId) moveStick(ev); }, on);
    stick.addEventListener('lostpointercapture', () => {
        stickPointer = null;
        sx = sy = 0;
        knob.style.transform = '';
    }, on);
    jumpButton.addEventListener('pointerdown', ev => { ev.preventDefault(); pendingJump = true; }, on);
    jumpButton.addEventListener('click', ev => { if (ev.detail === 0) pendingJump = true; }, on);
    returnButton.addEventListener('click', () => { reset(); canvas.focus({preventScroll:true}); }, on);

    function tick(elapsed: number): void {
        const dt = Math.min(0.1, Math.max(0,elapsed));
        remainder += dt;
        const x = sx + Number(keys.has('KeyD')||keys.has('ArrowRight')) - Number(keys.has('KeyA')||keys.has('ArrowLeft'));
        const y = sy + Number(keys.has('KeyW')||keys.has('ArrowUp')) - Number(keys.has('KeyS')||keys.has('ArrowDown'));
        const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(sx,sy)>0.9 ? 3.5 : 1.8;
        const scale = speed / Math.max(1,Math.hypot(x,y));
        const forward = cam.forward, length = Math.hypot(forward.x, forward.z) || 1;
        const fx = forward.x/length, fz = forward.z/length;
        const wish = [(fx*y-fz*x)*scale, (fz*y+fx*x)*scale];
        while (remainder >= STEP) {
            sim.step({wish, jump: pendingJump, climb: Math.sign(y), release: pendingJump && ['climb','push'].includes(sim.ch.mode)});
            pendingJump = false;
            remainder -= STEP;
        }
        if (sim.ch.pos[1] < -24) reset();
        else render(Math.max(0.001,dt));
    }
    reset();
    stage.app.on('update',tick);
    stage.app.once('destroy', () => {
        events.abort();
        pusher?.remove();
        stage.app.off('update',tick);
    });
    return () => ({ position: [...sim.ch.pos], yaw: sim.ch.yaw, mode: sim.ch.mode, grounded: sim.ch.grounded });
}
