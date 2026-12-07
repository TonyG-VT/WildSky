// The roost's controls (the direction, section 6, as its recommendations say):
// - Keyboard: arrow keys or W, A, S, D to walk (the way the camera looks), Shift to run, Space to jump, E for Tassel,
//   Tab to move the ring of light from one thing to tap to the next, Enter to tap it. (Esc is the shell's menu.)
// - Mouse: click the ground to walk there, the trellis to climb it, the barrel to push it, a Gearling, the board,
//   a bell or the pull to tap it; drag to turn the camera (a click without a drag still walks).
// - Touch: the same taps, plus two big buttons: jump at the bottom right, Tassel at the bottom left (the menu's is the
//   shell's, at the top right). A finger drag turns the camera but is never needed.
// - Controller: left stick to walk (all the way to run), right stick to turn the camera, the bottom button to jump or
//   tap the ring's thing, the right button for Tassel.
import { Vec3, type Entity } from 'playcanvas';
import type { V3 } from './moves.ts';

const KEYS: Readonly<Record<string, [number, number]>> = {
    KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0]
};

export interface Controls {
    /** A walk direction in world axes (turned by the camera), or null to stop; undefined: no change this step. */
    keys?: V3 | null;
    run: boolean;
    jump: boolean;
}

export interface RoostInput {
    controls(camera: Entity): Controls;
    drag(): { dragYaw?: number; dragPitch?: number };
    walking(): boolean;
    tasselPressed(): void;
    ring(): string | null;
}

export interface InputOptions {
    canvas: HTMLCanvasElement;
    active(): boolean;
    camera: Entity;
    tap(x: number, y: number): boolean;
    tassel(): void;
    touchables(): Array<{ id: string; at: V3 }>;
    press(id: string): void;
}

export function makeInput(o: InputOptions): RoostInput {
    const down = new Set<string>();
    let jumpNext = false;
    let dragYaw = 0, dragPitch = 0;
    let press: { x: number; y: number; lastX: number; lastY: number; moved: boolean } | null = null;
    let ringIndex = -1;
    let ringId: string | null = null;
    let padWalk: [number, number] | null = null;
    let padRun = false;
    let padPrev: boolean[] = [];

    // ---------- the ring of light: which thing Enter (or the controller's bottom button) taps
    const ringEl = document.createElement('div');
    Object.assign(ringEl.style, { position: 'fixed', width: '74px', height: '74px', marginLeft: '-37px', marginTop: '-37px', borderRadius: '50%', border: '4px solid rgba(255,226,140,0.95)', boxShadow: '0 0 18px rgba(255,214,110,0.9)', pointerEvents: 'none', zIndex: '20', display: 'none' });
    ringEl.className = 'aw-roost-ring';
    document.body.appendChild(ringEl);
    const moveRing = (step: number): void => {
        const list = o.touchables();
        if (!list.length) { ringId = null; ringEl.style.display = 'none'; return; }
        ringIndex = (Math.max(-1, ringIndex) + step + list.length) % list.length;
        ringId = list[ringIndex]!.id;
    };

    // ---------- the big buttons for touch
    const makeButton = (label: string, side: 'left' | 'right', svg: string, act: () => void): HTMLButtonElement => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `aw-roost-button aw-roost-button-${side}`;
        b.setAttribute('aria-label', label);
        b.innerHTML = `<svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true">${svg}</svg>`;
        Object.assign(b.style, { position: 'fixed', bottom: '22px', [side]: '22px', width: '96px', height: '96px', borderRadius: '50%', border: '3px solid rgba(255,255,255,0.85)', background: 'rgba(30,40,55,0.45)', color: '#fff8e6', zIndex: '15', display: 'none', touchAction: 'none' });
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (o.active()) act(); });
        document.body.appendChild(b);
        return b;
    };
    const LINE = 'fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"';
    const jumpBtn = makeButton('Jump', 'right', `<path ${LINE} d="M14 30l10-12 10 12M24 18v20"/>`, () => { jumpNext = true; });
    const tasselBtn = makeButton('Tassel', 'left', `<circle cx="24" cy="18" r="9" fill="currentColor"/><path ${LINE} d="M24 27c0 6-6 8-4 14"/>`, () => o.tassel());
    let touchSeen = false;
    const showButtons = (): void => {
        const on = touchSeen && o.active();
        jumpBtn.style.display = on ? 'block' : 'none';
        tasselBtn.style.display = on ? 'block' : 'none';
    };

    window.addEventListener('keydown', (e) => {
        if (!o.active() || e.ctrlKey || e.metaKey || e.altKey) return;
        if (KEYS[e.code] || e.code === 'Space' || e.code === 'Tab') e.preventDefault();
        down.add(e.code);
        if (e.repeat) return;
        if (e.code === 'Space') jumpNext = true;
        if (e.code === 'KeyE') o.tassel();
        if (e.code === 'Tab') moveRing(e.shiftKey ? -1 : 1);
        if (e.code === 'Enter' && ringId) o.press(ringId);
    });
    window.addEventListener('keyup', (e) => down.delete(e.code));
    window.addEventListener('blur', () => down.clear());

    o.canvas.addEventListener('pointerdown', (e) => {
        if (!o.active()) return;
        if (e.pointerType === 'touch') { touchSeen = true; showButtons(); }
        press = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false };
        try { o.canvas.setPointerCapture(e.pointerId); } catch { /* not captured */ }
    });
    o.canvas.addEventListener('pointermove', (e) => {
        if (!press) return;
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) >= 12) press.moved = true;
        if (press.moved) { dragYaw -= (e.clientX - press.lastX) * 0.25; dragPitch += (e.clientY - press.lastY) * 0.15; }
        press.lastX = e.clientX; press.lastY = e.clientY;
    });
    o.canvas.addEventListener('pointerup', (e) => {
        if (press && !press.moved && o.active()) o.tap(e.clientX, e.clientY);
        press = null;
    });

    function pad(): void {
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        const gp = [...pads].find((p) => p && p.connected) ?? null;
        if (!gp) { padWalk = null; return; }
        const ax = (i: number): number => { const v = gp.axes[i] ?? 0; return Math.abs(v) < 0.18 ? 0 : v; };
        const lx = ax(0), ly = ax(1), rx = ax(2), ry = ax(3);
        const m = Math.hypot(lx, ly);
        padWalk = m > 0 ? [lx, -ly] : null;
        padRun = m > 0.92;
        dragYaw -= rx * 2.4;
        dragPitch += ry * 1.5;
        const btn = (i: number): boolean => !!gp.buttons[i]?.pressed;
        const edge = (i: number): boolean => btn(i) && !padPrev[i];
        if (edge(0)) { if (ringId) o.press(ringId); else jumpNext = true; }
        if (edge(1)) o.tassel();
        if (edge(5)) moveRing(1);
        if (edge(4)) moveRing(-1);
        padPrev = gp.buttons.map((b) => b.pressed);
    }

    let wasWalking = false;
    return {
        controls(camera) {
            pad();
            showButtons();
            let x = 0, z = 0;
            for (const k of down) { const v = KEYS[k]; if (v) { x += v[0]; z += v[1]; } }
            if (padWalk) { x += padWalk[0]; z += padWalk[1]; }
            const run = down.has('ShiftLeft') || down.has('ShiftRight') || padRun;
            const jump = jumpNext;
            jumpNext = false;
            const out: Controls = { run, jump };
            if (x || z) {
                // the camera's forward, flattened: keys walk the way the camera looks
                const f = camera.forward;
                const fl = Math.hypot(f.x, f.z) || 1;
                const fx = f.x / fl, fz = f.z / fl;
                const rx = -fz, rz = fx;
                out.keys = [fx * z + rx * x, 0, fz * z + rz * x];
                wasWalking = true;
            } else if (wasWalking) { out.keys = null; wasWalking = false; }
            // the ring stays on its thing while it can be tapped
            if (ringId) {
                const list = o.touchables();
                const t = list.find((q) => q.id === ringId);
                if (!t) { ringId = null; ringEl.style.display = 'none'; }
                else {
                    const s = o.camera.camera!.worldToScreen(new Vec3(t.at[0], t.at[1], t.at[2]));
                    ringEl.style.display = s.z > 0 ? 'block' : 'none';
                    ringEl.style.left = `${s.x}px`;
                    ringEl.style.top = `${s.y}px`;
                }
            }
            return out;
        },
        drag() {
            const d = { dragYaw, dragPitch };
            dragYaw = 0; dragPitch = 0;
            return d;
        },
        walking: () => wasWalking,
        tasselPressed: () => o.tassel(),
        ring: () => ringId
    };
}
