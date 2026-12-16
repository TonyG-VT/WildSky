import { loadScenes, type Catalog, type Scene } from './sheet.ts';
import script from '../parts/ferry/lines-data.json';
import { replies } from '../parts/ferry/lines-pictures.ts';

type Point = [number, number, number];
export interface Greeting extends Scene {
    cast: { child: Point; yaw: number; gale: Point; cloud: Point };
    view: { eye: Point; aim: Point; fov: number };
    paces: { middle: { turnDegPerSec: number; gesture: number } };
    callback: { requires: string; line: string; moment: string };
}

// Stage words from Phase 1. Compare them to the file in both directions, independent of row order.
export const catalog: Catalog = { ferry: { greeting: {
    release: { camera:'follow', animation:'settle', sound:'quiet', caption:'clear', input:'steer' },
    beats: {
    Meet:   { wait:'control',       trigger:'player.acted',  camera:'pair',   animation:'turn',   sound:'deck',   caption:'clear',   input:'steer' },
    Greet:  { wait:'framed',        trigger:'actor.arrived', camera:'pair',   animation:'greet',  sound:'1.01',   caption:'line',    input:'steer' },
    Choose: { wait:'offer',         trigger:'line.ended',    camera:'follow', animation:'listen', sound:'quiet',  caption:'replies', input:'choose' },
    Ask:    { needsChoice: true, wait:'committedView', trigger:'player.acted',  camera:'pair',   animation:'ask',    sound:'choice', caption:'line',    input:'steer' },
    React:  { needsChoice: true, wait:'questionEnded', trigger:'line.ended',    camera:'pair',   animation:'react',  sound:'quiet',  caption:'clear',   input:'steer' },
    Answer: { needsChoice: true, wait:'landed',        trigger:'actor.arrived', camera:'pair',   animation:'answer', sound:'answer', caption:'line',    input:'steer' },
    Return: { needsChoice: true, wait:'answerEnded',   trigger:'line.ended',    camera:'follow', animation:'settle', sound:'deck',   caption:'clear',   input:'steer' }
} } } };

export function greeting(): Greeting {
    const scene = loadScenes(catalog).get('ferry/greeting') as Greeting;
    if (scene.callback.requires !== '1.05' || scene.callback.line !== '1.38' || scene.callback.moment !== 'M040' ||
        Object.keys(scene.lines).length !== 7) throw Error('Invalid greeting lines or callback');
    const pairs = {'1.02':'1.05', '1.03':'1.06', '1.04':'1.07'};
    if (Object.keys(scene.pairs).length !== 3 || Object.entries(pairs).some(([id, answer]) =>
        !replies[id] || scene.pairs[id] !== answer)) throw Error('Unbound ferry reply');
    const actions = Object.values(scene.actions).filter(a => a.event === 'commit' && a.outcome.mode === 'advance');
    if (actions.length !== 3 || Object.keys(pairs).some(id => !actions.some(a => a.outcome.choice === id)))
        throw Error('Missing or repeated ferry action');
    for (const id of ['1.01', ...Object.keys(pairs), ...Object.values(pairs)]) {
        const line = scene.lines[id], original = script.lines.find(row => row.id === id);
        const speaker = Object.hasOwn(pairs, id) ? 'child' : 'gale';
        if (!line || line.caption !== id || line.interruption !== 'restart' || line.speaker !== speaker || line.listener !== (speaker === 'child' ? 'gale' : 'child') ||
            line.file !== 'clips/' + speaker + '/' + id + '.ogg' || original?.everyLevel.text !== line.text ||
            line.subject !== (id === scene.callback.requires ? 'cloud' : null)) throw Error('Ferry line mismatch ' + id);
    }
    for (const p of [scene.cast.gale, scene.cast.child, scene.cast.cloud, scene.view.eye, scene.view.aim])
        if (p.length !== 3 || !p.every(Number.isFinite)) throw Error('Invalid ferry mark');
    if (![scene.view.fov, scene.paces.middle.turnDegPerSec, scene.paces.middle.gesture].every(n => Number.isFinite(n) && n > 0))
        throw Error('Invalid lens or pace');
    return scene;
}
