import ferry from '../../content/story/beats/ferry.json';
import type { Point3 } from '../core/child-pose.ts';
import { pageSettingStore } from '../page/settings-store.ts';

const lines = ferry.visits.find(v => v.visit === 'aboard')!.lines;
const keys = lines['0.09']!.text + ' ' + lines['0.10']!.text;
const stick = lines['0.11']!.text;
const seenKey = 'aetherwild.stretch.controlsSeen';
const fewSteps = 1.2; // metres on the deck, including steps back the way he came

// A hybrid screen can report both input types. Follow the device that
// started play, never the synthetic click following a touch.
export function controlGuide(coarse: boolean, now = () => performance.now(), store = pageSettingStore()) {
    let touch = coarse, started = false, seen = false;
    let previous: Point3 | undefined;
    let until = 0, walked = 0;
    return {
        select(input: string) {
            if (started || !['touch','mouse','keyboard','pen'].includes(input)) return;
            touch = input === 'touch' || input === 'pen';
        },
        get text() { return touch ? stick : keys; },
        permits(id: string) {
            if (id === '0.11') return touch;
            if (id === '0.09' || id === '0.10') return !touch;
            return true;
        },
        step(tag: string, at: Point3, moving: boolean, _looking: boolean) {
            if (tag.startsWith('title.')) return '';
            if (!started) {
                started = true;
                // Remember the first showing immediately, even if he reloads mid-card.
                try {
                    seen ||= store?.getItem(seenKey) === '1';
                    if (!seen) store?.setItem(seenKey, '1');
                } catch { /* Storage blocked. Remember for this visit. */ }
                if (!seen && tag.startsWith('aboard.')) {
                    previous = [...at];
                    until = now() + 10_000;
                }
                seen = true;
            }
            if (!previous) return '';
            if (moving) walked += Math.hypot(at[0] - previous[0], at[2] - previous[2]);
            if (walked >= fewSteps || now() >= until || !(tag.startsWith('aboard.') || tag.startsWith('greeting.'))) {
                previous = undefined;
                return '';
            }
            previous = [...at];
            return this.text;
        },
        reset() {
            started = false;
            previous = undefined;
        }
    };
}
