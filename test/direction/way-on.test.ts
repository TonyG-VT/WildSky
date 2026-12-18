import { expect, it } from 'vitest';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import type { Point3 } from '../../src/core/child-pose.ts';
import { catalog } from '../../src/direction/bindings.ts';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { loadPlay, play, observe, type ArrivalFrame } from '../../src/direction/play.ts';
import type { StretchSave } from '../../src/direction/stretch.ts';
import { wayOn, type Way } from '../../src/direction/way-on.ts';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';
import { atHelm, stretchArrivals, type Zone } from '../../src/game/stretch-walk.ts';
import { deckWalk } from '../../src/parts/ferry/walk-board.mjs';

const scenes = loadPlay();
const facts = { metRafi: false, rafiWithHim: false, metMara: false, bellRang: false, galeVisits: 0 };
const story = (current: string) => ({ current, facts, left: null });
const cast = (key: string) => (scenes.get(key) as unknown as { cast: Record<string,Point3> }).cast;
const distance = (a: Point3, b: Point3) => Math.hypot(a[0]-b[0], a[2]-b[2]);

// Independent of the module's beat names. Read the actual next gate the
// game is waiting on, or the exit condition for the last beat of a visit.
const waits: Record<string,string> = {
    firstMove: 'steps', bowSettled: 'bow', atHelm: 'gale', hornReach: 'horn', cordPress: 'horn',
    dockOpen: 'pier', deckFree: 'bow', gapAtGate: 'gap', gapSeen: 'gap', gapLeap: 'gapFar', climbGrab: 'bankCrates',
    climbLetGo: 'bankTop', climbAtFoot: 'rafi', rafiOnHerWay: 'rafi', townAtScaffold: 'windmill', beaLeft: 'windmill',
    orinLeft: 'windmill', maraAtRoost: 'roost', detourAtRoost: 'roost', arriveAfterMara: 'windmill',
    aloneAtPerches: 'rafi', bellTakeRope: 'rope', bellPullPress: 'rope', bellDone: 'chalk', askSetsOff: 'roofSpot'
};

function eachBeat(check: (key: string, id: string, way: Way, held: boolean) => void) {
    for (const [key, scene] of scenes) {
        const { part, visit, beats, actions } = scene;
        const save = story(part + '.' + visit);
        for (const beat of beats) {
            const tag = key + '/' + beat.id;
            const next = beats.find(b => b.id === beat.next);
            const wait = beat.until ?? next?.wait ?? '';
            const expected = tag === 'ferry/aboard/Dawn' ? 'steps' : waits[wait];
            const goal = wayOn(save, beat.id);
            if (catalog[part][visit].beats[beat.id].asks || actions.goToMara?.at.includes(beat.id) ||
                (next?.trigger === 'player.acted' && beat.input === 'steer')) {
                expect(expected, tag + ' needs a known destination for ' + wait).toBeTruthy();
            }
            expect(goal?.who, tag + ' → ' + wait).toBe(expected);
            if (goal) check(key, beat.id, goal, false);
            if (beat.input === 'choose') expect(goal, tag).toBeNull();
            expect(wayOn(save, beat.id, { busy: true }), tag).toBeNull();
            expect(wayOn(save, beat.id, { playing: beat.sound }), tag).toBeNull();
            if (!actions.comeBack?.at.includes(beat.id)) continue;
            const back = wayOn(save, beat.id, { held: 'away' });
            expect(back, tag + ' walk back').toBeTruthy();
            expect(wayOn(save, beat.id, { held: 'skip' }), tag).toEqual(back);
            check(key, beat.id, back!, true);
        }
    }
}

it('points to the next sheet action, or back inside the return area after leaving', () => {
    eachBeat((key, id, goal, held) => {
        const c = cast(key), p = goal.place, why = key + '/' + id;
        expect(goal.space, why).toBe(key.startsWith('ferry/') ? 'deck' : 'island');
        expect(goal.lookAt.every(Number.isFinite), why).toBe(true);
        const near = (at: Point3, r: number) => expect(distance(p, at), why).toBeLessThan(r);
        if (held) {
            switch (key) {
                case 'ferry/greeting': case 'ferry/job': case 'ferry/loom': case 'ferry/name':
                    expect(atHelm(p,c.gale), why).toBe(true); break;
                case 'ferry/tassel': near(c.tassel,2.52); break;
                case 'ferry/islands': expect(p[0]).toBeGreaterThanOrEqual(4.48); break;
                case 'ferry/early-horn': case 'ferry/horn': near(c.horn,1.32); break;
                case 'way-in/rafi': near(c.rafi,4.4); break;
                case 'way-in/gale-again': near(c.child,2.55); break;
                case 'town/bea': near(c.bea,7.2); break;
                case 'town/orin': near(c.orin,7.5); break;
                case 'town/mara': case 'town/detour': near(c.mara,14.5); break;
                case 'roost/arrive': case 'roost/ask': near(c.rafi,2.52); break;
                case 'roost/bell': near(c.rope,1.45); break;
                default: throw Error('Unknown return area ' + why);
            }
            return;
        }
        const zones: Record<string,Zone> = {
            bow: 'bow', gale: 'helm', horn: 'horn', pier: 'pier', gap: 'gap', gapFar: 'landing',
            bankCrates: 'crates', bankTop: 'slide', windmill: 'mill', roost: 'roost', rope: 'rope', chalk: 'rope'
        };
        const zone = key === 'roost/alone' ? 'perches' : zones[goal.who];
        if (zone && !['ferry/early-horn','town/bea','town/orin'].includes(key)) {
            const route = stretchArrivals();
            route.sample(key.split('/')[1], id, p, 0, false, false);
            expect(route.has(zone), why + ' should trigger ' + zone).toBe(true);
        }
        switch (goal.who) {
            case 'steps': near(c.child,4); expect(p[1]).toBeGreaterThan(1.94); break;
            case 'gale': expect(atHelm(p,c.gale), why).toBe(true); break;
            case 'bow': near(c.bow ?? cast('ferry/job').bow,1.65); expect(p[0]).toBeGreaterThanOrEqual(4.48); break;
            case 'horn': near(c.horn,1.32); expect(goal.lookAt).toEqual(c.horn); break;
            case 'pier': expect(p[2]).toBeLessThan(c.gate[2]); break;
            case 'gap': near(c.gap,2.5); near(c.gapNear,.01); break;
            case 'gapFar': expect(p).toEqual(c.gapFar); break;
            case 'bankCrates': expect(p[0]).toBeLessThanOrEqual(17.8); expect(goal.lookAt[1]).toBeCloseTo(c.bankTop[1]); break;
            case 'bankTop': expect(p[0]).toBeLessThan(c.bankTop[0]); break;
            case 'windmill': near(c.windmill,5); expect(goal.lookAt).toEqual(c.windmill); break;
            case 'roost': near(c.roost,4.8); break;
            case 'rafi': near(c.perches ?? c.path ?? c.bankFoot,3.5); break;
            case 'rope': case 'chalk': near(c.rope,1.45); expect(goal.lookAt).toEqual(goal.who === 'rope' ? c.rope : c.board); break;
            case 'roofSpot': expect(goal.lookAt).toEqual(c.roofSpot); break;
            default: throw Error('Unknown destination ' + why);
        }
    });
});

it.each(['high','low'] as const)('can stand at every answer on the deck and %s island', async tier => {
    const built = readWorld(tier);
    const bytes = built.islandCollisionBytes;
    const island = built.collision.islandTiers[tier].meshes.map((m: { name: string, positions: number[], indices: number[] }) => ({
        name: m.name + '.collision',
        positions: new Float32Array(bytes.buffer, bytes.byteOffset + m.positions[0], m.positions[1]),
        indices: new Uint32Array(bytes.buffer, bytes.byteOffset + m.indices[0], m.indices[1])
    }));
    const ammo = await loadAmmo();
    const lanes = ['windmill','clock-tower','houses','square','water','bakery','way-in','map-room'];
    const shore = new IslandWalk(buildIslandWorld(ammo, built.collision, built.collisionBytes, island, [], lanes));
    // Actual ground just beyond the wheel, works and scaffold, including
    // the owner's stop. Test the grounded feet on both collision meshes.
    const besideMill: Point3[] = [
        [-81.071,11.246,-45.321], [-78,11.70,-44.8], [-82,12,-40.25],
        [-94.5,11.8,-45.2], [-86,12.18,-52.5], [-95.5,11.9,-46.4]
    ];
    for (const feet of besideMill) {
        shore.place(feet,0);
        const { child, capsuleDepth } = shore.step(1/60, { walk:0, turn:0, run:false, jump:false,
            held:false, lookYaw:0, lookPitch:0, distanceIndex:0 }, null);
        expect(child.grounded, String(feet)).toBe(true);
        expect(capsuleDepth).toBeLessThan(.01);
        expect(distance(child.position,feet)).toBeLessThan(.04);
        const route = stretchArrivals();
        route.sample('rafi','Choose',child.position,0,false,false);
        expect.soft(route.has('mill') || route.has('scaffold'),String(feet)).toBe(true);
    }
    const { walk: deck, openGate } = deckWalk(ammo);
    const checked = new Set<string>();
    eachBeat((key, id, goal) => {
        if (goal.who === 'pier') openGate();
        const walk = goal.space === 'deck' ? deck : shore;
        for (const p of [goal.place, ...goal.via ?? []]) {
            const name = goal.space + ' ' + p;
            if (checked.has(name)) continue;
            checked.add(name);
            walk.place(p, 0);
            const { child, capsuleDepth } = walk.step(1/60, { walk: 0, turn: 0, run: false, jump: false, held: false,
                lookYaw: 0, lookPitch: 0, distanceIndex: 0 }, null);
            const why = key + '/' + id + ' ' + name + ' → ' + child.position;
            expect.soft(child.grounded, why).toBe(true);
            expect.soft(distance(child.position,p), why).toBeLessThan(.04);
            expect.soft(Math.abs(child.position[1]-p[1]), why).toBeLessThan(.08);
            expect.soft(capsuleDepth, why).toBeLessThan(.01);
        }
    });
});

// Use the real visit selector. A saved Windmill must stop pointing uphill
// after Mara sends him back, even if that was the beat saved on the way out.
it.each(['Mara first', 'Rafi first', 'roost before Mara'])('keeps the right errand through detours, %s', order => {
    function open(save?: StretchSave) {
        const game = play(scenes, new GameClock(), {
            animation() {}, camera() {}, caption() {}, input() {}, sound() {}
        });
        expect(game.start(save)).toBe(true);
        return game;
    }
    let game = open();
    function reach(goal: string, who: string) {
        for (let n = 0; n < 250; n++) {
            const { current, run } = game;
            const tag = current + '/' + run.beat;
            if (tag === goal && !run.returning) {
                const next = wayOn(game.checkpoint(), run.beat, run);
                expect(next?.who, tag).toBe(who);
                return;
            }
            const act = game.actions.find(id => game.scene.actions[id].outcome.mode === 'advance');
            const ok = run.playing ? game.ended(run.event) :
                run.upcoming?.trigger === 'sound.ended' ? game.ended(run.event, 'sound.ended') :
                game.needsInput && act ? game.act(act) : game.arrived(run.event);
            expect(ok, tag + ' on the way to ' + goal).toBe(true);
        }
        throw Error('Did not reach ' + goal);
    }
    reach('ferry.job/Explore', 'bow');
    expect(game.act('reachTheHorn')).toBe(true);
    reach('ferry.early-horn/Ready1', 'horn');
    reach('ferry.job/Explore', 'bow');
    reach('ferry.tassel/Up', 'gale');
    const up = wayOn(game.checkpoint(), game.run.beat, { at: [-3.11,0,.39] })!;
    expect(up.via?.map(p => p[1])).toEqual([0,2.1]);
    expect(wayOn(game.checkpoint(), game.run.beat, { at: up.place })?.via).toBeUndefined();
    reach('ferry.islands/Walk', 'bow');
    reach('ferry.horn/Ready', 'horn');
    reach('way-in.climb/Crates', 'bankCrates');
    if (order === 'Mara first') {
        expect(game.mill()).toBe(true);
        reach('town.detour/Down', 'roost');
        reach('roost.alone/Come', 'rafi');
    } else {
        reach('town.walk/Street', 'windmill');
        for (const side of ['stopByBea','stopByOrin']) {
            expect(game.act(side)).toBe(true);
            reach('town.walk/Street', 'windmill');
        }
        expect(game.dock()).toBe(true);
        reach('way-in.gale-again/Away', 'windmill');
        reach('town.walk/Street', 'windmill');
        if (order === 'roost before Mara') {
            expect(game.act('goToTheRoost')).toBe(true);
            reach('roost.arrive/Windmill', 'windmill');
            const saved = game.checkpoint();
            game.destroy();
            game = open(JSON.parse(JSON.stringify(saved)));
            reach('roost.arrive/Windmill', 'windmill');
            const mill = wayOn(game.checkpoint(), game.run.beat)!;
            observe(game, { tag:'arrive.Windmill', at:mill.place, busy:false, w:{yaw:0} } as ArrivalFrame);
            reach('town.mara/Down', 'roost');
        } else reach('town.mara/Down', 'roost');
    }
    reach('roost.bell/Rope', 'rope');
    expect(game.checkpoint().facts.metMara).toBe(true);
    reach('roost.bell/Decide', 'chalk');
    reach('roost.ask/Go', 'roofSpot');
    game.destroy();
});
