import type { Point3 } from '../core/child-pose.ts';
import { STRETCH_ZONES, type Zone } from '../game/stretch-walk.ts';
import type { Runner } from './runner.ts';
import type { StretchSave } from './stretch.ts';

// Feet and focus are different. The cord, a roof and the middle of a
// windmill are all good things to point at and bad places to stand.
// Deck metres ride with the ship. Island metres are already in world space.
export interface Way {
    space: 'deck' | 'island';
    who: string;
    place: Point3;
    lookAt: Point3;
    via?: Point3[];
}

const deck = (who: string, place: Point3, lookAt: Point3): Way => ({ space: 'deck', who, place, lookAt });
const island = (who: string, place: Point3, lookAt: Point3): Way => ({ space: 'island', who, place, lookAt });

// Approach the visible side of a solid. Offsets are relative to the
// actual trigger, so moving it moves the standing point and focus together.
function from(id: Zone, dx = 0, dy = 0, dz = 0): Point3 {
    const [x,y,z] = STRETCH_ZONES[id].centre;
    return [x + dx, y + dy, z + dz];
}

const z = {
    steps: deck('steps', [-2.82,2.1,1.81], [.3,0,1.94]),
    helm: deck('gale', from('helm',.31,0,-1.47), from('helm',0,1.2)),
    bow: deck('bow', from('bow'), [833.9764,50.2398,56.0246]),
    tassel: deck('tassel', from('bow',-.1,0,-.6), [5.5,.17,.2]),
    rail: deck('bow', from('bow',0,0,1), [780.2909,250.5384,-254.5295]),
    horn: deck('horn', from('horn',.236,-1.23,.27), from('horn')),
    pier: deck('pier', from('pier',0,0,-.35), from('pier',0,0,-1)),
    dock: island('gale', from('dock',.4,0,.9), from('dock',0,1.2)),
    gap: island('gap', from('gap',1.18,.05), from('landing')),
    planks: island('gapFar', from('landing'), from('landing')),
    crates: island('bankCrates', from('crates',2.3,-1.2), from('crates',-1.2,.6)),
    bank: island('bankTop', from('slide',-.3), from('foot')),
    rafi: island('rafi', from('foot'), from('rafi',0,1.1)),
    path: island('rafi', [6.35,0,9], [6.45,1.1,5]),
    mill: island('windmill', from('mill',4,.24,1.8), from('mill')),
    mara: island('mara', from('scaffold'), from('scaffold',1.95,6.56,-.45)),
    bea: island('bea', from('bea',-2.8,0,-.2), from('bea',0,1.1)),
    orin: island('orin', from('orin',1.6,0,1.1), from('orin',0,1.1)),
    roost: island('roost', from('roost'), from('perches')),
    perches: island('rafi', from('perches',0,-.7878,1.9), [.6,1.21,.9]),
    yard: island('rafi', from('roost'), [-1,1.21,.5]),
    rope: island('rope', from('rope',-.27,-.928,.335), from('rope')),
    ask: island('rafi', [-1.3,.012,1.9], [-2.43,1.2,.64]),
    roof: island('roofSpot', [-4.6,.012,2.6], [-21.535,3.611,-1.75])
};

const backTo: Record<string, Way> = {
    'ferry.greeting': z.helm, 'ferry.job': z.helm, 'ferry.early-horn': z.horn,
    'ferry.tassel': z.tassel, 'ferry.loom': z.helm, 'ferry.name': z.helm,
    'ferry.islands': z.rail, 'ferry.horn': z.horn, 'way-in.rafi': z.rafi,
    'way-in.gale-again': z.dock, 'town.bea': z.bea, 'town.orin': z.orin,
    'town.mara': z.mara, 'town.detour': z.mara, 'roost.arrive': z.yard,
    'roost.bell': z.rope, 'roost.ask': z.ask
};

type Story = Pick<StretchSave, 'current' | 'facts' | 'left'>;
type Now = { held?: Runner['held']; playing?: string | null; busy?: boolean; at?: Point3 };

function destination({ current, facts, left }: Story, beat: string): Way | null {
    switch (current + '.' + beat) {
        case 'ferry.aboard.Dawn': case 'ferry.aboard.Stand': return z.steps;
        case 'ferry.job.Explore': case 'ferry.early-horn.Rest': return z.bow;
        case 'ferry.early-horn.Ready1': case 'ferry.early-horn.Ready2': case 'ferry.early-horn.Ready3':
        case 'ferry.horn.Go': case 'ferry.horn.Ready': return z.horn;
        case 'ferry.tassel.Up': return z.helm;
        case 'ferry.islands.Walk': return z.rail;
        case 'ferry.dock.Gate': return z.pier;
        case 'way-in.gap.Gate': case 'way-in.gap.Tell': return z.gap;
        case 'way-in.gap.Ready': return z.planks;
        case 'way-in.climb.Crates': return z.crates;
        case 'way-in.climb.Top': return z.bank;
        case 'way-in.climb.Slide': return z.rafi;
        case 'way-in.rafi.Off': return z.path;
        case 'way-in.gale-again.Away': {
            // On the dock, resume the interrupted job, even on a second visit.
            if (!left) return null;
            const prior = left.part + '.' + left.visit;
            return destination({ current: prior, facts, left: null }, left.resume) ?? backTo[prior] ?? null;
        }
        case 'town.walk.Street': case 'town.bea.Again': case 'town.orin.Free':
            return facts.metMara ? z.roost : z.mill;
        case 'town.mara.Down': case 'town.detour.Down': return z.roost;
        case 'roost.alone.Come': return z.perches;
        // A saved Board reselects Turn once Mara has sent him back.
        case 'roost.arrive.Windmill': return facts.metMara ? null : z.mill;
        case 'roost.bell.Rope': case 'roost.bell.Ready1': case 'roost.bell.Ready2':
        case 'roost.bell.Ready3': return z.rope;
        case 'roost.bell.Decide': return island('chalk', z.rope.place, [-1.788,.82,.55]);
        case 'roost.ask.Go': return z.roof;
        default: return null;
    }
}

/** Read the live beat, not the saved resume point (often a different line).
 * A held conversation needs a way back. An active one needs no directions. */
export function wayOn(story: Story, beat: string | undefined, now: Now = {}): Way | null {
    if (!beat || now.busy || now.playing || now.held === 'reload') return null;
    const goal = now.held ? backTo[story.current] : destination(story, beat);
    if (!goal) return null;
    // The foot of the stairs comes first on Up, even from under the wheel.
    // Keep the actual arrival point on the upper deck for the helm gate.
    if (goal === z.helm && (!now.at || now.at[1] < 1.94)) {
        return { ...goal, via: [z.steps.lookAt, z.steps.place] };
    }
    return goal;
}
