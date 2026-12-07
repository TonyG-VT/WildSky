// Copy A's closing card: once the lesson is done, a small card says this is the end of Copy A and what the copy leaves
// out (the direction, section 1: "Copies I see along the way can leave out what isn't built yet, as long as they say
// so"), with two buttons: keep exploring the roost, or back to the title (the save is kept). The full copy's end card
// (screen.end-card: pictures and spoken words, the windmill next time, its own music) is Copy B's. Each button says
// itself on the first tap and acts on the second, as every button a child uses does (src/ui/say-first.ts).
import { sayFirstGroup } from '../../ui/say-first.ts';
import { words } from '../../ui/words.ts';
import type { WordId } from '../../core/words.ts';

export interface EndCard {
    show(): void;
    hide(): void;
    shown(): boolean;
    readonly element: HTMLElement;
}

export function mountEndCard(options: { say(id: string, text: string): void; explore(): void; title(): void }): EndCard {
    const card = document.createElement('section');
    card.className = 'aw-copy-end';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-labelledby', 'aw-copy-end-title');
    Object.assign(card.style, {
        position: 'fixed', left: '50%', bottom: '7vh', transform: 'translateX(-50%)', zIndex: '40', display: 'none',
        flexDirection: 'column', alignItems: 'center', gap: '18px', maxWidth: 'min(820px, calc(100vw - 48px))', boxSizing: 'border-box',
        padding: '26px 34px', borderRadius: '22px', border: '4px solid #C98E34', background: 'rgba(27,31,36,0.94)', color: '#FFF8EA',
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif', textAlign: 'center', boxShadow: '0 12px 34px rgba(0,0,0,0.45)'
    });
    const h = document.createElement('h2');
    h.id = 'aw-copy-end-title';
    h.textContent = words('copy-a.end.title');
    Object.assign(h.style, { margin: '0', fontSize: 'clamp(28px, 2.6vw, 40px)', fontWeight: '800', color: '#F2C45A' });
    const p = document.createElement('p');
    p.textContent = words('copy-a.end.body');
    Object.assign(p.style, { margin: '0', fontSize: 'clamp(18px, 1.6vw, 24px)', lineHeight: '1.4' });
    const row = document.createElement('div');
    Object.assign(row.style, { display: 'flex', gap: '18px', flexWrap: 'wrap', justifyContent: 'center' });
    const group = sayFirstGroup();
    const button = (id: WordId, act: () => void): HTMLButtonElement => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `aw-copy-end-${id.split('.').pop()}`;
        b.textContent = words(id);
        Object.assign(b.style, { minHeight: '2cm', minWidth: '4cm', padding: '0 1.2em', font: 'inherit', fontSize: '24px', fontWeight: '700', borderRadius: '999px', border: '3px solid #C98E34', background: '#FFF8EA', color: '#2A2019', cursor: 'pointer' });
        group.add(b, { say: () => options.say(id, words(id)), act });
        row.appendChild(b);
        return b;
    };
    button('copy-a.end.explore', () => { hide(); options.explore(); });
    button('copy-a.end.title-screen', () => { hide(); options.title(); });
    card.append(h, p, row);
    document.body.appendChild(card);
    let on = false;
    function hide(): void { on = false; card.style.display = 'none'; group.disarm(); }
    return {
        element: card,
        show() { on = true; card.style.display = 'flex'; },
        hide,
        shown: () => on
    };
}
