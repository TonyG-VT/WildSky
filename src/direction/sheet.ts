import { ladder } from './help.ts';

// A part may have one visit (the lab format) or a list of visits with independent routes.
export const channels = ['camera', 'animation', 'sound', 'caption', 'input'] as const;
export type Channel = typeof channels[number];
export type Commands = Record<Channel, string>;
export type Trigger = 'line.ended' | 'actor.arrived' | 'player.acted' | 'sound.ended';
export interface Gate { trigger: Trigger; wait: string }
export interface Beat extends Commands, Gate {
    id: string;
    reentry?: Gate & { source: string };
    nextWithChoice?: string;
    resumeFromNextOn?: 'commit' | 'line.ended';
    next?: string | null;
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
    first: string;
    beats: Beat[];
    release: Commands;
    exit: { help: string };
    silence: 'hold';
    wrong: 'retry';
    pairs: Record<string, string>;
    lines: Record<string, Line>;
    actions: Record<string, {
        at: string[]; event: string;
        outcome: { mode: string; to?: string; routes?: Record<string, string>; choice?: string; after?: 'line.ended' };
    }>;
}

// Bindings are the stage's independent vocabulary. They never supply successors.
export interface Bindings {
    release: Commands;
    beats: Record<string, Commands & Gate & { reentry?: Gate; needsChoice?: boolean; asks?: boolean }>;
}
export type Catalog = Record<string, Record<string, Bindings>>;
// The first sentence is the only machine-readable part. A dot inside an
// ID (4.T01, roost.plus0) is not the end of the list.
export function helpLines(scene: Pick<Scene, 'exit' | 'lines'>) {
    const text = scene.exit.help;
    if (!text.startsWith('Help lines, in order:')) return [];
    const match = /^Help lines, in order:\s*(.*?)(?:\.(?=\s|$)|$)/.exec(text);
    const ids = match?.[1].split(',').map(id => id.trim()) ?? [];
    if (!ids.length || ids.length > ladder.length || ids.some(id => !id || !Object.hasOwn(scene.lines, id)))
        throw Error('Invalid help list');
    return ids;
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
                    a.outcome.mode === 'advance' && a.outcome.choice && (a.outcome.routes?.[row.id] ?? a.outcome.to) === row.next);
            if (!valid || !row.next) throw Error('Invalid resumeFromNextOn for ' + row.id);
        }
        const restore = actions.filter(a => a.event === 'reload' && a.at.includes(row.id));
        const rule = restore[0]?.outcome;
        if (restore.length !== 1 || rule.mode !== 'restore' || (rule.routes?.[row.id] ?? rule.to) !== row.resume)
            throw Error('Invalid reload destination for ' + row.id);
        const incoming = scene.beats.filter(b => b.next === row.id);
        if (!row.source || incoming.length !== row.incoming.length || incoming.some(b => !row.incoming.includes(b.id)))
            throw Error('Inconsistent incoming edges for ' + row.id);
        if (row.next == null ? !row.until : !!row.until) throw Error('Inconsistent exit event for ' + row.id);
    }
    const reachable = new Set<string>();
    let id: string | null = scene.first;
    while (id !== null && !reachable.has(id)) {
        const row: Beat | undefined = rows.get(id);
        if (!row || !rows.has(row.resume)) throw Error('Unknown beat or recovery point at ' + id);
        reachable.add(id);
        id = row.next ?? null;
    }
    if (reachable.size !== rows.size || !rows.size) throw Error('Unreachable beat in ' + scene.visit);
    for (const key of channels) {
        if (scene.release[key] !== bindings.release[key]) throw Error('Unknown release ' + key);
    }
    if (scene.silence !== 'hold' || scene.wrong !== 'retry') throw Error('Unknown recovery policy');
    for (const [name, line] of Object.entries(scene.lines)) {
        if (!line.source?.trim() || !['owner','plan','game','lab','new, for the owner to judge'].includes(line.sourceKind) || !line.text?.trim() || !line.file ||
            !line.speaker || !line.listener || !line.caption || line.words.some(w => /\s/.test(w[0])) || line.words.map(w => w[0]).join(' ') !== line.text ||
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
        if (outcome.mode === 'advance' && at.some(id => rows.get(id)!.next !== (outcome.routes?.[id] ?? outcome.to)))
            throw Error('Action disagrees with next beat');
    }
    return rows;
}

export function loadScenes(catalog: Catalog, files = import.meta.glob<unknown>('/content/story/beats/*.json',
    { eager: true, import: 'default' })) {
    const scenes = new Map<string, Scene>();
    for (const [path, data] of Object.entries(files)) {
        const part = path.split('/').pop()!.slice(0,-5);
        const raw = data as Scene & { visits?: Scene[] };
        if (!raw || raw.part !== part || !Object.hasOwn(catalog, part)) throw Error('Unbound sheet ' + path);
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
    return scenes;
}
