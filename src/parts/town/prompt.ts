// Single-tap reply button for Bea's scale exchange (3.10: "Who, me?").
// Play order Taps rule: "Tap once to answer Bea before she continues."
// Silence waits indefinitely; walking away hides the prompt while keeping the exchange open for return.
import { BEA_REPLY_TEXT } from './lines.ts';
import './town.css';

export interface BeaReplyPrompt {
    show(onAnswer: () => void): void;
    hide(): void;
    visible(): boolean;
    /** Programmatically invokes the same single-tap handler (for keyboard/tests). Returns true if handled. */
    trigger(): boolean;
    destroy(): void;
}

export interface BeaReplyPromptOptions {
    readonly root?: HTMLElement;
    readonly onTapSound?: () => void;
    readonly isPaused?: () => boolean;
}

export function createBeaReplyPrompt(options: BeaReplyPromptOptions = {}): BeaReplyPrompt {
    const canMount = typeof document !== 'undefined' && Boolean(options.root ?? document.body);
    let shown = false;
    let handler: (() => void) | null = null;
    let wrap: HTMLElement | null = null;
    let button: HTMLButtonElement | null = null;

    function fire(): boolean {
        if (!shown || !handler) return false;
        if (options.isPaused?.()) return false;
        const cb = handler;
        hide();
        options.onTapSound?.();
        cb();
        return true;
    }

    if (canMount) {
        wrap = document.createElement('div');
        wrap.className = 'aw-town-reply-wrap';
        wrap.dataset['shown'] = 'false';
        wrap.hidden = true;

        button = document.createElement('button');
        button.type = 'button';
        button.className = 'aw-town-reply';
        button.dataset['reply'] = 'bea-who-me';
        button.textContent = BEA_REPLY_TEXT;
        button.addEventListener('click', () => {
            fire();
        });

        wrap.append(button);
        (options.root ?? document.body).append(wrap);
    }

    function show(onAnswer: () => void): void {
        handler = onAnswer;
        shown = true;
        if (wrap) {
            wrap.hidden = false;
            wrap.dataset['shown'] = 'true';
        }
    }

    function hide(): void {
        shown = false;
        handler = null;
        if (wrap) {
            wrap.dataset['shown'] = 'false';
            wrap.hidden = true;
        }
    }

    return {
        show,
        hide,
        visible: () => shown,
        trigger: fire,
        destroy() {
            hide();
            wrap?.remove();
            wrap = null;
            button = null;
        },
    };
}
