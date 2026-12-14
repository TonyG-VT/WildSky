// The card, word lighting, voice mixer, sound settings and clock belong to the
// shell. This visit supplies its script and tells the card where the speaker is.
import type { Shell } from '../../game/shell.ts';
import type { VoiceIndex } from '../../audio/voice-index.ts';
import { isClockCancelled } from '../../../library/rh-game-clock/index.ts';
import screenIndex from '../../../content/voice/screen/index.json';
import storyIndex from '../../../content/voice/story/index.json';
import dialogue from './dialogue.json';
import localIndex from './voice/index.json';
import './lines.css';

type Speaker = 'mara' | 'tassel';
interface Line { speaker: Speaker; text: string }
export const millLines: Readonly<Record<string, Line>> = Object.fromEntries(
    dialogue.lines.map(({ id, speaker, text }) => [id, { speaker: speaker as Speaker, text }])
);

const screen = screenIndex as unknown as VoiceIndex;
const story = storyIndex as unknown as VoiceIndex;
const local = localIndex as unknown as VoiceIndex;
const urls = import.meta.glob<string>([
    '../../../content/voice/screen/clips/**/*.ogg',
    '../../../content/voice/story/clips/**/*.ogg',
    './voice/*.ogg'
], { query: '?url', eager: true, import: 'default' });

function source(file: string): string {
    if (local.clips[file]) return 'src/parts/mill-1/voice/' + file;
    return 'content/voice/' + (screen.clips[file] ? 'screen/' : 'story/') + file;
}

// A joined story take takes precedence only while its speaker and words agree.
// In particular, recordings of the retired bar sort must never play for T34–39.
export function matchesMillLine(id: string, bank: VoiceIndex): boolean {
    const line = millLines[id];
    const entry = bank.lines[id];
    const level = entry?.levels.early;
    if (!line || line.speaker !== entry?.speaker || !level || typeof level === 'string') return false;
    const plain = (s: string) => s.replace(/[‘’]/g, "'");
    return level.clips.length > 0 && level.clips.every(({ f }) => {
        const clip = bank.clips[f];
        return !!clip && plain(clip.w.map(w => w[0]).join(' ')) === plain(line.text);
    });
}

function addRecordings(shell: Shell): void {
    // This base loads only screen words. Preserve the two known indexes, and
    // let a newer shared loader own its bank if it adds other indexes.
    const known = { ...screen.lines, ...story.lines };
    const count = shell.sound.report().voiceIndex.lines;
    const screenOnly = count === Object.keys(screen.lines).length;
    if (!screenOnly && count !== Object.keys(known).length) return;
    if (screenOnly) shell.captions.setNames({ mara: 'Mara', tassel: 'Tassel' });
    const lines = { ...known };
    for (const id of Object.keys(millLines)) {
        if (matchesMillLine(id, story)) continue;
        if (matchesMillLine(id, local)) lines[id] = local.lines[id];
        else delete lines[id];
    }
    shell.sound.useVoices({
        index: { schema: local.schema, lines, numbers: { ...screen.numbers, ...story.numbers },
            clips: { ...screen.clips, ...story.clips, ...local.clips } },
        fileUrl(file) {
            return urls[local.clips[file] ? './voice/' + file : '../../../' + source(file)];
        }
    });
    for (const file of Object.keys(local.clips)) void shell.sound.prefetch(urls['./voice/' + file]);
}

interface Spoken { id: string; speaker: string; at: number; end?: number; seconds: number; file: string | null }
export function registerMillLines(shell: Shell): void {
    if (!shell.captions) return; // the headless places-only adapter
    const lines = dialogue.lines.map(({ id, speaker, text }) => ({
        id, speaker, intent: id.startsWith('6.T') ? 'help' : 'story', everyLevel: { text }
    }));
    for (const error of shell.captions.add({ lines }, 'mill-1')) shell.onError(error);
    addRecordings(shell);

    // Use the actual chosen file and the same clock as word lighting. Leave the
    // last visit readable after its end so the film can include the final line.
    const spoken: Spoken[] = [];
    shell.hook('millVoice', () => spoken.slice());
    shell.captions.onLine(({ line, speaker, seconds }) => {
        if (millLines[line]) spoken.push({ id: line, speaker, at: shell.clock.now, seconds, file: null });
    });
    shell.sound.onVoice(({ line, file, at }) => {
        const last = spoken.at(-1);
        if (!last || last.id !== line) return;
        if (at === null) last.end = shell.clock.now;
        else {
            last.file = source(file);
            // A menu pause resumes the same line. Walking away ends this
            // instance and returning creates a fresh one at the new time.
            delete last.end;
        }
    });
}

type Anchor = (speaker: Speaker) => { x: number; y: number } | null;
interface Pending { id: string; finish(): void; controller?: AbortController }

// The menu uses a 2 cm disc inset 16 px. Leave 12 px of breathing
// room at its left edge. On a small display a wide card belongs below it.
export function captionPosition(point: ReturnType<Anchor>, width:number, height:number, w:number, h:number) {
    const visible = point && point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height;
    const x = visible ? point.x : width / 2;
    const y = visible ? point.y - h - 16 : 24;
    const menu = 104;
    let top = Math.max(12, Math.min(height - h - 100, y));
    if (top < menu && w+menu+12 > width) top = menu;
    const inset = top < menu ? menu : 12;
    const left = Math.min(width - w/2 - inset, Math.max(w/2+12, x));
    return { left, top };
}

export function millSpeech(shell: Shell, anchor: Anchor) {
    const { captions } = shell;
    let paused = false;
    let pending: Pending | null = null;

    function update() {
        const card = captions.card.element;
        const id = captions.speaker.state().plan?.line;
        if (!id || !millLines[id] || card.dataset['shown'] !== 'true') return;
        const point = anchor(millLines[id].speaker);
        const width = window.innerWidth, height = window.innerHeight;
        const w = card.offsetWidth, h = card.offsetHeight;
        const {left,top} = captionPosition(point,width,height,w,h);
        card.style.setProperty('--mill-left', Math.round(left) + 'px');
        card.style.setProperty('--mill-top', Math.round(top) + 'px');
    }

    function clear() {
        const id = captions.speaker.state().plan?.line;
        if (id && millLines[id]) captions.speaker.clear();
        const card = captions.card.element;
        card.classList.remove('mill-caption');
        card.style.removeProperty('--mill-left');
        card.style.removeProperty('--mill-top');
    }

    async function play(request: Pending) {
        const controller = new AbortController();
        request.controller = controller;
        captions.card.element.classList.add('mill-caption');
        const detach = captions.onLine(update);
        try {
            await captions.say(request.id, undefined, controller.signal);
        } catch (error) {
            if (!controller.signal.aborted && !isClockCancelled(error)) shell.onError(String(error));
        } finally {
            detach();
            if (pending === request && !controller.signal.aborted) {
                pending = null;
                request.finish();
            }
        }
    }

    function stop() {
        paused = false;
        const old = pending;
        pending = null;
        old?.controller?.abort();
        old?.finish();
        clear();
    }

    return {
        say(id: string): Promise<void> {
            if (pending) {
                pending.controller?.abort();
                pending.finish();
            }
            return new Promise<void>(finish => {
                pending = { id, finish };
                if (!paused) void play(pending);
            });
        },
        // Leaving speaking distance holds this exact cue. Coming back restarts
        // the cue, even if the recording was still loading when the boy left.
        pause(flag: boolean) {
            if (flag === paused) return;
            paused = flag;
            if (flag) {
                pending?.controller?.abort();
                clear();
            } else if (pending) void play(pending);
        },
        stop,
        update
    };
}
