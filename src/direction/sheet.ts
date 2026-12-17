import { ladder } from './help.ts';

// A part may have one visit (the lab format) or a list of visits with independent routes.
export const channels = ['camera', 'animation', 'sound', 'caption', 'input'] as const;
export type Channel = typeof channels[number];
export type Commands = Record<Channel, string>;
export type Trigger = 'line.ended' | 'actor.arrived' | 'player.acted' | 'sound.ended';
export type BeatTarget = string | string[];
export type ExitCandidate = string | { scene: string; wait: string };
export type Destination = string | ExitCandidate[];
export type WaitKinds = Record<string, 'fact' | 'moment'>;
export interface Gate { trigger: Trigger; wait: string }
export interface Beat extends Commands, Gate {
    id: string;
    reentry?: Gate & { source: string };
    nextWithChoice?: string;
    resumeFromNextOn?: 'commit' | 'line.ended';
    next?: BeatTarget | null;
    incoming: string[];
    source: string;
    until?: string;
    resume: string;
}
export interface Line {
    speaker: string;
    listener: string;
    text: string;
    file: string;
    source: string;
    sourceKind: 'owner' | 'plan' | 'game' | 'lab' | 'new, for the owner to judge';
    caption: string;
    wait: string;
    words: [string, number, number][];
    captionStarts?: Record<number, number>;
    start: number;
    end: number;
    last: number;
    duration: number;
    subject: string | null;
    reaction: string;
    interruption: 'restart' | 'carry' | 'cancel';
    priority: 'voice';
    heard: string;
    replay: string;
    captionSource?: string;
}
export interface Scene {
    format: 'wildsky/beats@1';
    part: string;
    variant: string;
    readVersions: number[];
    visit: string;
    revision: number;
    saveVersion: number;
    first: BeatTarget;
    beats: Beat[];
    release: Commands;
    exit: { help: string; destination: Destination };
    silence: 'hold';
    wrong: 'retry';
    callback?: { moment: string; requires: string; line: string };
    pairs: Record<string, string>;
    lines: Record<string, Line>;
    proposals?: { field: string; basis: string }[];
    actions: Record<string, {
        at: string[]; event: string; devices?: { keyboard: string }; answer?: { sound: string | null };
        outcome: { mode: string; destination?: string; to?: string; routes?: Record<string, string>; choice?: string; after?: 'line.ended' };
    }>;
}

// Bindings are the stage's independent vocabulary. They never supply successors.
export interface Bindings {
    // Unclassified stage cues are moments. Only explicit facts may select a branch.
    waits?: WaitKinds;
    release: Commands;
    beats: Record<string, Commands & Gate & { reentry?: Gate; needsChoice?: boolean; asks?: boolean }>;
}
export type Catalog = Record<string, Record<string, Bindings>>;
// The first sentence is the only machine-readable part. A dot inside an
// ID (4.T01, roost.plus0) is not the end of the list.
export function helpLines(scene: { exit: { help: string }; lines: Scene['lines'] }) {
    const text = scene.exit.help;
    if (!text.startsWith('Help lines, in order:')) return [];
    const match = /^Help lines, in order:\s*(.*?)(?:\.(?=\s|$)|$)/.exec(text);
    const ids = match?.[1].split(',').map(id => id.trim()) ?? [];
    if (!ids.length || ids.length > ladder.length || ids.some(id => !id || !Object.hasOwn(scene.lines, id)))
        throw Error('Invalid help list');
    return ids;
}

const plain = (value: unknown): boolean =>
    typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(value);

export function validateDestination(destination: Destination, waits: WaitKinds = {}) {
    const candidates = Array.isArray(destination) ? destination : [destination];
    if (!plain(candidates.at(-1))) throw Error('Exit needs a plain scene or return as default');
    for (const candidate of candidates.slice(0, -1)) {
        if (typeof candidate === 'string') {
            if (candidate === 'return') continue;
            if (plain(candidate)) throw Error('Exit candidates must wait on a fact');
            if (!candidate.endsWith('@saved') || !plain(candidate.slice(0, -6)) ||
                candidate === 'return@saved') throw Error('Invalid exit ' + candidate);
        } else if (!candidate || !plain(candidate.scene) || candidate.scene === 'return' || waits[candidate.wait] !== 'fact') {
            throw Error('Exit candidates must wait on a fact');
        }
    }
}

// Incoming only describes named, ordinary paths. Recovery can make a named
// path reachable but cannot supply a missing predecessor.
function checkPaths(scene: Scene, rows: Map<string, Beat>, bindings: Bindings) {
    const incoming = new Map([...rows.keys()].map(id => [id, new Set<string>()]));
    const edges = new Map<string, string[]>();
    function targets(value: BeatTarget) {
        const ids = Array.isArray(value) ? value : [value];
        if (!plain(ids.at(-1)) || !rows.has(ids.at(-1)!)) throw Error('Unknown beat or missing default');
        if (new Set(ids).size !== ids.length) throw Error('Duplicate beat in list');
        for (const id of ids.slice(0, -1)) {
            const beat = rows.get(id);
            if (!beat) throw Error('Unknown beat ' + id);
            if (bindings.waits?.[beat.wait] !== 'fact') throw Error(id + ' must wait on a fact');
        }
        return ids;
    }
    const first = targets(scene.first);
    for (const beat of rows.values()) {
        const next = beat.next == null ? [] : targets(beat.next);
        for (const id of next) incoming.get(id)!.add(beat.id);
        const paths = [...next, beat.resume];
        if (beat.nextWithChoice) paths.push(beat.nextWithChoice);
        edges.set(beat.id, paths);
    }
    for (const {at, outcome} of Object.values(scene.actions)) {
        for (const id of at) {
            if (outcome.to) incoming.get(outcome.to)!.add(id);
            const dest = outcome.to ?? outcome.routes?.[id];
            if (dest) edges.get(id)!.push(dest);
        }
    }
    for (const [id, from] of incoming) {
        const row = rows.get(id)!;
        if (!first.includes(id) && ![...from].some(other => other !== id)) throw Error('Nothing names beat ' + id);
        if (!row.source || from.size !== row.incoming.length || [...from].some(other => !row.incoming.includes(other)))
            throw Error('Inconsistent incoming edges for ' + id);
    }
    const reachable = new Set<string>(), queue = [...first];
    while (queue.length) {
        const id = queue.pop()!;
        if (reachable.has(id)) continue;
        reachable.add(id);
        queue.push(...edges.get(id)!);
    }
    if (reachable.size !== rows.size) throw Error('Unreachable beat in ' + scene.visit);
}

export function bind(scene: Scene, bindings: Bindings) {
    const rows = new Map<string, Beat>();
    for (const row of scene.beats) {
        if (!row.id || rows.has(row.id)) throw Error('Duplicate or empty beat ' + row.id);
        if (!Object.hasOwn(bindings.beats, row.id)) throw Error('No binding for ' + row.id);
        for (const key of ['trigger', 'wait', ...channels] as const) {
            if (!row[key] || bindings.beats[row.id][key] !== row[key]) throw Error('Unbound ' + row.id + '.' + key);
        }
        const gate = row.reentry, supported = bindings.beats[row.id].reentry;
        if (gate ? !gate.source || !supported || !['player.acted','actor.arrived'].includes(gate.trigger) ||
            supported.trigger !== gate.trigger || supported.wait !== gate.wait ||
            (row.trigger === gate.trigger && row.wait === gate.wait) : supported)
            throw Error('Invalid reentry for ' + row.id);
        rows.set(row.id, row);
    }
    for (const id of Object.keys(bindings.beats)) if (!rows.has(id)) throw Error('No sheet beat for ' + id);
    helpLines(scene);
    const actions = Object.values(scene.actions);
    for (const row of rows.values()) {
        if (!rows.get(row.resume)?.reentry || (row.nextWithChoice !== undefined &&
            (!rows.get(row.nextWithChoice)?.reentry || !bindings.beats[row.nextWithChoice].needsChoice)))
            throw Error('Missing recovery gate for ' + row.id);
        if (row.resumeFromNextOn !== undefined) {
            const valid = row.resumeFromNextOn === 'line.ended' ? row.caption === 'line' :
                row.resumeFromNextOn === 'commit' && actions.some(a => a.event === 'commit' && a.at.includes(row.id) &&
                    a.outcome.mode === 'advance' && a.outcome.choice && [row.next].flat().some(id =>
                        id !== undefined && id === (a.outcome.routes?.[row.id] ?? a.outcome.to)));
            if (!valid || !row.next) throw Error('Invalid resumeFromNextOn for ' + row.id);
        }
        const restore = actions.filter(a => a.event === 'reload' && a.at.includes(row.id));
        const rule = restore[0]?.outcome;
        if (restore.length !== 1 || rule.mode !== 'restore' || (rule.routes?.[row.id] ?? rule.to) !== row.resume)
            throw Error('Invalid reload destination for ' + row.id);
        if (row.next == null ? !row.until : !!row.until) throw Error('Inconsistent exit event for ' + row.id);
    }
    validateDestination(scene.exit.destination, bindings.waits);
    for (const key of channels) {
        if (scene.release[key] !== bindings.release[key]) throw Error('Unknown release ' + key);
    }
    if (scene.silence !== 'hold' || scene.wrong !== 'retry') throw Error('Unknown recovery policy');
    for (const [name, line] of Object.entries(scene.lines)) {
        // The title's spoken UI takes include a final stop absent from the button label.
        const spoken = line.words.map(w => w[0]).join(' ');
        const label = line.speaker === 'voice' && name.startsWith('ui.') && spoken === line.text + '.';
        if (!line.source?.trim() || !['owner','plan','game','lab','new, for the owner to judge'].includes(line.sourceKind) || !line.text?.trim() || !line.file ||
            !line.speaker || !line.listener || !line.caption || line.words.some(w => /\s/.test(w[0])) || (!label && spoken !== line.text) ||
            !(0 <= line.start && line.start < line.last && line.last <= line.end && line.end <= line.duration) ||
            line.words.some(([,a,b], i) => !(a >= (line.words[i-1]?.[2] ?? 0) && b > a && b <= line.end)))
            throw Error('Invalid line ' + name);
        for (const [index, start] of Object.entries(line.captionStarts ?? {})) {
            const i = Number(index);
            if (!line.words[i] || !(start >= (line.words[i-1]?.[2] ?? 0) && start < line.words[i][2]))
                throw Error('Invalid caption cue ' + name);
        }
    }
    for (const row of scene.beats) {
        if (row.caption !== 'line') continue;
        const ids = row.sound === 'choice' ? Object.keys(scene.pairs) :
            row.sound === 'answer' ? Object.values(scene.pairs) : [row.sound];
        if (!ids.length || ids.some(id => !Object.hasOwn(scene.lines, id) || scene.lines[id].wait !== row.wait))
            throw Error('Unbound line at ' + row.id);
    }
    for (const [choice, answer] of Object.entries(scene.pairs))
        if (!Object.hasOwn(scene.lines, choice) || !Object.hasOwn(scene.lines, answer)) throw Error('Broken pair ' + choice);
    for (const { at, event, outcome } of actions) {
        if ('wait' in outcome || event === 'preview' || (outcome.to && outcome.routes) ||
            (event === 'silence' && outcome.mode !== 'stay')) throw Error('Invalid action outcome');
        if (at.some(id => !rows.has(id)) || (outcome.to && !rows.has(outcome.to))) throw Error('Unknown action beat');
        if (outcome.after !== undefined && (event !== 'skip' || outcome.after !== 'line.ended' ||
            !['stay','suspend'].includes(outcome.mode) || outcome.routes || outcome.to ||
            at.some(id => !rows.get(id)!.next || rows.get(id)!.caption !== 'line')))
            throw Error('Invalid tail action');
        for (const [id, dest] of Object.entries(outcome.routes ?? {})) {
            if (!at.includes(id) || !rows.has(id) || !rows.has(dest) || (outcome.mode === 'restore' && rows.get(id)!.resume !== dest))
                throw Error('Invalid recovery route ' + id);
        }
        if (outcome.choice && !Object.hasOwn(scene.pairs, outcome.choice)) throw Error('Unknown choice');
        if (outcome.destination !== undefined && (outcome.mode !== 'suspend' || !plain(outcome.destination) ||
            outcome.destination === 'return' || outcome.to || outcome.routes)) throw Error('Invalid detour');
        if (outcome.mode === 'advance' && at.some(id => !(outcome.routes?.[id] ?? outcome.to)))
            throw Error('Missing action destination');
    }
    checkPaths(scene, rows, bindings);
    return rows;
}

export function loadScenes(catalog: Catalog, files = import.meta.glob<unknown>('/content/story/beats/*.json',
    { eager: true, import: 'default' })) {
    const scenes = new Map<string, Scene>();
    for (const [path, data] of Object.entries(files)) {
        const stem = path.split('/').pop()!.slice(0,-5);
        const raw = data as Scene & { visits?: Scene[] };
        const part = raw?.part;
        // The authoring kit emits one NN-part-visit.json per scene. Bundles
        // and the deck examples retain their original part.json names.
        const numbered = /^\d\d-/.test(stem) && !raw?.visits && stem.slice(3) === part + '-' + raw?.visit;
        if (!raw || (stem !== part && !numbered) || !Object.hasOwn(catalog, part)) throw Error('Unbound sheet ' + path);
        for (const visit of raw.visits ?? [raw]) {
            if (visit.part !== part) throw Error('Visit belongs to a different part');
            const scene = { ...visit, part };
            const key = part + '/' + scene.visit;
            if (scene.format !== 'wildsky/beats@1' || !scene.variant || !scene.readVersions?.includes(scene.saveVersion) ||
                !scene.visit || scenes.has(key) || !Number.isInteger(scene.saveVersion) || scene.saveVersion < 1 ||
                !Number.isInteger(scene.revision) || scene.revision < 1 || !Object.hasOwn(catalog[part], scene.visit))
                throw Error('Unknown or duplicate visit ' + key);
            bind(scene, catalog[part][scene.visit]);
            scenes.set(key, scene);
        }
    }
    for (const [part, visits] of Object.entries(catalog))
        for (const id of Object.keys(visits))
            if (!scenes.has(part + '/' + id)) throw Error('No sheet for ' + part + '/' + id);
    // Single exits may hand off outside this part (including development excerpts).
    // Every scene selected by a list or detour must be present in this run.
    const names = new Set([...scenes.values()].map(s => s.part + '.' + s.visit));
    for (const scene of scenes.values()) {
        const exit = scene.exit.destination;
        const targets = Array.isArray(exit) ? exit.map(c => typeof c === 'string' ? c.replace(/@saved$/, '') : c.scene) : [];
        for (const { outcome } of Object.values(scene.actions)) if (outcome.destination) targets.push(outcome.destination);
        for (const target of targets) if (target !== 'return' && !names.has(target)) throw Error('Unknown scene ' + target);
    }
    return scenes;
}
