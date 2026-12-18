// The morning visits' sound rules after the film listen-back of 13 December: the ground under a foot by the body's own
// part name (the brake deck's boards are wood), Orin's strikes as a far-off event away from his tower, and the rack's
// rail lowering with the lever's pull rather than a second brace laid down.
import { expect, it } from 'vitest';
import { KIND_GAIN } from '../../../src/audio/cues.ts';
import { playMorning, type MorningCue } from '../../../src/game/morning/play.ts';
import { footstepCue, ORIN_FAR_M, ORIN_NEAR_M, strikeScale, surfaceOfBody } from '../../../src/game/morning/sounds.ts';

it('reads the ground from a body\'s part name: decks and footboards wood, piers and steps stone, the square paving', () => {
    expect(surfaceOfBody('Deck board')).toBe('wood');
    for (const body of ['walk.helm', 'walk.cabin', 'walk.main', 'walk.bow', 'walk.step.2',
        'wall.helm.port.7', 'wall.wheel', 'wall.rail.starboard.1']) {
        expect(surfaceOfBody(body), body).toBe('wood');
    }
    expect(surfaceOfBody('Ladder footboard')).toBe('wood');
    expect(surfaceOfBody('Landing')).toBe('wood');
    expect(surfaceOfBody('windmill_works_pine')).toBe('wood');
    expect(surfaceOfBody('island.steps.ramp')).toBe('rock');
    expect(surfaceOfBody('island.pier-crowns.collision')).toBe('rock');
    expect(surfaceOfBody('pier stone')).toBe('rock');
    expect(surfaceOfBody('square.solid.paving')).toBe('paving');
    // the bodies under the film's walks, read through the morning hook's ground() (fix/tools/probe_ground.mjs)
    expect(surfaceOfBody('roost.yard.bedding')).toBe('paving');
    expect(surfaceOfBody('roost.deck.boards')).toBe('wood');
    expect(surfaceOfBody('square.market.floor')).toBe('paving');
    // the island's own ground, its dirt paths included, walks as grass; so does a body the rules don't know
    expect(surfaceOfBody('island.ground.collision')).toBe('grass');
    expect(surfaceOfBody('way.bank.turf')).toBe('grass');
    expect(surfaceOfBody('way.retaining.walls')).toBe('rock');
    expect(surfaceOfBody('fixture')).toBe('grass');
    // A walk, including on the stairs, never plays the run steps. Idle plays nothing.
    expect(footstepCue('walk', 'deck')).toBe('steps.wood.walk');
    expect(footstepCue('stairs_walk', 'dock.stair.1')).toBe('steps.rock.walk');
    expect(footstepCue('stairs_run', 'dock.stair.1')).toBe('steps.rock.run');
    expect(footstepCue('idle', 'deck')).toBeNull();
    expect(footstepCue('walk', 'deck', { blocked: true })).toBeNull();
    expect(footstepCue('walk', 'deck', { coasting: true })).toBeNull();
    expect(footstepCue('jump', 'dock.stair.1', { landing: true })).toBe('steps.rock.walk');
});

it('plays Orin\'s strikes as a payoff near the tower and as a far-off event from the windmill', () => {
    const far = KIND_GAIN.farOff / KIND_GAIN.payoff;
    expect(strikeScale(0, KIND_GAIN.payoff, KIND_GAIN.farOff)).toBe(1);
    expect(strikeScale(ORIN_NEAR_M, KIND_GAIN.payoff, KIND_GAIN.farOff)).toBe(1);
    expect(strikeScale(ORIN_FAR_M, KIND_GAIN.payoff, KIND_GAIN.farOff)).toBeCloseTo(far, 12);
    expect(strikeScale(80, KIND_GAIN.payoff, KIND_GAIN.farOff)).toBeCloseTo(far, 12);
    // about 4.9 dB under a payoff far off, inside section 2's far-off band (0.3 to 0.5)
    expect(20 * Math.log10(far)).toBeCloseTo(-4.86, 2);
    let last = 1;
    for (let d = ORIN_NEAR_M; d <= ORIN_FAR_M; d += 1) {
        const s = strikeScale(d, KIND_GAIN.payoff, KIND_GAIN.farOff);
        expect(s).toBeLessThanOrEqual(last);
        last = s;
    }
});

it('lowers the rack\'s rail with the lever\'s pull, not the brace-laying thud heard twice in a row', () => {
    const heard: MorningCue[] = [];
    const mill = playMorning('mill-morning', 41, { change() {}, sound: (c: MorningCue) => { heard.push(c); }, close() {} });
    const act = (id: string): void => {
        mill.hands().introduced = true;
        const action = mill.actions().find((a) => a.id === id);
        expect(action, `action ${id} among ${mill.actions().map((a) => a.id).join(' ')}`).toBeDefined();
        action!.act();
    };
    act('watch');
    mill.completeShow();
    act('next');
    for (const id of ['elm', 'rail', 'ash', 'rail', 'oak', 'rail']) act(id);
    expect(heard.filter((c) => c === 'brace-board-lay').length).toBe(3);
    heard.length = 0;
    act('releaseRack');
    expect(heard).toEqual(['bench-lever']);
});
