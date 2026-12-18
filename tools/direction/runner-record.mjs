// Unsealed wiring evidence. Use the real controller and clock, substituting
// only the stage: headless arrival and media ends are observations, not a
// claim about elapsed time, the picture or the audible browser mix.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { catalog } from '../../src/direction/bindings.ts';
import { loadPlay, play } from '../../src/direction/play.ts';
import { marked } from './markers.mjs';
import { proofDir } from './used.mjs';

const read = path => JSON.parse(readFileSync(path, 'utf8'));

export function record() {
    const parts = read('content/story/run.json').parts.filter(part => !marked(part)).map(part => part.id);
    const files = Object.fromEntries(parts.map(id => [id + '.json', read('content/story/beats/' + id + '.json')]));
    const scenes = loadPlay(files);
    const events = [], captions = new Set(), visits = new Set();
    const sheets = [...scenes.values()].map(({ part, visit }) =>
        ({ part, visit, bindings: Object.keys(catalog[part][visit].beats) }));

    // The first three routes start at the title. Rehearse the later big-bell
    // return separately, without crediting the counting pulls for it.
    let dockSave;
    function walk(route, index, saved) {
        const clock = new GameClock();
        const stops = new Set();
        const seenParts = new Set();
        let draw = 0;
        const game = play(scenes, clock, {
            camera() {}, animation() {}, input() {}, sound() {},
            caption(_, entry) {
                if (entry.kind !== 'beat.enter') return;
                const { part, visit, line } = entry;
                events.push({ ...entry, route });
                visits.add(part);
                seenParts.add(part);
                if (line) captions.add(scenes.get(part + '/' + visit).lines[line].caption);
            }
        }, { audible: () => true, draw: () => draw });
        const once = name => !stops.has(name) && !!stops.add(name);
        function next() {
            const { current, run, actions, scene } = game;
            const here = current + '/' + run.beat;
            if (run.held) return game.arrived(run.event);
            if (index === 0) {
                if (here === 'ferry.job/Explore' && once('horn')) return game.act('reachTheHorn');
                if (here === 'way-in.gap/Ready' && (once('first') || once('later'))) return game.dock();
                if (here === 'town.walk/Street') {
                    if (once('orin')) return game.act('stopByOrin');
                    if (once('bea')) return game.act('stopByBea');
                }
                if (here === 'roost.bell/Rest' && once('afterBell')) {
                    assert.equal(game.checkpoint().facts.bellRang, false);
                    if (!game.dock()) return false;
                    dockSave = game.checkpoint();
                    return true;
                }
            }
            if (route === 'roost-first' && here === 'town.walk/Street') return game.act('goToTheRoost');
            if (route === 'alone' && here === 'way-in.rafi/Run')
                return game.act('walkAway') && game.leaveRafi();
            if (here === 'roost.arrive/Windmill') return game.act('goToMara');
            if (run.playing) return game.ended(run.event);
            if (run.upcoming?.trigger === 'sound.ended') return game.ended(run.event, 'sound.ended');
            if (!game.needsInput) return game.arrived(run.event);
            const choices = actions.filter(name => scene.actions[name].outcome.mode === 'advance');
            const action = choices[index % choices.length];
            assert.ok(action, 'Missing productive action at ' + here);
            return game.act(action);
        }
        assert.ok(game.start(saved));
        if (saved) {
            assert.ok(game.arrived(game.run.event));
            assert.equal(game.current + '/' + game.run.beat, 'way-in.gale-again/TurnAfterBell');
        }
        while (!game.done) {
            assert.ok(++draw < 500 && next(), 'Blocked at ' + game.current + '/' + game.run.beat + ' on ' + route);
            clock.advance(1);
        }
        assert.deepEqual([...seenParts], saved ? ['way-in', 'roost'] : parts, 'Part order on ' + route);
        game.destroy();
    }
    walk('together', 0);
    walk('roost-first', 1);
    walk('alone', 2);
    assert.ok(dockSave);
    walk('saved-big-bell', 1, { ...dockSave, facts: { ...dockSave.facts, bellRang: true } });
    const fired = new Set(events.map(e => [e.part, e.visit, e.beat].join('/')));
    for (const { part, visit, bindings } of sheets) for (const id of bindings) {
        const name = [part, visit, id].join('/');
        assert.ok(fired.has(name), 'No entry at ' + name);
    }
    return { sheets, events, captions: [...captions], visits: [...visits] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const runner = record();
    const dir = proofDir();
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'runner.json'), JSON.stringify(runner, null, 2) + '\n');
    console.log('runner:', runner.sheets.length, 'visits,', runner.events.length, 'entries,',
        runner.captions.length, 'captions across', runner.visits.join(', '));
}
