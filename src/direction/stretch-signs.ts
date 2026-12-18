import type { ShellStage } from '../game/shell.ts';

// Keep the whole button inside the canvas. Intersect the ray with the
// inset rectangle before dividing by depth, so turning past a prop never
// sends its sign to the opposite side when the depth changes sign.
export function signPosition(x: number, y: number, w: number, width: number, height: number, bw: number, bh: number) {
    const cx = width / 2, cy = height / 2;
    const mx = Math.max(1, cx - bw/2 - 12), my = Math.max(1, cy - bh/2 - 12);
    const dx = x * cx;
    let dy = -y * cy;
    if (w <= 0 && Math.hypot(dx, dy) < .01) dy = cy;
    const edge = Math.max(Math.abs(dx)/mx, Math.abs(dy)/my);
    if (w <= edge) return { left:cx + dx/edge, top:cy + dy/edge, angle:Math.atan2(dy,dx) };
    const px = dx / w, py = dy / w;
    const gap = bw/2 + 20;
    const offset = px + gap <= mx ? gap : -gap;
    return { left:cx + Math.max(-mx, Math.min(mx, px + offset)), top:cy + py, angle:null };
}

// Both instruments share the action names pull and pullAgain.
export function signProp(visit: string, action: string) {
    if (action.startsWith('done')) return 'Count strokes';
    return visit === 'bell' ? 'rope' : 'horn.pull';
}

export function propSigns({app, camera, device}: ShellStage, tasks: HTMLElement) {
    const matrix = camera.getWorldTransform().clone(), view = matrix.clone();
    const props = new Map<string,typeof app.root.children[number]>();
    function prop(key: string) {
        const cached = props.get(key);
        if (cached?.parent) return cached;
        const node = key === 'rope' ? app.root.findByName('The roost lesson')?.children.find(n => n.name === key)
            : app.root.findByName(key);
        if (node) props.set(key, node);
        return node;
    }
    return function follow(visit: string) {
        if (!tasks.childElementCount) return;
        const rect = device.canvas.getBoundingClientRect();
        // worldToScreen still holds the last rendered view during update.
        const m = matrix.mul2(camera.camera!.projectionMatrix, view.copy(camera.getWorldTransform()).invert()).data;
        for (const button of tasks.querySelectorAll('button')) {
            const node = prop(signProp(visit,button.dataset.action!));
            if (!node) continue;
            const {x,y,z} = node.getPosition();
            const p = signPosition(m[0]*x+m[4]*y+m[8]*z+m[12], m[1]*x+m[5]*y+m[9]*z+m[13],
                m[3]*x+m[7]*y+m[11]*z+m[15], rect.width, rect.height, button.offsetWidth, button.offsetHeight);
            button.style.left = Math.round(rect.left + p.left) + 'px';
            button.style.top = Math.round(rect.top + p.top) + 'px';
            button.toggleAttribute('data-edge',p.angle !== null);
            if (p.angle !== null) button.style.setProperty('--bearing',p.angle+'rad');
            else {
                // The knob itself is also a click target, beside the sign.
                const w = m[3]*x+m[7]*y+m[11]*z+m[15];
                const px = (1+(m[0]*x+m[4]*y+m[8]*z+m[12])/w)*rect.width/2;
                button.style.setProperty('--grip', Math.round(px - p.left)+'px');
            }
        }
    };
}
