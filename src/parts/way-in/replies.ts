// Rafi's three optional replies at the foot of the bank (2.14, 2.15, 2.16).
// Follows PLAY-ORDER.md "Taps": for optional replies, tap once to preview in the boy's voice
// and caption, tap the same reply again to answer. A preview alone earns no callback.
// Walking on dismisses the replies silently (no timer).
import { BANK_REPLIES, type BankReplyChoice, type BankReplyOption } from './lines.ts';
import './way-in.css';

export interface ReplyPickerHandlers {
    readonly tap: () => void;
    readonly onPreview: (option: BankReplyOption) => void;
    readonly onCommit: (option: BankReplyOption) => void;
}

export interface ReplyPicker {
    readonly element: HTMLElement;
    show(): void;
    hide(): void;
    setBig(big: boolean): void;
    setBusy(busy: boolean): void;
    isOpen(): boolean;
    armed(): BankReplyChoice | null;
    dispose(): void;
}

const ICONS: Readonly<Record<BankReplyChoice, string>> = {
    // Magnifying glass for "I'll help you look!"
    help: `<svg class="aw-wayin-reply-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6"/><path d="M15.2 15.2 21 21"/><path d="M8.5 10.5h4M10.5 8.5v4"/></svg>`,
    // Three grouped dots for "How many did you lose?"
    many: `<svg class="aw-wayin-reply-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6.5" cy="14.5" r="2.6"/><circle cx="12" cy="8.5" r="2.6"/><circle cx="17.5" cy="14.5" r="2.6"/></svg>`,
    // Three outward paths for "Where did they go?"
    where: `<svg class="aw-wayin-reply-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M8.5 8.5 12 5l3.5 3.5"/><path d="M12 14l-6.5-3.5M6.5 14l-1-3.5 3.5-.8"/><path d="M12 14l6.5-3.5M17.5 14l1-3.5-3.5-.8"/></svg>`,
};

export function mountReplyPicker(handlers: ReplyPickerHandlers, parent: HTMLElement = document.body): ReplyPicker {
    const nav = document.createElement('nav');
    nav.className = 'aw-wayin-replies';
    nav.hidden = true;
    nav.setAttribute('aria-label', 'Replies');

    const buttons = new Map<BankReplyChoice, HTMLButtonElement>();
    const ordered: HTMLButtonElement[] = [];
    let open = false;
    let busy = false;
    let armedChoice: BankReplyChoice | null = null;
    let lastInput: 'pointer' | 'keyboard' = 'pointer';

    const onPointerDown = (): void => {
        lastInput = 'pointer';
    };
    const onKeyDown = (): void => {
        lastInput = 'keyboard';
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);

    function setArmed(choice: BankReplyChoice | null): void {
        armedChoice = choice;
        for (const [id, btn] of buttons) {
            const isArmed = id === choice;
            if (isArmed) btn.dataset['armed'] = 'true';
            else delete btn.dataset['armed'];
            btn.setAttribute('aria-pressed', String(isArmed));
        }
    }

    function armAndPreview(option: BankReplyOption): void {
        setArmed(option.choice);
        handlers.onPreview(option);
    }

    function handleActivate(option: BankReplyOption): void {
        if (!open || busy) return;
        handlers.tap();
        if (armedChoice === option.choice) {
            setArmed(null);
            handlers.onCommit(option);
            return;
        }
        armAndPreview(option);
    }

    for (const option of BANK_REPLIES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'aw-wayin-reply';
        btn.dataset['choice'] = option.choice;
        btn.dataset['line'] = option.lineId;
        btn.setAttribute('aria-pressed', 'false');
        btn.innerHTML = `${ICONS[option.choice]}<span class="aw-wayin-reply-text"></span>`;
        const label = btn.querySelector<HTMLSpanElement>('.aw-wayin-reply-text')!;
        label.textContent = option.text;

        btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            ev.preventDefault();
            handleActivate(option);
        });
        btn.addEventListener('focus', () => {
            if (!open || busy || lastInput !== 'keyboard' || armedChoice === option.choice) return;
            armAndPreview(option);
        });
        btn.addEventListener('keydown', (ev) => {
            if (!open || busy) return;
            const idx = ordered.indexOf(btn);
            if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
                ev.preventDefault();
                ordered[(idx + 1) % ordered.length]?.focus();
            } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
                ev.preventDefault();
                ordered[(idx - 1 + ordered.length) % ordered.length]?.focus();
            }
        });

        buttons.set(option.choice, btn);
        ordered.push(btn);
        nav.appendChild(btn);
    }

    parent.appendChild(nav);

    return {
        element: nav,
        show() {
            open = true;
            busy = false;
            setArmed(null);
            for (const btn of ordered) btn.disabled = false;
            nav.hidden = false;
        },
        hide() {
            open = false;
            busy = false;
            setArmed(null);
            nav.hidden = true;
        },
        setBig(big) {
            nav.dataset['big'] = String(big);
        },
        setBusy(nextBusy) {
            busy = nextBusy;
            for (const btn of ordered) btn.disabled = nextBusy;
        },
        isOpen: () => open,
        armed: () => armedChoice,
        dispose() {
            open = false;
            window.removeEventListener('pointerdown', onPointerDown, true);
            window.removeEventListener('keydown', onKeyDown, true);
            nav.remove();
        },
    };
}
