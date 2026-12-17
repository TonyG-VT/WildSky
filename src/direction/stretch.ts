import type { GameClock } from '../../library/rh-game-clock/index.ts';
import { canRestore, runner, type Checkpoint, type Event, type Runner, type Stage } from './runner.ts';
import { validateDestination, type Catalog, type Destination, type Scene, type WaitKinds } from './sheet.ts';

// The stage supplies the bell and walking companion. Meeting someone and
// finishing a particular line are distinct facts.
interface Facts {
    bellRang: boolean;
    rafiWithHim: boolean;
    metRafi: boolean;
    metMara: boolean;
    galeVisits: number;
    extraPulls?: number;
    catches?: number;
    approachCut?: boolean;
}
export interface StretchSave {
    version: 1;
    current: string;
    left: Checkpoint | null;
    scenes: Record<string, Checkpoint>;
    facts: Facts;
}

const tests: Record<string, (facts: Facts, saves: StretchSave['scenes']) => boolean> = {
    againAfterBell: f => f.bellRang,
    againLater: f => f.galeVisits > 1,
    againFirst: f => f.galeVisits === 1,
    arriveKnowsRafi: (_, saves) => !!saves['way-in.rafi']?.heard.includes('2.11'),
    arriveNewToRafi: (_, saves) => !saves['way-in.rafi']?.heard.includes('2.11'),
    arriveAfterMara: f => f.metMara,
    arriveNotMetMara: f => !f.metMara,
    metRafi: f => f.metRafi,
    rafiWithHim: f => f.rafiWithHim
};

export const stretchFacts: WaitKinds = Object.fromEntries(Object.keys(tests).map(wait => [wait, 'fact']));

export function stretchWaits(scene: Scene): WaitKinds {
    const kinds: WaitKinds = {};
    for (const beat of scene.beats) {
        kinds[beat.wait] = 'moment';
        if (beat.reentry) kinds[beat.reentry.wait] = 'moment';
    }
    for (const wait of Object.keys(tests)) kinds[wait] = 'fact';
    return kinds;
}

// Sheet 18 names the scaffold. Choose its cast here, when he actually
// arrives. Reaching the scaffold is still a moment on both Kick beats.
const scaffold: Destination = [{ scene: 'town.mara', wait: 'rafiWithHim' }, 'town.detour'];
const nameOf = (scene: Scene | Checkpoint) => scene.part + '.' + scene.visit;

export function firstStretch(scenes: Map<string, Scene>, catalog: Catalog, clock: GameClock, stage: Stage,
    options: { observe?: (event: Event) => void; save?: (value: StretchSave) => void; audible?: () => boolean; position?: () => number; draw?: () => number } = {}) {
    const byName = new Map([...scenes.values()].map(scene => [nameOf(scene), scene]));
    const mara = catalog.town?.mara;
    if (mara) validateDestination(scaffold, mara.waits);
    let facts: Facts = { bellRang: false, rafiWithHim: false, metMara: false, metRafi: false, galeVisits: 0 };
    let saves: StretchSave['scenes'] = {};
    let left: Checkpoint | null = null;
    let current = '', run: Runner | undefined;
    const fact = (wait: string) => tests[wait](facts, saves);
    const checkpoint = (): StretchSave => ({ version: 1, current, left, scenes: { ...saves }, facts: { ...facts } });
    const write = () => options.save?.(checkpoint());

    function resolve(destination: Destination): { name: string; saved?: Checkpoint } {
        for (const candidate of Array.isArray(destination) ? destination : [destination]) {
            if (typeof candidate !== 'string') {
                if (fact(candidate.wait)) return { name: candidate.scene };
            } else if (candidate === 'return') {
                if (left) return { name: nameOf(left), saved: left };
            } else if (candidate.endsWith('@saved')) {
                const name = candidate.slice(0, -6);
                if (saves[name]) return { name, saved: saves[name] };
            } else return { name: candidate };
        }
        throw Error('Missing return scene');
    }
    function open(name: string, saved?: Checkpoint, reload = false) {
        if (clock.paused) return false;
        if (!saved && name === 'town.mara') name = resolve(scaffold).name;
        const scene = byName.get(name);
        if (!scene) throw Error('Unknown scene ' + name);
        if (!reload) left = saves[current] ?? null;
        const exit = scene.exit.destination;
        if ((Array.isArray(exit) ? exit.at(-1) : exit) === 'return' && !left)
            throw Error('A return visit needs the scene he left');
        run?.destroy();
        current = name;
        if (!saved && name === 'way-in.gale-again') facts.galeVisits++;
        const callback = (line: string) => {
            if (name !== 'ferry.approach') return true;
            const rule = byName.get('ferry.greeting')?.callback;
            return !facts.approachCut && (rule?.line !== line || !!saves['ferry.greeting']?.heard.includes(rule.requires));
        };
        run = runner(scene, catalog[scene.part][scene.visit], clock, { ...stage, fact, callback }, {
            ...options,
            // The town in the distance pays off his original answer to Gale.
            choice: name === 'ferry.approach' ? saves['ferry.greeting']?.choice ?? undefined : undefined,
            epoch: (saves[name]?.epoch ?? 0) + 1,
            save(value) {
                const heard = [...new Set([...(saves[name]?.heard ?? []), ...value.heard])];
                saves[name] = { ...value, heard };
                if (name === 'way-in.rafi' && heard.includes('2.11')) facts.metRafi = true;
                if (name === 'roost.bell' && /^Pull[123]$/.test(value.resume)) facts.bellRang = true;
                write();
            }
        });
        if (options.observe) run.subscribe(options.observe);
        const ok = run.start(saved);
        if (saved && ok) {
            // A second reload can happen before the stage sends the fresh reentry gate.
            saves[name] = run.checkpoint();
            write();
        }
        return ok;
    }
    function compatible(name: string, saved: Checkpoint) {
        const scene = byName.get(name);
        return !!scene && !!saved && Array.isArray(saved.heard) && Number.isSafeInteger(saved.epoch) &&
            canRestore(scene, catalog[scene.part][scene.visit], saved);
    }
    return {
        get current() { return current; },
        get run() {
            if (!run) throw Error('No active visit');
            return run;
        },
        checkpoint,
        visit: (name: string) => open(name),
        revisit: (name: string) => open(name, saves[name]),
        reload(value: StretchSave) {
            if (run || clock.paused || value?.version !== 1 || !value.scenes?.[value.current] ||
                !value.facts || !Number.isSafeInteger(value.facts.galeVisits) || value.facts.galeVisits < 0 ||
                [value.facts.bellRang, value.facts.metMara, value.facts.metRafi, value.facts.rafiWithHim,
                    value.facts.approachCut ?? false].some(fact => typeof fact !== 'boolean') ||
                !Number.isSafeInteger(value.facts.extraPulls ?? 0) || (value.facts.extraPulls ?? 0) < 0 ||
                (value.facts.extraPulls ?? 0) > 7 || !Number.isSafeInteger(value.facts.catches ?? 0) ||
                (value.facts.catches ?? 0) < 0 || (value.current === 'way-in.gale-again' && !value.left) ||
                Object.entries(value.scenes).some(([name, saved]) => !compatible(name, saved)) ||
                (value.left && !compatible(nameOf(value.left), value.left))) return false;
            saves = { ...value.scenes };
            facts = { ...value.facts };
            left = value.left;
            return open(value.current, saves[value.current], true);
        },
        update(changes: Partial<Omit<Facts, 'galeVisits'>>) {
            Object.assign(facts, changes);
            if (run) write();
        },
        // The stage reports the action at the named beat, on its live event.
        act(event: string, name: string) {
            if (!run?.beat || event !== run.event || run.held) return false;
            const action = byName.get(current)!.actions[name];
            if (!action?.at.includes(run.beat) || !action.outcome.destination || !run.interrupt('away')) return false;
            facts.rafiWithHim = false;
            return open(action.outcome.destination);
        },
        settle(event: string, condition: string) {
            if (!run?.settle(event, condition)) return false;
            if (current === 'town.mara' || current === 'town.detour') facts.metMara = true;
            if (current === 'way-in.rafi') facts.metRafi = facts.rafiWithHim = true;
            const { name, saved } = resolve(byName.get(current)!.exit.destination);
            // Side visits cover Explore or Street. Exiting them restores the
            // underlying visit, never the first line of the job or walk.
            if (['ferry.early-horn', 'town.orin', 'town.bea'].includes(current))
                return open(name, saves[name]);
            return open(name, saved);
        },
        destroy() { run?.destroy(); }
    };
}
