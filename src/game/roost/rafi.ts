// Rafi at the roost: his stand-in file (art/3d/standins/rafi, the faces-and-feet job's: feet, arm and the chalk station
// fixed; his eyes are painted on and his mouth doesn't move: the face method isn't built yet, and Copy A's notes say so),
// standing at his chalk station beside the board, taking the chalk when a count starts, chalking one mark as each
// Gearling lands (chalk_mark_NN, about 1.2 s, off the slate within 0.83 s), putting it back after, cheering at the bell
// of ten. His tally marks are drawn where his chalk goes: each mark's stroke is read from its own clip at load (the chalk
// tip at the stroke's touch and lift), so mark NN is always where his hand drew it, whether drawn live or shown at once
// after a reload. The number under the tally is the machine's (machine.ts), changed as his chalk lifts, so the marks and
// the number never disagree.
import { Entity, Vec3, type ContainerResource } from 'playcanvas';
import { ClipPlayer, tracksOf } from '../../actors/clips.ts';
import { chalkFacts, heldAt, strokeAt, type ChalkClipFacts } from '../../actors/rafi/chalk-facts.ts';
import { ChalkStick } from '../../actors/rafi/chalk-stick.ts';
import type { V3 } from './moves.ts';
import { plainMaterial } from './scene.ts';

/** His chalk station in the roost's frame (art/3d/standins/README.md: the board at (3.6, 0, 0.2) turned -15 degrees). */
export const STATION: { pos: V3; turn: number } = { pos: [3.769, 0, 0.477], turn: -150 };

export interface Rafi {
    readonly entity: Entity;
    readonly materials: ReturnType<typeof plainMaterial>[];
    /** The tally as it should end up: marks on the board (0 to 10). Marks going up are chalked one at a time. */
    setMarks(n: number, now: number, live: boolean): void;
    /** Holds the chalk ready (a count is on), or puts it away. */
    ready(on: boolean, now: number): void;
    cheer(now: number): void;
    greet(now: number): void;
    /** Turn toward a point while talking (null: back to his station's turn). */
    face(p: V3 | null): void;
    /** One frame. onLift: a mark is finished (the number changes with it). onTouch: the chalk meets the slate. */
    update(now: number, dt: number): void;
    marksDrawn(): number;
    onStroke(listener: (e: { mark: number; at: 'touch' | 'lift' }) => void): void;
    head(): V3;
}

interface GltfLike { animations?: Array<{ name?: string; extras?: Record<string, unknown> }> }

export function makeRafi(container: ContainerResource, stickContainer: ContainerResource, parent: Entity, boardEntity: Entity): Rafi {
    const entity = new Entity('rafi');
    entity.setLocalPosition(STATION.pos[0], STATION.pos[1], STATION.pos[2]);
    entity.setLocalEulerAngles(0, STATION.turn, 0);
    const model = container.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
    entity.addChild(model);
    parent.addChild(entity);
    const clips = new ClipPlayer(model, tracksOf(container.animations));
    const socket = model.findByName('R_PinchSocket');
    const headNode = model.findByName('Head');
    const gltf = (container as unknown as { data?: { gltf?: GltfLike } }).data?.gltf;
    const facts = new Map<string, ChalkClipFacts>();
    for (const a of gltf?.animations ?? []) if (a.name && a.extras && a.extras['chalk_seconds'] !== undefined) facts.set(a.name, chalkFacts(a.extras));
    const stick = stickContainer.instantiateRenderEntity({ castShadows: true, receiveShadows: false });
    parent.addChild(stick);
    const anyTray = [...facts.values()].find((f) => f.trayM)?.trayM;
    const chalk = socket && anyTray ? new ChalkStick(stick, entity, socket, anyTray) : null;
    if (!chalk) stick.enabled = false;

    // the marks: thin chalk strokes in the board's frame, each read from its clip
    const chalkMat = plainMaterial([0.95, 0.95, 0.92], { emissive: [0.32, 0.32, 0.3] });
    const marksRoot = new Entity('tally');
    boardEntity.addChild(marksRoot);
    const toBoard = boardEntity.getWorldTransform().clone().invert();
    const tip = new Vec3();
    const local = (w: Vec3): V3 => { const v = toBoard.transformPoint(w, new Vec3()); return [v.x, v.y, v.z]; };
    const strokes: Array<{ a: V3; b: V3 } | null> = [];
    const pose = (name: string, t: number): void => { clips.play(name, 0, { from: t, speed: 0, restart: true }); clips.update(0); };
    for (let n = 1; n <= 10; n++) {
        const name = `chalk_mark_${String(n).padStart(2, '0')}`;
        const f = facts.get(name);
        if (!f || !chalk || f.touchS.length === 0) { strokes.push(null); continue; }
        entity.syncHierarchy();
        pose(name, f.touchS[0]!);
        model.syncHierarchy();
        chalk.place(true);
        const a = local(chalk.tip(tip));
        pose(name, f.liftS[f.liftS.length - 1]!);
        model.syncHierarchy();
        chalk.place(true);
        const b = local(chalk.tip(tip));
        strokes.push({ a, b });
    }
    const markEntities: Entity[] = [];
    const drawMark = (n: number, share: number): void => {
        const s = strokes[n - 1];
        if (!s) return;
        let e = markEntities[n - 1];
        if (!e) {
            e = new Entity(`tally.${n}`);
            e.addComponent('render', { type: 'box', material: chalkMat, castShadows: false, receiveShadows: false });
            marksRoot.addChild(e);
            markEntities[n - 1] = e;
        }
        const ax = s.a, bx = [s.a[0] + (s.b[0] - s.a[0]) * share, s.a[1] + (s.b[1] - s.a[1]) * share, s.a[2] + (s.b[2] - s.a[2]) * share];
        const dx = bx[0]! - ax[0], dy = bx[1]! - ax[1];
        const len = Math.hypot(dx, dy);
        e.enabled = len > 0.002;
        e.setLocalPosition((ax[0] + bx[0]!) / 2, (ax[1] + bx[1]!) / 2, Math.max(ax[2], bx[2]!) + 0.0006);
        e.setLocalEulerAngles(0, 0, (Math.atan2(dy, dx) * 180) / Math.PI);
        e.setLocalScale(len + 0.004, 0.0055, 0.0008);
    };
    const hideMark = (n: number): void => { const e = markEntities[n - 1]; if (e) e.enabled = false; };

    let drawn = 0;          // marks fully on the board
    let wanted = 0;         // marks the lesson has
    let holding = false;    // the chalk is out
    let wantReady = false;
    let busy: { name: string; until: number; mark?: number; then: string } | null = null;
    let faceTo: V3 | null = null;
    let turn = STATION.turn;
    const listeners: Array<(e: { mark: number; at: 'touch' | 'lift' }) => void> = [];
    let markStarted = -1;
    let touched = false;

    clips.play('idle', 0, { loop: true });
    const start = (name: string, now: number, loop: boolean, fade = 0.25): void => { clips.play(name, now, { loop, fade, restart: true }); };

    function next(now: number): void {
        if (busy && now < busy.until) return;
        if (busy?.mark) {
            // the mark is finished
            drawMark(busy.mark, 1);
            drawn = busy.mark;
            for (const l of listeners) l({ mark: busy.mark, at: 'lift' });
        }
        busy = null;
        if (wanted < drawn) {
            // the jolt: marks come off (his sleeve; the rub sound is the stage's)
            for (let n = drawn; n > wanted; n--) hideMark(n);
            drawn = wanted;
            for (const l of listeners) l({ mark: drawn, at: 'lift' });
        }
        if (wanted > drawn) {
            if (!holding) { start('chalk_take', now, false, 0.3); busy = { name: 'chalk_take', until: now + clips.length('chalk_take'), then: 'chalk_hold' }; holding = true; return; }
            const n = drawn + 1;
            const name = `chalk_mark_${String(n).padStart(2, '0')}`;
            if (clips.has(name)) {
                start(name, now, false, 0.2);
                busy = { name, until: now + clips.length(name), mark: n, then: 'chalk_hold' };
                markStarted = now;
                touched = false;
                return;
            }
            drawMark(n, 1);
            drawn = n;
            for (const l of listeners) l({ mark: n, at: 'lift' });
            return;
        }
        if (wantReady && !holding) { start('chalk_take', now, false, 0.3); busy = { name: 'chalk_take', until: now + clips.length('chalk_take'), then: 'chalk_hold' }; holding = true; return; }
        if (!wantReady && holding) { start('chalk_put', now, false, 0.2); busy = { name: 'chalk_put', until: now + clips.length('chalk_put'), then: 'idle' }; holding = false; return; }
        const want = holding ? 'chalk_hold' : 'idle';
        if (clips.playing !== want) start(want, now, true, holding ? 0.2 : 0.3);
    }

    return {
        entity,
        materials: [chalkMat],
        setMarks(n, now, live) {
            wanted = Math.max(0, Math.min(10, n));
            if (!live) {
                // shown at once (a reload): every mark drawn, no chalking
                for (let k = 1; k <= 10; k++) { if (k <= wanted) drawMark(k, 1); else hideMark(k); }
                drawn = wanted;
                busy = null;
            }
            void now;
        },
        ready(on) { wantReady = on; },
        cheer(now) {
            if (holding) { holding = false; }
            start('cheer', now, true, 0.3);
            busy = { name: 'cheer', until: now + 3.6, then: 'idle' };
        },
        greet(now) {
            if (busy || holding) return;
            start('greet_01', now, false, 0.3);
            busy = { name: 'greet_01', until: now + clips.length('greet_01'), then: 'idle' };
        },
        face(p) { faceTo = p; },
        update(now, dt) {
            // the live mark grows with his chalk, from its touch to its lift
            if (busy?.mark) {
                const f = facts.get(busy.name);
                const t = clips.playing === busy.name ? clips.at(now) : now - markStarted;
                if (f) {
                    const s = strokeAt(f, t);
                    if (s) {
                        if (!touched) { touched = true; for (const l of listeners) l({ mark: busy.mark, at: 'touch' }); }
                        drawMark(busy.mark, s.share);
                    } else if (t > (f.liftS[f.liftS.length - 1] ?? 0)) drawMark(busy.mark, 1);
                }
            }
            next(now);
            // turning to talk with someone, only while his hands are free
            let want = STATION.turn;
            if (faceTo && !holding && !busy) {
                const p = entity.getPosition();
                const h = (Math.atan2(faceTo[0] - p.x, faceTo[2] - p.z) * 180) / Math.PI;
                want = h - 90;
            }
            let d = ((want - turn + 540) % 360) - 180;
            turn += d * Math.min(1, dt * 3);
            d = 0;
            entity.setLocalEulerAngles(0, turn, 0);
            clips.update(now);
            if (chalk) {
                const name = clips.playing ?? '';
                const f = facts.get(name);
                const held = name === 'chalk_hold' || name.startsWith('chalk_mark_') ? true : f ? heldAt(f, clips.at(now)) : false;
                chalk.place(held);
            }
        },
        marksDrawn: () => drawn,
        onStroke(l) { listeners.push(l); },
        head() { const p = headNode ? headNode.getPosition() : entity.getPosition(); return [p.x, p.y, p.z]; }
    };
}
