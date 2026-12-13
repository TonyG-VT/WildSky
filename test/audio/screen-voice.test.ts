// Every word the game shows a child has a voice A recording saying its current words (the sound plan's BUILD-LIST
// 3.1 and 1.15): the plain voice's index against the story room's lines, the screen texts, the cards and the morning's
// shown words. A gap fails, and the test prints the list.
import { describe, expect, it } from 'vitest';
import index from '../../content/voice/screen/index.json';
import lines from '../../content/lines/screens.lines.json';
import screen from '../../content/lines/screen.json';
import run from '../../content/story/run.json';
import morning from '../../src/game/morning/lines.json';
import { checkVoiceIndex, type VoiceIndex } from '../../src/audio/voice-index.ts';
import { words } from '../../src/ui/words.ts';

const norm = (t: string): string => t.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
const voiceIndex = index as unknown as VoiceIndex;
function saysIt(line: string, words: string): string | null {
    const entry = voiceIndex.lines[line];
    const level = entry?.levels['early'];
    if (!entry || !level || typeof level === 'string') return `${line}: no recording`;
    const clip = voiceIndex.clips[level.clips[0]!.f];
    const heard = clip ? clip.w.map((w) => w[0]).join(' ') : '';
    return norm(heard) === norm(words) ? null : `${line}: its recording says "${heard}", the words are "${words}"`;
}

describe('the plain voice (voice A) reads every word shown', () => {
    it('has a usable index', () => {
        expect(checkVoiceIndex(index)).toEqual([]);
    });

    it('records every voice line in the story room\'s file with its current words', () => {
        const gaps = (lines.lines as Array<{ id: string; speaker: string; text: string }>)
            .filter((l) => l.speaker === 'voice').map((l) => saysIt(l.id, l.text)).filter(Boolean);
        expect(gaps).toEqual([]);
    });

    it('covers each screen text a child sees that has a line, the two cards, and the morning\'s visit, help and place words', () => {
        const byLine = new Map((lines.lines as Array<{ id: string; text: string }>).map((l) => [l.id, l.text]));
        const gaps: string[] = [];
        for (const t of screen.texts as Array<{ id: string; text: string; says?: string }>) if (t.says && !byLine.has(t.says)) gaps.push(`${t.id}: its line ${t.says} is missing`);
        for (const p of run.parts as Array<{ card?: { lineId: string; text: string } }>) if (p.card) { const g = saysIt(p.card.lineId, p.card.text); if (g) gaps.push(g); }
        const shown: Array<[string, string]> = [['ui.visit.mill.01', morning.visits['mill-morning']], ['ui.visit.bea.01', morning.visits['bea-weights']],
            ['ui.ask-tassel.01', morning.actions.help], ...(['rack', 'pier', 'mound', 'flume', 'brake', 'weights', 'rail'] as const).map((s) => [`ui.stop.${s}.01`, morning.stops[s]] as [string, string])];
        for (const [line, words] of shown) { const g = saysIt(line, words); if (g) gaps.push(g); }
        expect(gaps).toEqual([]);
    });

    it('shows the story room\'s words on the Sound switch and the reading switch, never a stand-in (BUILD-LIST 1.5)', () => {
        // the word shown comes from the story room's file (content/lines/screen.json), not the fallback in words.ts
        for (const id of ['menu.sound', 'menu.read-aloud'] as const)
            expect((screen.texts as Array<{ id: string; text: string }>).find((t) => t.id === `screen.${id}`)?.text, id).toBe(words(id));
        expect([words('menu.sound'), words('menu.read-aloud')]).toEqual(['All sound', 'Read aloud']);
    });
});

