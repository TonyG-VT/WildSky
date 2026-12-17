import excerpt from './horn.json';
import ferry from '../../content/story/beats/ferry.json';
import { loadScenes, type Bindings, type Catalog, type Scene } from './sheet.ts';
import script from '../parts/ferry/lines-data.json';
import { replies } from '../parts/ferry/lines-pictures.ts';

type Point = [number, number, number];
export interface Greeting extends Scene {
    cast: { child: Point; yaw: number; gale: Point; cloud: Point };
    view: { eye: Point; aim: Point; fov: number };
    paces: { slow: { turnDegPerSec: number; lead: number; gesture: number } };
    callback: { requires: string; line: string; moment: string };
}

// Stage words from Phase 1. Compare them to the file in both directions, independent of row order.
const helm = { trigger:'player.acted', wait:'helmReturn' } as const;
export const catalog: Catalog = { ferry: { greeting: {
    release: { camera:'follow', animation:'settle', sound:'quiet', caption:'clear', input:'steer' },
    beats: {
    Meet:   { reentry: helm, wait:'control',       trigger:'player.acted',  camera:'pair',   animation:'turn',   sound:'deck',   caption:'clear',   input:'steer' },
    Greet:  { wait:'framed',        trigger:'actor.arrived', camera:'pair',   animation:'greet',  sound:'1.01',   caption:'line',    input:'steer' },
    Choose: { reentry: helm, wait:'offer',         trigger:'line.ended',    camera:'follow', animation:'listen', sound:'quiet',  caption:'replies', input:'choose' },
    Ask:    { reentry: {trigger:'actor.arrived',wait:'committedView'}, needsChoice: true, wait:'committedView', trigger:'player.acted',  camera:'pair',   animation:'ask',    sound:'choice', caption:'line',    input:'steer' },
    React:  { reentry: helm, needsChoice: true, wait:'questionEnded', trigger:'line.ended',    camera:'pair',   animation:'react',  sound:'quiet',  caption:'clear',   input:'steer' },
    Answer: { needsChoice: true, wait:'landed',        trigger:'actor.arrived', camera:'pair',   animation:'answer', sound:'answer', caption:'line',    input:'steer' },
    Return: { reentry: {trigger:'player.acted',wait:'snapshotLoaded'}, needsChoice: true, wait:'answerEnded',   trigger:'line.ended',    camera:'follow', animation:'settle', sound:'deck',   caption:'clear',   input:'steer' }
} } } };

export function greeting(): Greeting {
    // The original deck study binds only the greeting, now one visit in the full part.
    const visits = ferry.visits.filter(visit => visit.visit === 'greeting');
    const scene = loadScenes(catalog, { 'ferry.json': { part: ferry.part, visits } }).get('ferry/greeting') as Greeting;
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
    if (![scene.view.fov, scene.paces.slow.turnDegPerSec, scene.paces.slow.lead, scene.paces.slow.gesture].every(n => Number.isFinite(n) && n > 0))
        throw Error('Invalid lens or pace');
    return scene;
}

// Dock through the press on the cord, from 02/first-stretch/beats/12-ferry-horn.json.
// Only this development excerpt ends at the handoff to Pull.
const settled = { trigger: 'actor.arrived', wait: 'backAndSettled' } as const;
export const hornBindings: Bindings = {
    release: catalog.ferry.greeting.release,
    beats: {
        Dock: { trigger:'actor.arrived', wait:'hornDockAhead', reentry:settled, camera:'overDeck', animation:'point', sound:'1.41', caption:'line', input:'steer' },
        Go: { asks:true, trigger:'actor.arrived', wait:'wheelAgain', reentry:settled, camera:'follow', animation:'walk', sound:'deck', caption:'clear', input:'steer' },
        Ready: { asks:true, trigger:'actor.arrived', wait:'hornReach', reentry:{trigger:'actor.arrived',wait:'hornBack'}, camera:'follow', animation:'idle', sound:'deck', caption:'clear', input:'steer' }
    }
};
export function hornVisit() {
    const visit = loadScenes({ ferry: { horn: hornBindings } }, { 'ferry.json': excerpt }).get('ferry/horn')!;
    const deck = greeting();
    // The existing gangway spot looks back toward the cord and helm.
    const child: Point = [2.6, 0, -1.8];
    const horn: Point = [...excerpt.cast.horn] as Point;
    const yaw = Math.atan2(horn[0] - child[0], horn[2] - child[2]) * 180 / Math.PI;
    return { ...visit, cast: { ...deck.cast, child, yaw, horn }, paces: deck.paces, view: deck.view };
}
export type DeckScene = Greeting | ReturnType<typeof hornVisit>;
