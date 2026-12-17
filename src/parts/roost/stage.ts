// The scene owns its props and performances only. The controller owns the clock,
// prompts and accepted seats. A failed trial can be drawn without changing a save.
import { actor, group, shapes, type Shapes } from '../../game/morning/props.ts';
import { setRoostChime, showRoostState } from '../../game/morning/roost.mjs';
import type { Shell } from '../../game/shell.ts';
import type { Point3 } from '../../core/child-pose.ts';
import { ease, loadCrew, pad, type Miss, type Placement, type Point } from './stage-crew.ts';
import { makeDrawing, paper, plate, pullCord, rope, suffix, temporaryRoost } from './stage-furniture.ts';

export type { Point } from './stage-crew.ts';
export type Stage = Awaited<ReturnType<typeof createStage>>;
type Node = ReturnType<typeof group>;
type Gesture = 'wave' | 'board' | 'point' | 'idle' | 'draw' | 'lend';
type Target = number | 'board' | 'rafi' | 'whistle' | 'rope' | 'drawing' | 'cover' | 'chime' | `bell.${number}` | `pad.${number}`;

// World release 3, checks/03d/lift.json. Rise in mm, travel toward the
// player in mm, pitch in degrees. Keep straight segments between the tested
// poses so the ring goes over the hook without cutting through the tip.
const whistlePath = [
    [0, 0, 0], [7, 0, 0], [8, 6, -12], [12, 13.5, -32], [18, 19, -48],
    [28, 21, -53], [36, 27, -46], [42, 42, -26], [42, 56, 0]
];

// Remove the visit's extra followers while this scene supplies its own. The old
// frame shares some draw calls with the deck, so its stand-in includes planks.
function retire(haven: Node, replaceFrame: boolean) {
    const restore: (() => void)[] = [];
    for (const node of haven.children) {
        // In story walks the workshop never calls chalk() to move the market
        // slate to its stand. Its unpainted top sticks up through the deck.
        const unusedSlate = node.name === 'Market slate' && node.getPosition().lengthSq() < 1e-8;
        if ((unusedSlate || /^Gearling(?: |$)/.test(node.name)) && node.enabled) {
            node.enabled = false;
            restore.push(() => { node.enabled = true; });
        }
    }
    if (replaceFrame) {
        const old = haven.find(n => /^(?:roost[._-](?!yard)|chalk_(?:board|bucket)_|dock_lights_glass_and_cages)/i.test(n.name));
        for (const obj of old) {
            const node = obj as Node;
            const render = node.render;
            if (!render?.enabled) continue;
            if (node.name === 'dock_lights_glass_and_cages') {
                for (const mi of render.meshInstances) {
                    const p = mi.aabb.center;
                    if (mi.visible && Math.abs(p.x - 1.92) < .12 && Math.abs(p.z + .18) < .12) {
                        mi.visible = false;
                        restore.push(() => { mi.visible = true; });
                    }
                }
            } else {
                render.enabled = false;
                restore.push(() => { render.enabled = true; });
            }
        }
    }
    return () => restore.forEach(reset => reset());
}

function createRafi(parent: Node, make: Shapes) {
    const { root, body, legs } = actor(parent, make, 'Rafi', '#b34d33', .74);
    const head = body.findByName('head')!;
    make(body, 'hat', 'sphere', '#ce742e', 0, 1.389, -.011, .438, .218, .41);
    make(body, 'visor', 'sphere', '#b2632d', 0, 1.363, .169, .391, .044, .229);
    make(body, 'brim', 'cylinder', '#6e3c31', 0, 1.372, -.01, .428, .039, .404);
    make(body, 'pocket', 'box', '#a57340', .16, .56, .122, .157, .172, .113);
    make(body, 'chalk', 'capsule', '#fff1c0', .162, .65, .14, .041, .14, .04).setLocalEulerAngles(0, 0, -14);
    const sleeves = body.children.filter(n => n.name === 'sleeve');
    const palms = body.children.filter(n => n.name === 'hand');
    const arms = [-1, 1].map((s, i) => {
        const shoulder = group(body, 'shoulder', s * .235, .928, 0);
        sleeves[i].reparent(shoulder);
        sleeves[i].setLocalPosition(0, -.156, 0);
        sleeves[i].setLocalEulerAngles(0, 0, 0);
        palms[i].reparent(shoulder);
        palms[i].setLocalPosition(0, -.352, 0);
        return shoulder;
    });
    let gesture: Gesture = 'idle', distance = 0, east = false, raising = 0, stride = 0;
    let turn = 18;
    return {
        gesture(g: Gesture) {
            gesture = g;
            if (g === 'board' || g === 'draw' || g === 'lend') east = true;
            else if (g === 'wave' || g === 'point') east = false;
        },
        centre(): Point {
            const {x, y, z} = head.getPosition();
            return [x, y + .2, z];
        },
        draw(dt: number, t: number) {
            const step = Math.sign(+east - distance);
            distance = Math.max(0, Math.min(1, distance + step * dt / 3.6));
            const walking = distance > 0 && distance < 1;
            const across = ease(distance);
            // Walk round the back of the frame, clear of pad picks and the waiting line.
            const x = -2.724 + 5.46 * across;
            const z = .568 - across * .598 - Math.min(1, 5 * Math.min(distance, 1 - distance)) * 1.7;
            const yaw = walking ? step * 90 : gesture === 'board' ? 60 : east ? -18 : 18;
            turn += (yaw - turn) * (1 - Math.exp(-dt * 8));
            root.setLocalEulerAngles(0, turn, 0);
            root.setLocalPosition(x, Math.abs(x) < 2.23 && z > -1.6 ? .116 : .06, z);
            if (walking) stride += dt * 11;
            const gait = walking ? Math.sin(stride) : 0;
            body.setLocalPosition(0, .005 * Math.sin(3 * t) + Math.abs(gait) * .028, 0);
            body.setLocalEulerAngles(gesture === 'draw' ? 6 : 0, 0, gait * 2);
            raising += (+(gesture !== 'idle' && !walking) - raising) * (1 - Math.exp(-dt * 7));
            arms.forEach((arm, i) => {
                const s = i ? 1 : -1;
                legs[i].setLocalEulerAngles(28 * s * gait, 0, 0);
                const wave = gesture === 'wave';
                const point = gesture === 'lend' ? i === 0 : i === 1;
                const lift = raising * (wave || point ? 1 : 0);
                const arc = wave ? 125 + 15 * Math.sin(t * 8 + s) : 68;
                arm.setLocalPosition(s * (.228 + .035 * lift), .91 + .085 * lift, 0);
                arm.setLocalEulerAngles(-14 - 19 * lift - 19 * gait * s, -s * lift * 9, s * (9 + lift * arc));
            });
        }
    };
}

function outlines(parent: Node, make: Shapes) {
    return Array.from({length: 10}, (_, i) => {
        const [x, y, z] = pad(i + 1);
        const line = group(parent, 'chalk.outline.' + suffix(i + 1), x, y + .105, z + .1);
        for (const s of [-1, 1]) {
            make(line, 'edge', 'box', '#f5e3bb', s * .102, 0, 0, .006, .204, .006);
            make(line, 'edge', 'box', '#f5e3bb', 0, s * .102, 0, .204, .006, .006);
        }
        line.enabled = false;
        return line;
    });
}

export async function createStage(shell: Shell, loading?: AbortSignal) {
    const {app, camera, device} = shell.stage;
    const haven = app.root.findByName('Morning in Highwind Haven') as Node ?? app.root;
    const released = haven.findByName('Rafi.roost') as Node | null;
    const root = group(app.root, 'The roost lesson');
    root.enabled = false;
    const make = shapes();
    const cast = await loadCrew(app, root, make, shell.params.tier === 'low').catch(error => {
        root.destroy();
        throw error;
    });
    if (loading?.aborted) {
        for (const friend of cast.friends) friend.dispose();
        root.destroy();
        throw loading.reason;
    }
    const restore = retire(haven, !released);
    const frame = released ?? temporaryRoost(root, make);
    // Only the crawler needs the guide facing out. Once it is safely seated,
    // slide the guide clear of the shelves, turn it edge on and dock it in
    // the gap between seats 9 and 10. The seats and all contacts stay fixed.
    const guide = frame.findByName('climbing.post')!;
    const dock = guide.getLocalPosition().clone(), orientation = guide.getLocalRotation().clone();
    let stow = 0, climbingDone = false;
    function foldGuide(t: number) {
        const out = ease(t * 4), turn = ease((t - .25) * 2), back = ease((t - .75) * 4);
        guide.setLocalPosition(dock.x, dock.y, dock.z + .17 * out - .11 * back);
        guide.setLocalEulerAngles(0, -90 * turn, 0);
    }
    const rafi = createRafi(root, make);
    const sheet = makeDrawing(root, make);
    const cord = pullCord(root, make);
    const ghosts = outlines(root, make);
    const whistle = frame.findByName('whistle')!;
    const rest = whistle.getLocalPosition().clone();
    const grip = rest.clone().set(0, -.06, .0215);
    function liftWhistle(progress: number): Point3 {
        const index = ease(progress) * (whistlePath.length - 1);
        const i = Math.min(whistlePath.length - 2, Math.floor(index));
        const [up, out, pitch] = whistlePath[i].map((a,k) => a + (whistlePath[i+1][k] - a) * (index - i));
        if (!closed) {
            whistle.setLocalPosition(rest.x, rest.y + up / 1000, rest.z + out / 1000);
            whistle.setLocalEulerAngles(pitch, 0, 0);
            const p = whistle.getWorldTransform().transformPoint(grip);
            return [p.x, p.y, p.z];
        }
        return [1.72, .90, .0415];
    }
    setRoostChime(frame, false);
    const bells = cast.friends.map((_, i) => {
        const bell = frame.findByName('bell.' + suffix(i + 1))!;
        return {bell, home: bell.getLocalRotation().clone(), swing: 0};
    });
    const cover = frame.findByName('cover.dropped')!;
    const coverMark = group(root, 'covered.tick', 0, 1.271, .018);
    make(coverMark, 'short', 'box', '#fff5d8', -.06, 0, 0, .034, .14, .01).setLocalEulerAngles(0, 0, 43);
    make(coverMark, 'long', 'box', '#fff5d8', .036, .047, 0, .034, .245, .01).setLocalEulerAngles(0, 0, -35);
    coverMark.enabled = false;
    let time = 0, big = 0, tug = 0, gust = 0, strong = false, closed = false;
    let patted = 0, shuffle = 0;
    let marks: readonly number[] = [], hints = false;
    const seated = new Set([1, 2, 3]);
    function refreshMarks() {
        cast.friends.forEach((friend, i) => {
            friend.mark.enabled = marks.includes(i + 1) && !(cover.enabled && i < 5);
            ghosts[i].enabled = hints && !seated.has(i + 1);
        });
        coverMark.enabled = cover.enabled && marks.includes(0);
    }
    function show(n: number, covered: boolean) {
        if (closed) return;
        // Five stays visible after the hopper parks. Trials retain the accepted tally.
        const chalk = n >= 10 ? 10 : n >= 8 ? 8 : n >= 5 ? 5 : n === 4 || n === 3 ? n : 'blank';
        climbingDone = n >= 4;
        if (!time && climbingDone) foldGuide(stow = 1);
        showRoostState(frame, covered ? 'dropped' : 'open', chalk);
        refreshMarks();
    }
    function tick(dt: number) {
        if (closed) return;
        time += dt;
        if (climbingDone && stow < 1) foldGuide(stow = Math.min(1, stow + dt / 1.1));
        rafi.draw(dt, time);
        gust = Math.max(0, gust - dt);
        const shake = Math.sin(gust * 23) * (strong ? 4.5 : 2.6) * Math.sin(gust * Math.PI);
        shuffle = Math.max(0, shuffle - dt);
        cast.friends.forEach((actor, i) => actor.draw(dt, time, shake +
            (i + 1 === patted ? 5 * Math.sin(shuffle * Math.PI * 4) * shuffle : 0)));
        if (tug) {
            tug = Math.max(0, tug - dt);
            cord.setLocalPosition(rope[0], rope[1] - .11 * Math.sin(Math.PI * tug / .55), rope[2]);
        }
        if (big) {
            big = Math.max(0, big - dt);
            if (!big) setRoostChime(frame, false);
        }
        for (const item of bells) {
            if (!item.swing) continue;
            item.swing = Math.max(0, item.swing - dt);
            item.bell.setLocalRotation(item.home);
            item.bell.rotateLocal(0, 0, item.swing * 20 * Math.sin(item.swing * 4 * Math.PI));
        }
    }
    root.enabled = true;
    show(0, false);
    tick(0);
    const matrix = camera.getWorldTransform().clone(), view = matrix.clone();
    return {
        standins: cast.standins, temporary: !released,
        friend(n: number, state: Placement, yaw = 0, folded = false) {
            const friend = cast.friends[n - 1];
            friend.set(state, yaw, folded);
            if (state === 'seat') seated.add(n);
            else seated.delete(n);
            if (hints) refreshMarks();
        },
        move(n: number, state: Placement, seconds = 1.6, miss?: Miss) {
            if (state === 'seat' && !miss) seated.add(n);
            else seated.delete(n);
            cast.friends[n - 1].move(state, seconds, miss);
            refreshMarks();
        },
        show,
        mark(numbers: readonly number[], outlines = false) {
            marks = numbers;
            hints = outlines;
            refreshMarks();
        },
        bell(n: number) {
            if (closed) return;
            if (n === 0) {
                setRoostChime(frame, true);
                big = .25;
            } else { bells[n - 1].swing = 1; tug = .55; }
        },
        jolt(harder: boolean) { strong = harder; gust = 1; },
        pat(n: number) { patted = n; shuffle = .75; },
        gesture: rafi.gesture,
        drawing(visible: boolean) { sheet.enabled = visible; },
        liftWhistle,
        pipePitch: () => whistle.getLocalEulerAngles().x,
        whistle(visible: boolean) {
            if (!closed) {
                if (visible) liftWhistle(0);
                whistle.enabled = visible;
            }
        },
        point(key: Target): Point {
            if (typeof key === 'number') return key === 0 ? [0, 1.24, -.02] : cast.friends[key - 1].centre;
            switch (key) {
                case 'board': return [4.1, .82, .33];
                case 'rafi': return rafi.centre();
                case 'drawing': return [...paper];
                case 'whistle': return [1.72, .925, .02];
                case 'rope': return [...rope];
                case 'cover': return [0, 1.24, -.02];
                case 'chime': return [1.714, 2.25, -.03];
                default: {
                    const [part, index] = key.split('.');
                    if (part === 'bell') return plate(+index);
                    const [x,y,z] = pad(+index);
                    return [x, y + .1, z + .11];
                }
            }
        },
        project(point: Point3) {
            // Use the live transform. The engine caches worldToScreen until prerender,
            // after the controller has already moved the camera and aligned the buttons.
            const [x, y, z] = point;
            const m = matrix.mul2(camera.camera!.projectionMatrix, view.copy(camera.getWorldTransform()).invert()).data;
            const w = m[3] * x + m[7] * y + m[11] * z + m[15];
            if (w <= 0) return {x: -1, y: -1, visible: false};
            const px = .5 + .5 * (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
            const py = .5 - .5 * (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
            const rect = device.canvas.getBoundingClientRect();
            return {x: rect.left + px * rect.width, y: rect.top + py * rect.height,
                visible: px >= 0 && px <= 1 && py >= 0 && py <= 1};
        },
        tick,
        destroy() {
            if (closed) return;
            closed = true;
            for (const friend of cast.friends) friend.dispose();
            // A normal transition keeps Haven. Quit can already have destroyed
            // it, in which case its chalk, cover and clapper no longer exist.
            if (released?.parent) {
                showRoostState(frame, 'open', 'blank');
                guide.setLocalPosition(dock);
                guide.setLocalRotation(orientation);
                whistle.setLocalPosition(rest);
                whistle.setLocalEulerAngles(0, 0, 0);
                whistle.enabled = true;
                setRoostChime(frame, false);
                for (const item of bells) item.bell.setLocalRotation(item.home);
            }
            if (haven.parent || haven === app.root) restore();
            root.destroy();
        },
    };
}
