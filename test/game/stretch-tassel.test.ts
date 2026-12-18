import { GraphNode, type Entity } from 'playcanvas';
import { expect, it } from 'vitest';
import { readGlb, rigOf } from '../../engine-tests/standins/tassel/node/glb.ts';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { Living, type LivingCue } from '../../src/actors/tassel/core/living.ts';
import type { Tassel } from '../../src/actors/tassel/index.ts';
import { helpSystem } from '../../src/direction/help.ts';
import { wayOn } from '../../src/direction/way-on.ts';
import { tasselCompanion, type TasselFrame } from '../../src/game/stretch-tassel.ts';

it('answers silent help, waits for the child, then stops leading when the beat ends', () => {
    const help = helpSystem(new GameClock(), [], () => {}, () => {});
    const facts = { metRafi:false, rafiWithHim:false, metMara:false, bellRang:false, galeVisits:0 };
    const way = wayOn({ current:'ferry.tassel', facts, left:null }, 'Up');
    help.aim(way, null, () => false);
    expect(help.guidance).toBeNull();
    expect(help.request()).toBe(true);

    // Use the installed rig and flight. Only the renderer and empty deck are stand-ins.
    const rig = rigOf(readGlb('art/3d/tassel-strands/tassel-strands.glb'));
    const living = new Living(rig, 1.55, 'ferry');
    const node = (name: string) => new GraphNode(name) as Entity;
    const root = node('deck'), boy = node('boy'), gale = node('gale'), body = node('bead');
    for (const who of [boy,gale]) {
        const head = node('Plain head');
        who.addChild(head);
        head.setLocalPosition(0,1.2,0);
    }
    boy.setPosition(3.6,0,-.5);
    gale.setPosition(-4,2.1,0);
    const friend = {
        entity:{ enabled:true }, parts:{ body }, react:living.react.bind(living),
        signals:() => living.signals(),
        live(cue: LivingCue) {
            const pose = living.step(cue);
            body.setPosition(...pose.p);
            return pose;
        }
    } as unknown as Tassel;
    const stage = tasselCompanion({ root, boy, gale, companion:{ friend, adopt() {}, arrival:() => undefined } },
        { camera:{ aspectRatio:16/9 } } as Entity);
    const frame: TasselFrame = {
        dt:1/60, gust:4, onLand:false, cut:false, scene:{ lines:{}, cast:{} }, tag:'tassel.Up', line:null,
        choice:null, at:[3.6,0,-.5], view:{ eye:[6,2,-.5], aim:[0,1,-.5], fov:60 },
        space:{ world:{ ray:() => ({ hit:false }) }, deck:true, bodies:[] } as unknown as TasselFrame['space'],
        mark:undefined, home:{ position:[3.6,0,-.5], yaw:-90 }, loose:true, helping:false,
        points:undefined, gateOpen:false, roll:0, island:undefined
    };
    function tick() {
        stage.lead(help.guidance);
        stage.draw(frame);
        return stage.signals()!;
    }
    const frames = Array.from({ length:240 }, tick);
    const waiting = frames.filter(f => f.leading?.waiting);
    expect(waiting[0]?.leading?.who).toBe('gale');
    const firstLook = waiting.findIndex(f => f.looking.id === 'gale');
    expect(firstLook).toBeGreaterThanOrEqual(0);
    expect(waiting.slice(firstLook + 1).some(f => f.looking.id === 'child')).toBe(true);
    expect(stage.signals()).toEqual(stage.signals());
    help.act();
    expect(tick().leading).toBeNull();
});
