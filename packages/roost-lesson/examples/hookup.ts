// How the game hooks the roost lesson to the shell (lane/game-shell's src/game/shell.ts): the README shows these
// lines, test/readme.test.ts runs them on the shell's real game clock. Copy A's src/game/ code starts from here.
import { SaveError, createRoostLesson } from '../src/index.ts';
import type { Answer, LessonEvent, RoostLesson } from '../src/index.ts';

/** The parts of the shell the lesson uses: Shell.clock (rh-game-clock), Shell.sound and Shell.save (the save keeper). */
export interface ShellLike {
  /** the game clock: `now` is game ms, with fractions (a 60 Hz frame is 16.667 ms) */
  readonly clock: { readonly now: number };
  /** true when play should use its sound-off version (the Sound switch off, voices at zero, or no sound could start) */
  readonly sound: { off(): boolean };
  readonly save: {
    section(owner: string): unknown;
    /** rejects when the write fails; the shell already shows the family that progress couldn't be saved */
    setSection(owner: string, value: unknown): Promise<void>;
  };
}

/** Whatever draws and plays the lesson's events (the roost's 3D side, the captions, the sounds). */
export interface StageLike {
  play(e: LessonEvent): void;
}

export type Hookup =
  | { lesson: RoostLesson; frame(): Answer; unreadable: null }
  | { lesson: null; frame(): Answer; unreadable: SaveError };

export function hookUpRoost(shell: ShellLike, stage: StageLike): Hookup {
  let lesson: RoostLesson;
  try {
    lesson = createRoostLesson({
      t: Math.floor(shell.clock.now), // the game clock, in whole ms
      sound: !shell.sound.off(),
      save: shell.save.section('roost'), // undefined for a first play
      onEvent: (e) => {
        // each save event is the whole section, written at once (one transaction each); lesson.save() is the same
        if (e.type === 'save') shell.save.setSection('roost', e['data']).catch(() => {});
        stage.play(e);
      },
    });
  } catch (e) {
    // a save it can't read (or one from a newer copy of the game): leave it exactly as it is, open no lesson over
    // it, and let the shell say so; nothing here writes to sections.roost
    if (e instanceof SaveError) return { lesson: null, unreadable: e, frame: () => ({ ok: false, refused: 'unreadable-save', events: [] }) };
    throw e;
  }
  let soundOn = !shell.sound.off();
  return {
    lesson,
    unreadable: null,
    // every frame, after the shell steps its clock
    frame: () => {
      if (soundOn === shell.sound.off()) {
        soundOn = !soundOn;
        lesson.setSound(soundOn);
      }
      return lesson.advance(Math.floor(shell.clock.now));
    },
  };
}
