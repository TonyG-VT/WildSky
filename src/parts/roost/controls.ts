import type { Point3 } from '../../core/child-pose.ts';
import type { Stage } from './stage.ts';
import './roost.css';

export type Pick = {
    id: string; point?: Point3; label?: string; icon?: string; chosen?: boolean; guided?: boolean;
    style?: string; text?: string; size?: number
};
const icons: Record<string,string> = {
    roof: '<path d="M3 13 16 3l13 10M7 12v15h18V12M13 27V16h6v11"/><path d="M8 9V5h4"/>',
    pier: '<ellipse cx="16" cy="7" rx="10" ry="4"/><path d="M6 7Q2 17 6 26Q16 32 26 26Q30 17 26 7M5 15Q16 20 27 15M5 21Q16 26 27 21M12 11v17m8-17v17"/>',
    grass: '<path d="M8 28Q9 18 2 11Q11 13 14 24Q10 10 15 3L18 23Q21 10 29 8Q23 16 23 28Z"/>',
    home: '<path d="M4 10Q16 1 28 10v17H4zM10 14v4m6-4v4m6-4v4M10 21v2m6-2v2m6-2v2"/>',
    help: '<path d="M18 15C18 21 29 22 22 29M13 16C6 21 12 26 5 28M11 7Q15 0 21 6Q28 12 20 17Q9 22 7 13Q5 8 11 7Z"/><circle cx="14" cy="11" r="2"/><circle cx="20" cy="10" r="2"/>',
    pull: '<path d="M16 4v24M6 18l10 10 10-10"/>',
    no: '<path d="m7 7 18 18M7 25 25 7"/>',
    tick: '<path d="m5 17 7 7L27 7"/>',
    bell: '<path d="M5 22H27L24 17V13C24 2 8 2 8 13v4ZM13 26q3 5 6 0"/>',
    hand: '<path d="M12 17V6a2 2 0 0 1 4 0v8l7 1q4 1 3 6l-3 7H12l-7-9q-1-5 7 0Z"/>'
};
function symbol(id: string) {
    return '<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+icons[id]+'</svg>';
}
// On tablets the wide view can put the neighbouring plates 30 px apart.
// Enlarge the entire rack together, preserving its two rows and equal targets.
export function magnifiedRack(width: number, middleX: number, middleY: number, id: string) {
    const spacing = 46;
    const center = Math.max(middleX, 2.5 * spacing + 6);
    const pull = id === 'pull';
    const index = Number(id.split('.')[1]) - 1;
    return {
        x: pull ? Math.min(width - spacing / 2, center + 3 * spacing) : center + (index % 5 - 2) * spacing,
        y: middleY + (pull ? 0 : index < 5 ? -.5 : .5) * spacing,
        size: spacing - 2
    };
}
export function controls(stage: Stage, choose: (id:string)=>void) {
    const root = document.createElement('section');
    const row = document.createElement('div');
    row.className = 'rs-row';
    root.className = 'rs-controls';
    root.append(row);
    document.body.append(root);
    const buttons = new Map<string,HTMLButtonElement>();
    let hover = '';
    const keys = (e: KeyboardEvent) => {
        if (e.code !== 'KeyE' || e.altKey || e.metaKey || e.ctrlKey || e.repeat) return;
        if (document.querySelector('.morning-action[data-act]:not([hidden])')) return;
        const options = [...buttons.values()].filter(b => !b.hidden && !b.disabled && b.classList.contains('rs-object'));
        const button = options.find(b => b.dataset.roost === hover || b === document.activeElement)
            ?? (options.length === 1 ? options[0] : undefined);
        if (button) { e.stopImmediatePropagation(); e.preventDefault(); button.click(); }
    };
    window.addEventListener('keydown', keys, true);
    function show(options: Pick[], blocked: boolean, shot: string) {
        root.dataset.shot = shot;
        const enlarge = shot === 'wide' && innerWidth < 1375 && options.some(p => p.id === 'bell.1');
        const top = enlarge && stage.project(stage.point('bell.3'));
        const bottom = enlarge && stage.project(stage.point('bell.8'));
        document.body.classList.toggle('rs-detail', !!shot && shot !== 'spring');
        for (const [key, old] of buttons) if (!options.some(o => o.id === key)) {
            old.remove(); buttons.delete(key);
        }
        for (const pick of options) {
            let button = buttons.get(pick.id);
            if (!button) {
                button = document.createElement('button');
                button.type = 'button';
                button.dataset.roost = pick.id;
                button.addEventListener('click', () => choose(pick.id));
                button.addEventListener('pointerenter', () => { hover = pick.id; });
                button.addEventListener('pointerleave', () => { if (hover === pick.id) hover = ''; });
                (pick.point || pick.style === 'ask' || pick.style === 'decline' ? root : row).append(button);
                buttons.set(pick.id, button);
            }
            const inset = top && bottom && (pick.id.startsWith('bell.') || pick.id === 'pull')
                ? magnifiedRack(innerWidth, top.x, (top.y + bottom.y) / 2, pick.id) : null;
            const label = inset && !pick.icon ? pick.label : pick.text;
            button.className = ['rs-action', pick.point ? 'rs-object' : '', pick.style ?? '', inset ? 'rs-plate' : '',
                pick.chosen ? 'armed' : '', pick.guided ? 'guide' : ''].join(' ');
            const content = (pick.icon ?? '') + '/' + (label ?? '');
            if (button.dataset.content !== content) {
                button.dataset.content = content;
                button.innerHTML = pick.icon ? symbol(pick.icon) : '';
                if (label) button.append(document.createTextNode(label));
                button.setAttribute('aria-label', pick.label ?? pick.text ?? pick.icon ?? pick.id);
            }
            button.disabled = blocked;
            if (pick.point) {
                const { x,y,visible } = inset ? {...inset,visible:true} : stage.project(pick.point);
                const size = inset?.size ?? pick.size ?? Math.max(46, Math.min(84, innerHeight * .075));
                button.hidden = !visible;
                button.style.width = button.style.height = size + 'px';
                button.style.transform = 'translate3d('+Math.round(x-size/2)+'px,'+Math.round(y-size/2)+'px,0)';
            }
        }
    }
    return {show, close() {
        window.removeEventListener('keydown', keys, true);
        document.body.classList.remove('rs-detail');
        root.remove();
    }};
}
