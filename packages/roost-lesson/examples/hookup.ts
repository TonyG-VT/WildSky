// Copy A mounts the roost through this entry point. The README examples compile against the shell.
import { SaveError, createRoostLesson } from '../src/index.ts';
import type { Answer, Json, LessonEvent, RoostLesson } from '../src/index.ts';

interface SectionSave {
  readonly sections: Readonly<Record<string, Json>>;
}

/** The shell's game clock, sound switch, save keeper and grown-up page. */
export interface ShellLike<S extends SectionSave = SectionSave> {
  readonly clock: { readonly now: number };
  readonly sound: { off(): boolean };
  readonly save: {
    current(): { readonly player: string };
    section(owner: string): Json | undefined;
    setSection(owner: string, value: Json): Promise<void>;
    write(change: (save: S) => S): Promise<void>;
  };
  grownUpFacts(provider: () => readonly string[]): void;
}

/** Whatever draws and plays the lesson's events. */
export interface StageLike {
  play(e: LessonEvent): void;
}

export interface Hookup {
  lesson: RoostLesson;
  frame(): Answer;
  unreadable: SaveError | null;
}

const backup = 'roost.unreadable';
const notice = "We couldn't read the saved roost lesson, so it started again.";
// The shell keeps fact providers across visits to a place. Register this line once per shell.
const noticePages = new WeakMap<object, { pending?: Json }>();

export function hookUpRoost<S extends SectionSave>(shell: ShellLike<S>, stage: StageLike): Hookup {
  const player = shell.save.current().player;
  function playLessonEvent(e: LessonEvent): void {
    if (e.type === 'save' && shell.save.current().player === player) {
      shell.save.setSection('roost', e.data).catch(() => {});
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

  const raw = shell.save.section('roost');
  const options = { t: Math.floor(shell.clock.now), sound: !shell.sound.off() };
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
    function keepBoth(data: Json): void {
      if (shell.save.current().player !== player) return;
      // An interrupted or rejected transaction leaves the original on disk. Retry the pair on the next save.
      void shell.save.write(s => ({ ...s, sections: { ...s.sections, [key]: original, roost: data } }))
        .then(() => {
          stored = true;
          if (page.pending === original) delete page.pending;
        }, () => {});
    }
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
    },
  };
}
