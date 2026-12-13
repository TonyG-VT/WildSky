export const DRAG_THRESHOLD = 8;
type Point = { x: number; y: number };
export interface UseTarget {
    id: string;
    label: string;
    // Null keeps a lesson's handle registered but out of play until it comes into reach and view.
    point: Point | null;
    corners?: Point[];
    adjust?: (event: PointerEvent) => void;
    // A movement offer has no lesson callback. It goes to the physics step even
    // if the camera is looking away or the test course has no world overlay.
    act?: () => void;
}

function inside(point: Point, corners: Point[]) {
    // A door or ladder is a projected quad. Accept the whole face, including its edges.
    let positive = false, negative = false;
    for (let i = 0; i < corners.length; ++i) {
        const a = corners[i], b = corners[(i + 1) % corners.length];
        const side = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
        positive ||= side > 0;
        negative ||= side < 0;
    }
    return positive !== negative;
}

// All ways of using a thing resolve to one live target. Only the movement controller
// consumes a press on the next physics step. Lesson actions keep their existing timing.
export function actionButton(jump: HTMLElement, signal: AbortSignal, paused: () => boolean, canvas: HTMLCanvasElement) {
    const touch = matchMedia('(any-pointer: coarse)');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'morning-action';
    button.hidden = true;
    button.innerHTML = `<svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32">
        <path fill="currentColor" d="M9 17V8a2 2 0 0 1 4 0v7a.65.65 0 0 0 1.3 0V5a2 2 0 0 1 4 0v10a.65.65 0 0 0 1.3 0V7a2 2 0 0 1 4 0v9a.65.65 0 0 0 1.3 0v-5a2 2 0 0 1 4 0v8c0 6-4.1 10.5-10.3 10.5-4.8 0-7.4-1.8-10.1-5.3L3 17a2.25 2.25 0 0 1 3.4-2.9Z"/>
        <path fill="#ffda83" d="M5 1l1.2 3.1L9.3 5.3 6.2 6.5 5 9.6 3.8 6.5.7 5.3l3.1-1.2Z"/>
    </svg>`;
    const key = document.createElement('kbd');
    key.className = 'morning-key';
    key.setAttribute('aria-hidden', 'true');
    key.hidden = true;
    jump.before(button, key);
    const handles = new Map<string, HTMLButtonElement>();
    let targets: UseTarget[] = [];
    let selected: UseTarget | undefined;
    let mouse: Point | null = null;
    let press: { pointer: number; at: Point; id: string } | null = null;
    let pending = false;
    const on = { signal };
    function pick(at: Point) {
        let best: UseTarget | undefined, distance = Infinity;
        for (const target of targets) {
            if (!target.point) continue;
            const dx = at.x - target.point.x, dy = at.y - target.point.y;
            const d = dx * dx + dy * dy;
            if (d >= distance) continue;
            if (Math.max(Math.abs(dx), Math.abs(dy)) > 39 && !(target.corners && inside(at, target.corners))) continue;
            best = target;
            distance = d;
        }
        return best;
    }
    function paint() {
        const hovered = mouse && !press ? pick(mouse) : undefined;
        const focused = targets.find(t => t.point && handles.get(t.id) === document.activeElement);
        const available = !paused() && targets.some(t => t.point || !t.act);
        // Aim at a specific handle with the mouse or Tab. Otherwise prefer the movement
        // immediately in front of the child, then the handle closest to the centre of view.
        selected = available ? hovered ?? focused ?? targets.find(t => !t.act) : undefined;
        if (available && !selected) {
            let distance = Infinity;
            for (const t of targets) {
                if (!t.point) continue;
                const d = Math.hypot(t.point.x - innerWidth / 2, t.point.y - innerHeight / 2);
                if (d < distance) { selected = t; distance = d; }
            }
        }
        for (const [id, el] of handles) {
            el.toggleAttribute('data-hover', hovered?.id === id);
            el.toggleAttribute('data-selected', selected?.id === id);
        }
        const cursor = hovered ? 'pointer' : '';
        if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
        const showHand = !!selected && touch.matches;
        if (button.hidden === showHand) button.hidden = !showHand;
        if (showHand && selected) {
            if (button.dataset.act !== selected.id) button.dataset.act = selected.id;
            if (button.ariaLabel !== selected.label) button.setAttribute('aria-label', selected.label);
        }
        const showKey = !!selected?.point && !touch.matches;
        if (key.hidden === showKey) key.hidden = !showKey;
        if (showKey && selected?.point) {
            if (key.textContent !== 'E') key.textContent = 'E';
            if (key.dataset.for !== selected.id) key.dataset.for = selected.id;
            key.style.left = selected.point.x + 'px';
            key.style.top = selected.point.y + 'px';
        } else if (key.textContent) key.textContent = '';
    }
    function use(target?: UseTarget) {
        if (paused() || !target) return;
        if (!target.act) pending = true;
        else if (target.point) target.act();
    }
    function update(next: UseTarget[]) {
        targets = next;
        for (const [id, el] of handles) {
            if (next.some(t => t.id === id)) continue;
            el.remove();
            handles.delete(id);
        }
        for (const t of next) {
            let el = handles.get(t.id);
            if (!el) {
                el = document.createElement('button');
                el.type = 'button';
                el.className = 'morning-hit';
                el.dataset.act = t.id;
                el.onfocus = el.onblur = paint;
                el.onclick = ev => {
                    if (ev.detail === 0) use(targets.find(v => v.id === t.id));
                };
                handles.set(t.id, el);
                jump.before(el);
            }
            if (el.ariaLabel !== t.label) el.setAttribute('aria-label', t.label);
            el.toggleAttribute('data-adjust', !!t.adjust);
            if (el.hidden === !!t.point) el.hidden = !t.point;
            if (!t.point) continue;
            el.style.left = t.point.x + 'px';
            el.style.top = t.point.y + 'px';
        }
        if (press && !targets.some(t => t.id === press?.id && t.point)) press = null;
        paint();
    }

    window.addEventListener('keydown', ev => {
        if (ev.code !== 'KeyE' || ev.altKey || ev.metaKey || ev.ctrlKey || paused()) return;
        if (ev.target instanceof HTMLElement && (ev.target.isContentEditable || ev.target.matches('input,textarea,select'))) return;
        ev.preventDefault();
        if (!ev.repeat) use(selected);
    }, on);
    const overGame = (ev: PointerEvent) => ev.target === canvas ||
        (ev.target instanceof HTMLButtonElement && handles.get(ev.target.dataset.act ?? '') === ev.target);
    const point = (ev: PointerEvent) => ({ x: ev.clientX, y: ev.clientY });
    window.addEventListener('pointerdown', ev => {
        // A resting thumb can be on top of a handle. A second finger takes
        // over the tap without releasing the stick or using both objects.
        if (ev.pointerType === 'touch' && press && press.pointer !== ev.pointerId) press = null;
        if (!overGame(ev) || paused() || ev.button !== 0 || press) return;
        const at = point(ev), hit = pick(at);
        if (!hit) return;
        press = { pointer: ev.pointerId, at, id: hit.id };
        if (hit.adjust) {
            hit.adjust(ev);
            ev.stopPropagation(); // This gesture belongs to the measuring tool.
        }
    }, { signal, capture: true });
    function moved(ev: PointerEvent) {
        return press && Math.hypot(ev.clientX - press.at.x, ev.clientY - press.at.y) >= DRAG_THRESHOLD;
    }
    window.addEventListener('pointermove', ev => {
        if (press?.pointer === ev.pointerId && moved(ev)) press = null;
        if (ev.pointerType !== 'mouse') return;
        mouse = overGame(ev) && !ev.buttons ? point(ev) : null;
        paint();
    }, on);
    window.addEventListener('pointerup', ev => {
        if (press?.pointer !== ev.pointerId) return;
        const hit = !moved(ev) && ev.button === 0 ? pick(point(ev)) : undefined;
        const { id } = press;
        press = null;
        if (ev.pointerType === 'mouse') mouse = point(ev);
        if (hit?.id === id) use(hit);
        paint();
    }, on);
    const cancel = (ev: PointerEvent) => {
        if (press?.pointer === ev.pointerId) press = null;
    };
    window.addEventListener('pointercancel', cancel, on);
    window.addEventListener('lostpointercapture', cancel, on);
    window.addEventListener('pointerout', ev => {
        if (ev.relatedTarget === null && ev.pointerType === 'mouse') { mouse = null; paint(); }
    }, on);
    // Wait for a completed tap. A cancelled hand press must never use a target,
    // even if the next fixed step happens while the finger is still down.
    let hand: { pointer: number; at: Point; id: string } | null = null;
    button.addEventListener('pointerdown', ev => {
        ev.preventDefault();
        if (ev.button !== 0 || button.hidden || hand || !selected) return;
        hand = { pointer: ev.pointerId, at: point(ev), id: selected.id };
        button.setAttribute('data-pressed', '');
        try { button.setPointerCapture(ev.pointerId); } catch { /* released before capture */ }
    }, on);
    function release(ev?: PointerEvent) {
        if (ev && hand?.pointer !== ev.pointerId) return;
        const tap = hand;
        hand = null;
        button.removeAttribute('data-pressed');
        if (ev?.type === 'pointerup' && tap && !button.hidden && selected?.id === tap.id &&
            Math.hypot(ev.clientX - tap.at.x, ev.clientY - tap.at.y) < DRAG_THRESHOLD) use(selected);
    }
    button.addEventListener('pointermove', ev => {
        if (hand && Math.hypot(ev.clientX - hand.at.x, ev.clientY - hand.at.y) >= DRAG_THRESHOLD) release(ev);
    }, on);
    button.addEventListener('lostpointercapture', release, on);
    window.addEventListener('pointerup', release, on);
    window.addEventListener('pointercancel', release, on);
    button.addEventListener('click', ev => {
        if (ev.detail === 0 && !button.hidden) use(selected);
    }, on);
    touch.addEventListener('change', paint, on);
    signal.addEventListener('abort', () => {
        button.remove();
        key.remove();
        for (const el of handles.values()) el.remove();
        canvas.style.cursor = '';
    }, { once: true });
    return {
        update,
        read() {
            const pressed = pending;
            pending = false;
            return pressed;
        },
        reset() {
            pending = false;
            release();
            press = mouse = null;
            update([]);
        },
    };
}
