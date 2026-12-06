// A volume slider in the menu: music, voices or sounds. Made from Riverheart's Music slider
// (src/ui/menu/music.ts, build/b9-10), after the user's words about Riverheart on 2026-11-30: "Add
// volume control for the music in game, its too loud at the moment and should be able to be adjusted",
// widened to the three volumes the direction's menu asks for ("separate volumes for music, voices and
// sounds", section 6).
//
// A row with a picture, the word, and a track with a round knob. A mouse or a finger drags the knob, or
// puts it where the track is pressed; Left and Right move it a tenth (3 dB, src/core/volume.ts), Page Up
// and Page Down two tenths, Home and End to the ends. Up and Down are left to the menu. All the way left,
// that sound is off. The sound changes at once as the knob moves; the setting is kept when the knob is let go.
// No engine here, no timers.
import { VOLUME_STEP, volumePlace } from '../../core/volume.ts';
import { el, picture } from '../dom.ts';

export interface SliderOptions {
    /** Which volume: "music", "voices" or "sounds" (its class and data-kind). */
    readonly kind: string;
    /** The word on the row, and the slider's name for a screen reader. */
    readonly label: string;
    /** The picture's SVG paths, on a 48 by 48 grid. */
    readonly picture: string;
    /** Where the knob starts, from 0 to 1. */
    readonly value: number;
    /** The knob moved: `keep` is true when the move is done (let go, or a key) and the setting should be kept. */
    readonly onChange: (place: number, keep: boolean) => void;
    /** The row was first touched or reached with the keyboard: say its word. */
    readonly onFirstTouch?: () => void;
}

export interface Slider {
    readonly element: HTMLElement;
    /** The slider itself (role "slider"), for the menu's Tab and arrow order. */
    readonly focus: HTMLElement;
    value(): number;
    /** Moves the knob, as the child would: the sound follows and the setting is kept. */
    set(place: number): void;
    /** Shows a place without calling back (the settings changed elsewhere). */
    show(place: number): void;
    dispose(): void;
}

const KEY_MOVES: Readonly<Record<string, number>> = {
    ArrowLeft: -VOLUME_STEP, ArrowRight: VOLUME_STEP, PageDown: -2 * VOLUME_STEP, PageUp: 2 * VOLUME_STEP
};

export function mountSlider(options: SliderOptions): Slider {
    const row = el('div', `aw-slider aw-slider-${options.kind}`);
    row.dataset['kind'] = options.kind;
    const word = el('span', 'aw-slider-word', options.label);
    word.setAttribute('aria-hidden', 'true');
    const track = el('div', 'aw-slider-track');
    track.tabIndex = 0;
    track.setAttribute('role', 'slider');
    track.setAttribute('aria-label', options.label);
    track.setAttribute('aria-orientation', 'horizontal');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    const rail = el('span', 'aw-slider-rail');
    rail.setAttribute('aria-hidden', 'true');
    const knob = el('span', 'aw-slider-knob');
    rail.append(el('span', 'aw-slider-fill'), knob);
    track.appendChild(rail);
    row.append(picture(options.picture, 'aw-slider-picture'), word, track);

    let place = volumePlace(options.value);
    let touched = false;
    function draw(): void {
        row.style.setProperty('--aw-slider', String(place));
        row.dataset['on'] = String(place > 0);
        row.dataset['value'] = String(place);
        track.setAttribute('aria-valuenow', String(Math.round(place * 100)));
        track.setAttribute('aria-valuetext', `${Math.round(place * 100)} percent`);
    }
    function firstTouch(): void {
        if (touched) return;
        touched = true;
        options.onFirstTouch?.();
    }
    function moveTo(position: number, keep: boolean): void {
        const next = volumePlace(position);
        const changed = next !== place;
        place = next;
        if (changed) draw();
        if (changed || keep) options.onChange(place, keep);
    }

    // ---------- a mouse or a finger ----------
    function placeAt(clientX: number): number {
        const box = rail.getBoundingClientRect();
        const size = knob.offsetWidth;
        const span = box.width - size;
        return span > 0 ? (clientX - box.left - size / 2) / span : place;
    }
    let dragging: number | null = null;
    const onDown = (e: PointerEvent): void => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        e.stopPropagation();
        track.focus({ preventScroll: true });
        firstTouch();
        dragging = e.pointerId;
        try { track.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
        row.dataset['dragging'] = 'true';
        moveTo(placeAt(e.clientX), false);
    };
    const onMove = (e: PointerEvent): void => {
        if (dragging !== e.pointerId) return;
        moveTo(placeAt(e.clientX), false);
    };
    function letGo(): void {
        if (dragging === null) return;
        const id = dragging;
        dragging = null;
        row.dataset['dragging'] = 'false';
        try { track.releasePointerCapture(id); } catch { /* let go already */ }
        moveTo(place, true);
    }
    const onUp = (e: PointerEvent): void => {
        if (dragging === e.pointerId) letGo();
    };
    track.addEventListener('pointerdown', onDown);
    track.addEventListener('pointermove', onMove);
    track.addEventListener('pointerup', onUp);
    track.addEventListener('pointercancel', onUp);
    track.addEventListener('lostpointercapture', onUp);
    track.addEventListener('click', (e) => e.stopPropagation());
    track.addEventListener('focus', () => { if (dragging === null) firstTouch(); });
    track.addEventListener('blur', () => { touched = false; });

    // ---------- the keys ----------
    const onKey = (e: KeyboardEvent): void => {
        if (e.key === 'Escape') { letGo(); return; }
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        let to: number | null = null;
        if (e.key === 'Home') to = 0;
        else if (e.key === 'End') to = 1;
        else if (KEY_MOVES[e.key] !== undefined) to = place + KEY_MOVES[e.key]!;
        if (to === null) return;
        e.preventDefault();
        e.stopPropagation();
        moveTo(to, true);
    };
    track.addEventListener('keydown', onKey);

    draw();
    return {
        element: row,
        focus: track,
        value: () => place,
        set: (position) => moveTo(position, true),
        show(position) {
            place = volumePlace(position);
            draw();
        },
        dispose() {
            track.removeEventListener('pointerdown', onDown);
            track.removeEventListener('pointermove', onMove);
            track.removeEventListener('pointerup', onUp);
            track.removeEventListener('pointercancel', onUp);
            track.removeEventListener('lostpointercapture', onUp);
            track.removeEventListener('keydown', onKey);
            row.remove();
        }
    };
}
