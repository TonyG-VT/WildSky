// The roost lesson (packages/roost-lesson) hooked to the shell: its save section, the shell's sound switch, the game
// clock, the recorded lines and the roost's places. Made from the lesson's own hookup (packages/roost-lesson/
// examples/hookup.ts, which its README test runs on the real game clock), with what Copy A adds: the line bank built
// from the voice index (each line kind's recordings and their lengths, the way tools/voice/check_voice.mjs builds
// it), the roost's places for "the nearest" in help, and the seed that names the line-variant order.
import { SaveError, createRoostLesson, LINE_KINDS } from '../../../packages/roost-lesson/src/index.ts';
import type { Answer, Json, LessonEvent, RoostLesson, Places as LessonPlaces } from '../../../packages/roost-lesson/src/index.ts';
import type { Shell } from '../shell.ts';

/** The voice index's shape, as far as the bank needs it (format aetherwild/voice-index/1). */
interface VoiceIndexLike {
    readonly lines: Readonly<Record<string, { readonly levels: Readonly<Record<string, { readonly slots?: readonly string[]; readonly clips: ReadonlyArray<{ readonly f: string; readonly v?: Readonly<Record<string, number>> }> }>> }>>;
    readonly clips: Readonly<Record<string, { readonly d: number }>>;
}

type Bank = Record<string, { variants?: { id: string; ms: number }[]; byNumber?: Record<number, { id: string; ms: number }[]> }>;

/** The lesson's line bank from the voice index: every recorded line of a kind the lesson asks for, with its length. */
export function bankFromIndex(index: VoiceIndexLike, level = 'early'): Bank {
    const bank: Bank = {};
    for (const [id, line] of Object.entries(index.lines)) {
        const kind = id.replace(/\.t\d$/, '').replace(/\.\d\d$/, '');
        if (!(kind in LINE_KINDS)) continue;
        const lv = line.levels[level];
        if (!lv) continue;
        const entry = (bank[kind] ??= {});
        if (lv.slots && lv.slots.length) {
            entry.byNumber ??= {};
            for (const c of lv.clips) {
                const n = c.v?.['N'];
                const d = index.clips[c.f]?.d;
                if (n === undefined || d === undefined) continue;
                (entry.byNumber[n] ??= []).push({ id, ms: Math.round(d * 1000) });
            }
        } else {
            const d = lv.clips[0] ? index.clips[lv.clips[0].f]?.d : undefined;
            if (d !== undefined) (entry.variants ??= []).push({ id, ms: Math.round(d * 1000) });
        }
    }
    return bank;
}

export interface StageLike {
    play(e: LessonEvent): void;
}

export interface Hookup {
    readonly lesson: RoostLesson;
    readonly unreadable: SaveError | null;
    frame(): Answer;
}

const backup = 'roost.unreadable';
const notice = "We couldn't read the saved roost lesson, so it started again.";
const noticePages = new WeakMap<object, { pending?: Json }>();

export function hookUpRoost(shell: Shell, stage: StageLike, extra: { bank: Bank; places: LessonPlaces; seed: string }): Hookup {
    const player = shell.save.current().player;
    function playLessonEvent(e: LessonEvent): void {
        if (e.type === 'save' && shell.save.current().player === player) {
            shell.save.setSection('roost', e.data as never).catch(() => {});
        }
        stage.play(e);
    }

    const page = noticePages.get(shell) ?? {};
    if (!noticePages.has(shell)) {
        shell.grownUpFacts(() => {
            const hasBackup = shell.save.section(backup) !== undefined;
            const awaitingBackup = page.pending !== undefined && shell.save.section('roost') === page.pending;
            return hasBackup || awaitingBackup ? [notice] : [];
        });
        noticePages.set(shell, page);
    }

    const raw = shell.save.section('roost') as Json | undefined;
    const options = { t: Math.floor(shell.clock.now), sound: !shell.sound.off(), lines: extra.bank as never, places: extra.places, seed: extra.seed };
    let lesson: RoostLesson;
    let unreadable: SaveError | null = null;
    try {
        lesson = createRoostLesson({ ...options, save: raw, onEvent: playLessonEvent });
    } catch (error) {
        if (!(error instanceof SaveError) || raw === undefined) throw error;
        unreadable = error;
        const original = raw;
        page.pending = original;
        let key = backup;
        for (let i = 2; shell.save.section(key) !== undefined; i++) key = `${backup}.${i}`;
        let stored = false;
        const keepBoth = (data: Json): void => {
            if (shell.save.current().player !== player) return;
            void shell.save.write((s) => ({ ...s, sections: { ...s.sections, [key]: original, roost: data } } as typeof s))
                .then(() => {
                    stored = true;
                    if (page.pending === original) delete page.pending;
                }, () => {});
        };
        lesson = createRoostLesson({ ...options, onEvent(e) {
            if (e.type === 'save' && !stored) {
                keepBoth(e.data);
                stage.play(e);
            } else playLessonEvent(e);
        } });
        keepBoth(JSON.parse(JSON.stringify(lesson.save())) as Json);
    }

    let soundOn = options.sound;
    return {
        lesson,
        unreadable,
        frame: () => {
            if (soundOn === shell.sound.off()) {
                soundOn = !soundOn;
                lesson.setSound(soundOn);
            }
            return lesson.advance(Math.floor(shell.clock.now));
        }
    };
}
