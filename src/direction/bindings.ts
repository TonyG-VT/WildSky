// Stage vocabulary for the first stretch. These bindings name the handlers
// for a given beat, never where it leads, how long it takes or what is said.
// Both the browser and the headless walk go through bind() before play.
import type { Bindings, Catalog, Gate, Trigger } from './sheet.ts';
import { stretchFacts } from './stretch.ts';

type Binding = Bindings['beats'][string];
const at = (wait: string, trigger: Trigger = 'actor.arrived'): Gate => ({ trigger, wait });
const press = (wait: string) => at(wait, 'player.acted');
const end = (wait = 'heard') => at(wait, 'line.ended');
const sound = (wait: string) => at(wait, 'sound.ended');
const back = at('backAndSettled'), load = press('snapshotLoaded'), helm = press('helmReturn');
const pair = 'pair', follow = 'follow';

// A beat may start with its own framing inside the named shot. Once a
// player steers, keep the live camera even after they let go of the keys.
export function beatShot<T extends { follow?: 'child'; byBeat?: Record<string, T> }>(
    base: T, beat: string, alreadySteering = false
) {
    let current = base.byBeat?.[beat] ?? base;
    return (steering: boolean, heldSeconds = 0) => {
        if (base.follow === 'child' && (alreadySteering || steering || heldSeconds >= 8)) current = base;
        return current;
    };
}

function action(gate: Gate, camera: string, animation: string, sound: string, reentry?: Gate): Binding {
    return { ...gate, camera, animation, sound, caption: 'clear', input: 'steer', reentry };
}
function line(gate: Gate, camera: string, animation: string, sound: string, reentry?: Gate): Binding {
    return { ...action(gate, camera, animation, sound, reentry), caption: 'line' };
}
function ask(binding: Binding) { return { ...binding, asks: true }; }
function chosen(binding: Binding) { return { ...binding, needsChoice: true }; }
function offer(camera: string, reentry?: Gate): Binding {
    return { ...action(end('offer'), camera, 'listen', 'quiet', reentry), caption: 'replies', input: 'choose' };
}
function reply(camera = pair, animation = 'ask', reentry = back) {
    return chosen(line(press('committedView'), camera, animation, 'choice', reentry));
}
function react(camera = pair, reentry = back) {
    return chosen(action(end('questionEnded'), camera, 'react', 'quiet', reentry));
}
function answer(camera = pair) {
    return chosen(line(at('landed'), camera, 'answer', 'answer'));
}
function scene(beats: Bindings['beats']): Bindings {
    return { beats, waits: stretchFacts, release: { camera: follow, animation: 'settle', sound: 'quiet', caption: 'clear', input: 'steer' } };
}
function horn() {
    const beats: Bindings['beats'] = {};
    for (const [n, clip] of ['1.10a', '1.10b', '1.10c'].entries()) {
        const i = n + 1;
        beats['Ready' + i] = action(n === 0 ? at('atCord') : end(), follow, 'idle', 'deck', at('backAtCord'));
        beats['Pull' + i] = action(press('cordPress'), 'hornView', 'pullCord', 'cord');
        beats['Blow' + i] = action(at('handOnCord'), 'hornView', 'pullCord', 'horn');
        beats['Quip' + i] = line(sound('hornEnded'), 'hornView', 'talk', clip);
    }
    return scene({ ...beats, Rest: action(end(), follow, 'idle', 'deck', load) });
}
function bell() {
    const beats: Bindings['beats'] = {
        Invite: line(at('framedAfterMara'), 'bellShow', 'talk', '4.05', back),
        Ask: line(at('bellShown'), 'bellShow', 'point', '4.07', back),
        Rope: ask(action(at('bellFree'), follow, 'idle', 'air', back)),
        Hold: action(press('bellTakeRope'), 'bellView', 'bellReach', 'grip')
    };
    const hand = at('bellHandBack');
    for (const i of [1, 2, 3]) {
        beats['Ready' + i] = ask(action(i === 1 ? at('bellHandOnRope') : end(), 'bellView', 'bellHold', 'air', hand));
        beats['Pull' + i] = action(press('bellPullPress'), 'bellView', 'bellSwing', 'ring');
        beats['Number' + i] = line(sound('bellStruck'), 'bellView', 'bellSay', '4.06.n' + i, hand);
    }
    return scene({
        ...beats,
        Decide: ask(action(end(), 'bellView', 'bellHold', 'air', back)),
        Write: action(press('bellDone'), 'bellView', 'bellWrite', 'write'),
        Counted: line(at('bellNumberUp'), 'bellView', 'talk', '4.10', back),
        Rest: action(end(), follow, 'settle', 'air', load)
    });
}

export const catalog: Catalog = {
    pick: { title: scene({
        Load: { ...action(press('pageOpened'), 'title', 'idle', 'quiet', load), input: 'notYet' },
        Ready: { ...action(at('titleReady'), 'title', 'idle', 'air'), input: 'buttons' },
        Go: { ...action(press('titleChosen'), 'title', 'idle', 'air'), input: 'notYet' }
    }) },
    ferry: {
        aboard: scene({
            Dawn: action(at('firstPicture'), 'opening', 'idle', 'deck', load),
            Stand: ask(action(at('followSettled'), follow, 'idle', 'deck', load)),
            Step: action(press('firstMove'), follow, 'walk', 'deck', load)
        }),
        greeting: scene({
            Meet: action(press('control'), pair, 'turn', 'deck', helm),
            Greet: line(at('framed'), pair, 'greet', '1.01'),
            Choose: offer(follow, helm),
            Ask: reply(pair, 'ask', at('committedView')),
            React: react(pair, helm),
            Answer: answer(),
            Return: chosen(action(end('answerEnded'), follow, 'settle', 'deck', load))
        }),
        job: scene({
            Turn: action(at('helmFree'), pair, 'turn', 'deck', back),
            Tell: line(at('framed'), pair, 'talk', '1.08', back),
            Look: line(end(), 'overDeck', 'point', '1.09', back),
            // Game Director's ruling, 17 Dec, received about 9:33 AM. 04 keeps
            // the Director's follow and island lists. No held explore shot.
            Explore: ask(action(at('wheelAgain'), follow, 'idle', 'deck', load))
        }),
        'early-horn': horn(),
        gust: scene({
            Sight: action(at('bowSettled'), follow, 'idle', 'wind', load),
            Shout: line(at('warningInFrame'), 'warning', 'brace', '1.12'),
            Hit: action(at('gustReaches'), 'warning', 'stagger', 'lurch'),
            Knock: action(at('knotTouches'), 'warning', 'bonked', 'bonk'),
            Level: action(at('deckLevel'), follow, 'settle', 'level', load)
        }),
        tassel: scene({
            Curl: action(at('knotStill'), 'downAt', 'asleep', 'deck', back),
            Stir: action(at('boyLooksDown'), 'downAt', 'wake', 'unknot', back),
            Woke: line(at('woke'), 'lookUp', 'point', '1.13-b', back),
            Ask: line(end(), 'lookBack', 'talk', '1.14', back),
            Hello: line(end(), pair, 'greet', '1.15', back),
            Choose: offer(pair, back), Say: reply(), React: react(), Answer: answer('lookUp'),
            Call: chosen(line(end(), 'lookBack', 'talk', '1.21-n', back)),
            Up: chosen(ask(action(at('wheelAgain'), follow, 'walk', 'deck', load)))
        }),
        loom: scene({
            Gather: action(at('atHelm'), 'group', 'turn', 'deck', back),
            Look: line(at('loomFramed'), 'loomView', 'point', '1.23', back),
            Loom: line(at('loomIslandsIn'), 'loomView', 'point', '1.24', back),
            Tangle: line(end(), 'loomView', 'talk', '1.25', back),
            Loose: line(at('loomTasselTurned'), 'group', 'talk', '1.26', back),
            Tail: action(end(), 'lookUp', 'react', 'deck', load)
        }),
        name: scene({
            Ask: line(at('framed'), pair, 'greet', '1.27', back),
            Choose: offer(pair, back), Take: reply(pair, 'react'), Land: react(), Hi: answer(),
            Idea: chosen(line(at('nameGaleTurned'), 'group', 'talk', '1.29', back)),
            Mine: chosen(line(end(), 'group', 'talk', '1.30', back)),
            Stay: chosen(line(end(), pair, 'talk', '1.31', back)),
            Stuck: chosen(line(end(), pair, 'talk', '1.32', back)),
            Light: chosen(action(end(), follow, 'idle', 'nameLight', back)),
            Read: chosen(line(at('nameButtonLit'), follow, 'idle', '1.32a', back)),
            Free: chosen(action(at('nameDone'), follow, 'idle', 'deck', load))
        }),
        islands: scene({
            Walk: ask(action(at('followSettled'), follow, 'walk', 'deck', back)),
            Rail: action(at('bowSettled'), 'islandsView', 'turn', 'deck', back),
            Three: line(at('islandsThreeIn'), 'islandsView', 'islandsCount', '1.33', back),
            Cloud: action(end(), 'islandsView', 'turn', 'cloudPass', back),
            Four: line(at('islandsFourthOut'), 'islandsView', 'islandsDart', '1.34', back),
            Proud: line(end(), pair, 'talk', '1.35', back),
            // Game Director's ruling, 17 Dec, received about 9:33 AM. 10 holds
            // islandsView inside follow.byBeat.Sail until the first steering input.
            Sail: action(end(), follow, 'idle', 'deck', load)
        }),
        approach: scene({
            Out: chosen(action(at('approachHavenOut'), 'approachView', 'turn', 'falls', back)),
            Falls: chosen(line(at('approachFallsIn'), 'approachView', 'point', '1.36', back)),
            Kick: chosen(action(at('approachMillIn'), 'approachView', 'turn', 'millJerk', back)),
            Mill: chosen(line(at('approachMillKicked'), 'approachView', 'point', '1.37', back)),
            Lean: chosen(line(at('approachLeanIn'), 'approachView', 'point', '1.37a', back)),
            Answer: chosen(line(at('approachAnswerIn'), 'approachView', 'answer', 'answer', load))
        }),
        horn: scene({
            Dock: line(at('hornDockAhead'), 'overDeck', 'point', '1.41', back),
            Go: ask(action(at('wheelAgain'), follow, 'walk', 'deck', back)),
            Ready: ask(action(at('hornReach'), follow, 'idle', 'deck', at('hornBack'))),
            Pull: action(press('cordPress'), 'hornView', 'pullCord', 'cord'),
            Blow: action(at('handOnCord'), 'hornView', 'pullCord', 'horn'),
            Shore: action(sound('hornEnded'), 'hornShoreView', 'hornWave', 'hello', back),
            Proud: line(at('hornAnswered'), 'hornShoreView', 'talk', '1.43', back),
            In: action(at('wheelAgain'), follow, 'idle', 'deck', load)
        }),
        dock: scene({
            Near: action(at('dockNear'), 'dockView', 'idle', 'deck', back),
            Touch: action(at('dockTouch'), 'dockView', 'dockSway', 'bump', back),
            Rock: action(at('dockSwingBack'), 'dockView', 'dockSway', 'settle', back),
            Ropes: action(at('dockStill'), 'dockView', 'settle', 'ropes', back),
            Gate: action(at('dockTied'), follow, 'idle', 'latch', load)
        })
    },
    'way-in': {
        gap: scene({
            Gate: ask(action(at('dockOpen'), follow, 'walk', 'dock', back)),
            Tell: line(at('gapAtGate'), 'showing', 'point', '2.01', back),
            Warn: line(at('gapSeen'), 'gapSide', 'point', '2.02', back),
            Roots: line(at('gapPeer'), 'gapDown', 'gapHang', '2.03', back),
            Go: line(at('gapLookBack'), 'gapSide', 'talk', '2.04', back),
            Ready: ask(action(at('followSettled'), follow, 'idle', 'dock', back)),
            Leap: action(press('gapLeap'), follow, 'gapJump', 'leap'),
            Land: action(at('gapLanded'), follow, 'gapLand', 'land', load)
        }),
        climb: scene({
            Crates: ask(action(at('gapCrossed'), follow, 'walk', 'meadow', back)),
            Climb: action(press('climbGrab'), follow, 'climbUp', 'climb'),
            Top: ask(action(at('climbOnTop'), follow, 'idle', 'meadow', back)),
            Slide: action(press('climbLetGo'), follow, 'climbSlide', 'slide')
        }),
        rafi: scene({
            Run: action(at('climbAtFoot'), pair, 'rafiRun', 'runUp', back),
            Upset: line(at('framed'), pair, 'talk', '2.09', back),
            Nose: line(at('rafiTasselUp'), 'group', 'rafiFloat', '2.10', back),
            Laugh: line(end(), 'group', 'talk', '2.11', back),
            Dawns: line(at('rafiSeesHim'), pair, 'talk', '2.12', back),
            Please: line(end(), pair, 'talk', '2.13', back),
            Choose: offer(pair, back), Say: reply(), React: react(), Answer: answer('rafiTown'),
            Lead: chosen(line(end(), 'showing', 'point', '2.20', back)),
            Off: chosen(action(at('rafiOff'), follow, 'walk', 'meadow', load))
        }),
        'gale-again': scene({
            TurnFirst: action(at('againFirst'), pair, 'turn', 'dock', back),
            Still: line(at('framed'), pair, 'greet', '2.06', back),
            TurnLater: action(at('againLater'), pair, 'turn', 'dock', back),
            Balloon: line(at('inView'), 'againBalloon', 'point', '2.07', back),
            TurnAfterBell: action(at('againAfterBell'), pair, 'turn', 'dock', back),
            Toot: line(at('inView'), 'showing', 'point', '2.08', back),
            Away: action(at('againFree'), follow, 'walk', 'dock', load)
        })
    },
    town: {
        walk: scene({
            Path: action(at('rafiOnHerWay'), follow, 'walk', 'street', back),
            // Game Director's ruling, 17 Dec, received about 9:50 AM. 18 uses
            // showing inside follow for Jerk and Shake together. Never take
            // over while steering. Give back on first steering or at 8 s.
            Jerk: action(at('townMillClear'), follow, 'townMillKick', 'jerk', back),
            Shake: action(sound('townJerkEnded'), follow, 'townSway', 'rattle', back),
            Ask: line(at('townTasselUp'), 'showing', 'point', '3.01', back),
            Tell: line(at('townRafiLooks'), 'showing', 'point', '3.02', back),
            Street: ask(action(at('townOnward'), follow, 'walk', 'street', load))
        }),
        orin: scene({
            Hammer: action(at('orinNear'), 'orinClock', 'orinHammer', 'click', back),
            Listen: line(at('orinHears'), 'orinClock', 'talk', '3.07'),
            Free: action(at('orinBusy'), follow, 'walk', 'street', load)
        }),
        bea: scene({
            Stall: action(at('beaNear'), 'beaStall', 'beaWeigh', 'market', back),
            Kick: action(at('framed'), 'beaStall', 'beaMillKick', 'jerk', back),
            Tip: action(sound('beaJerkEnded'), 'beaStall', 'beaPan', 'tip', back),
            Scold: line(at('beaTipped'), 'beaStall', 'talk', '3.10a'),
            Choose: offer('beaStall'), Say: reply('beaStall'), React: react('beaStall'), Answer: answer('beaStall'),
            Again: chosen(action(at('beaBusy'), follow, 'beaPan', 'tip', load))
        }),
        mara: scene({
            Kick: action(at('townAtScaffold'), 'maraUp', 'maraHaul', 'jerk', back),
            Welcome: line(at('maraSees'), 'maraUp', 'talk', '3.03', back),
            Tell: line(end(), 'maraRafi', 'talk', '3.04', back),
            Send: line(end(), 'maraUp', 'maraNod', '3.05', back),
            Down: ask(action(at('maraHolds'), follow, 'maraWalkDown', 'mill', load))
        }),
        detour: scene({
            Kick: action(at('detourAtScaffold'), follow, 'detourHaul', 'jerk', back),
            Send: line(at('detourSees'), 'detourTwo', 'detourNod', '3.06', back),
            Down: ask(action(at('detourHolds'), follow, 'walk', 'mill', load))
        })
    },
    roost: {
        arrive: scene({
            Snore: action(at('arriveInYard'), 'arriveShelf', 'arriveAsleep', 'snore', back),
            Growl: line(sound('arriveSnoreHeard'), 'arriveSleeper', 'arriveHide', '4.02', back),
            SnoringMet: line(end('arriveKnowsRafi'), 'arriveSleeper', 'arrivePat', '4.03-b', back),
            Snoring: line(end('arriveNewToRafi'), 'arriveSleeper', 'arrivePat', '4.03', back),
            Ten: line(at('arriveTenSeen'), 'arriveShelf', 'point', '4.04-n', back),
            Board: line(at('arriveBoardSeen'), 'arriveShelf', 'point', '4.04', back),
            Windmill: action(end('arriveNotMetMara'), 'arriveMillView', 'arrivePointUp', 'air', load),
            Turn: action(at('arriveAfterMara'), follow, 'settle', 'air', press('arriveLoadedAfterMara'))
        }),
        alone: scene({
            Wave: action(at('aloneInSight'), 'aloneLook', 'aloneWave', 'air', back),
            Call: line(at('aloneSeen'), 'aloneLook', 'aloneWave', '4.01', back),
            Come: ask(action(at('aloneArmsDown'), follow, 'walk', 'air', load))
        }),
        bell: bell(),
        ask: scene({
            Everybody: line(at('framedAfterMara'), 'askAtPerches', 'talk', '4.12', back),
            Choose: offer(pair, back), Say: reply(), React: react('askAtPerches'), Answer: answer('askAtPerches'),
            Call: chosen(action(end('answerEnded'), 'askTurn', 'askHear', 'thump', back)),
            Listen: chosen(line(sound('askThumpHeard'), 'askTurn', 'askEar', '4.18-n', back)),
            Go: chosen(action(at('askViewBack'), follow, 'walk', 'thump', load))
        })
    }
};
