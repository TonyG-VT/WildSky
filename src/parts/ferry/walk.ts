import type { Point3 } from '../../core/child-pose.ts';
import { IslandWalk } from '../../game/morning/island-walk.mjs';
import { walkInput } from '../../game/morning/walk-input.ts';
import words from '../../game/morning/lines.json';
import type { Shell } from '../../game/shell.ts';
import { el } from '../../ui/dom.ts';
import { storyPart } from '../card.ts';
import { deckWalk } from './walk-board.mjs';
import ammoScript from '../../../engine-tests/movement/vendor/ammo/ammo.wasm.js?url';
import ammoWasm from '../../../engine-tests/movement/vendor/ammo/ammo.wasm.wasm?url';

type ScreenPoint = { x: number; y: number } | null;
type AmmoFactory = (options: { locateFile: () => string }) => Promise<unknown>;
const STEP = 1 / 60;

// The island loader is private to its visit. Reuse the installed factory if
// present, but keep the ferry heap separate so a restart drops the whole world.
async function physics() {
    const browser = window as Window & { Ammo?: AmmoFactory };
    if (!browser.Ammo) {
        await new Promise<void>((resolve, reject) => {
            const script = document.createElement('script');
            script.onload = () => resolve();
            script.onerror = () => reject(new Error('Ferry physics failed to load'));
            script.src = ammoScript;
            document.head.append(script);
        });
    }
    return browser.Ammo!.call({}, { locateFile: () => ammoWasm });
}

export async function ferryWalk(shell: Shell, container: HTMLElement) {
    const { walk: deck, world, openGate, closeGate, shutBerth } = deckWalk(await physics());
    let walk = deck;
    function ashore(island: IslandWalk | null) {
        walk = island ? {
            child: island.child,
            place: island.place.bind(island),
            step: (dt, sample) => island.step(dt, sample, null)
        } : deck;
    }
    const canvas = shell.stage.device.canvas as HTMLCanvasElement;
    const previousLabel = canvas.getAttribute('aria-label');
    const ui = el('div', 'morning-ui ferry-walk');
    const stick = el('div', 'morning-pad');
    const knob = el('i', 'morning-thumb');
    stick.append(knob);
    const jumpButton = el('button', 'morning-jump');
    jumpButton.type = 'button';
    jumpButton.setAttribute('aria-label', 'Jump');
    jumpButton.innerHTML = `<svg aria-hidden="true" width="36" height="36" viewBox="0 0 36 36" fill="none"
        stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M8 15 18 5l10 10M18 6v18"/><path stroke="#ffda83" d="M7 30h22"/>
    </svg>`;
    ui.append(stick, jumpButton);
    container.append(ui);
    const input = walkInput(canvas, { stick, knob, jump: jumpButton }, () => shell.clock.paused);
    canvas.setAttribute('aria-label', storyPart('ferry').heading);
    const offPause = shell.clock.on('paused', input.reset);
    let hornReady = false;
    let frame = walk.step(0, input.read());
    let remainder = 0;

    function step(dt: number, climbing?: boolean) {
        let looking = false, moving = false, jump = false, interact = false, skip = false, steering = false;
        remainder += dt;
        while (remainder >= STEP - 1e-10) {
            remainder -= STEP;
            const sample = input.read();
            looking ||= !!(sample.held || sample.lookYaw || sample.lookPitch);
            moving ||= !!(sample.walk || sample.stick);
            jump ||= sample.jump;
            steering ||= !!(moving || jump || sample.turn || sample.held || sample.lookYaw || sample.lookPitch);
            skip ||= steering || !!sample.action;
            if (hornReady && sample.action) {
                interact = true;
                sample.action = false;
            }
            // The sheet binds a crate grab to Jump. Send it to the
            // game's existing ledge action while the hands are in reach.
            if (climbing !== undefined && (sample.jump || climbing && (sample.walk > 0 || sample.stick)) &&
                walk.child.findAction()?.kind === 'mantle') {
                sample.action = true;
                sample.jump = false;
            }
            frame = walk.step(STEP, sample);
        }
        const { facing: yaw, velocity, mode } = frame.child;
        return {
            frame, position: frame.drawn, yaw, mode, speed: Math.hypot(velocity[0], velocity[2]),
            looking, moving, jump, interact, skip, steering, eye: frame.camera.pos, aim: frame.camera.look,
        };
    }

    // Only one object receives a press. Both remain usable by key or the touch
    // hand when in reach but just outside the visible picture.
    function horn(point: ScreenPoint, near: boolean, project?: (local: Point3) => ScreenPoint) {
        hornReady = near && frame.child.grounded;
        if (hornReady) {
            input.updateAction([{ id: 'horn', label: 'Give the horn a pull!', point }]);
            return;
        }
        const move = walk.child.findAction();
        input.updateAction(move?.kind === 'mantle'
            ? [{ id: 'mantle', label: words.actions.mantle, point: project?.(move.point) ?? null }]
            : []);
    }

    function destroy() {
        offPause();
        input.close();
        ui.remove();
        if (previousLabel === null) canvas.removeAttribute('aria-label');
        else canvas.setAttribute('aria-label', previousLabel);
    }

    const neutral = { walk:0, turn:0, run:false, jump:false, held:false, lookYaw:0, lookPitch:0, distanceIndex:0 };
    function place(position: Point3, yaw: number, keepInput = false) {
        if (!keepInput) {
            input.reset();
            remainder = 0;
        }
        walk.place(position, yaw, false, keepInput);
        frame = walk.step(0, keepInput ? neutral : input.read());
    }

    return { step, world, openGate, closeGate, shutBerth, ashore, horn, reset: input.reset, place, destroy };
}

export type FerryWalk = Awaited<ReturnType<typeof ferryWalk>>;
export type FerryFrame = ReturnType<FerryWalk['step']>;
