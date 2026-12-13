// The test hooks in the page, window.__game (version 1), so bots, walks, films and check jobs can play
// the game and measure it (the build-checks skill, step 1). Made from Riverheart's window.__game
// (src/core/hooks.ts, build/b9-10), with Aetherwild's own parts. The hooks say where things are and what
// state the game is in; a by-hand check still acts with the mouse and keys, because a check that only
// answers through the hooks can't see a button that doesn't work.
//
//   ready, errors, version, build, params, problem()      is it up; every error; which copy; the switches
//   device()                                               the graphics path (WebGPU unless explicitly testing WebGL2), losses and restores
//   now(), paused(), pause(), resume(), speed(n), advance(ms), waitFrames(n), sample(seconds)   the game clock and frames
//   place(), places(), go(id)                              where play is, and moving it
//   save.read(), save.stored(), save.settled(), save.report(), save.health(), save.notice(), save.kind, save.problem, save.startOver()
//   settings.read(), settings.set(change)                  the menu's settings
//   sound()                                                the mix, the volumes, sound off, what played and what had no recording
//   captions(), say(id, values), addLines(file)            the caption card, and lines
//   menu.state(), open(), close(), tap(b), press(b), slide(s, place)
//   grownUp.state(), answer(n), press(which), openPage()
//   presenter.keys, presenter.press(id)                    the presenter's keys
//   start.state(), start.press()                           the title's Start
//   safeSpot.last(), mark(spot), onReturn(fn), canReturn(), goBack(), returns()
//   events()                                               the shell's happenings so far
// A part of the game adds its own with shell.hook(name, value).
import type { GameClock } from '../../library/rh-game-clock/index.ts';
import type { Sound, SoundReport } from '../audio/sound.ts';
import type { Captions, CaptionsState } from '../captions/captions.ts';
import type { BuildInfo } from '../core/build.ts';
import type { ShellEvents, ShellEventName } from '../core/events.ts';
import type { SaveHealth, SaveKeeper } from '../core/keeper.ts';
import { PRESENTER_KEYS, type PresenterKeyId } from '../core/keys.ts';
import type { Params } from '../core/params.ts';
import type { Places } from '../core/places.ts';
import type { ReturnHandler, SafeSpots } from '../core/safe-spot.ts';
import type { SafeSpot, SaveData, SaveStore } from '../core/save.ts';
import type { Settings, SettingsHandle } from '../core/settings.ts';
import type { StartedStage } from '../stage/stage.ts';
import type { Sample } from '../stage/frame.ts';
import type { DeviceReport } from '../stage/device-watch.ts';
import type { WarmupReport } from '../stage/warmup.ts';
import type { Menu, MenuButton, MenuSlider, MenuState } from '../ui/menu/menu.ts';
import type { GrownUpState } from '../ui/grown-up/grown-up.ts';
import type { ProblemKind } from '../ui/problem.ts';
import type { SaveNotice, SaveNoticeState } from '../ui/save-notice.ts';
import type { StartState, StartView } from '../ui/start.ts';

export const HOOKS_VERSION = 1;

export interface DeviceHooks extends DeviceReport {
    /** The adapter the browser gave, as it describes itself. */
    readonly adapter: string;
    readonly renderer: string;
}

export interface GameHooks {
    readonly version: number;
    ready: boolean;
    readonly errors: string[];
    readonly build: BuildInfo;
    readonly params: Params;
    problem(): ProblemKind | null;
    warmup: WarmupReport | null;
    device(): DeviceHooks;
    now(): number;
    paused(): boolean;
    pause(): void;
    resume(): void;
    speed(n: number): void;
    advance(ms: number): void;
    waitFrames(n: number): Promise<void>;
    sample(seconds: number): Promise<Sample>;
    place(): string | null;
    places(): string[];
    go(id: string): Promise<void>;
    readonly save: {
        readonly kind: 'indexeddb' | 'memory';
        readonly problem: string | null;
        read(): SaveData;
        stored(): Promise<unknown>;
        settled(): Promise<void>;
        report(): ReturnType<SaveKeeper['report']>;
        /** How saving is going, and the notice the family sees about it. */
        health(): SaveHealth;
        notice(): SaveNoticeState;
        write(change: Partial<SaveData>): Promise<void>;
        startOver(): Promise<SaveData>;
    };
    readonly settings: { read(): Settings; set(change: Partial<Omit<Settings, 'v'>>): Settings };
    sound(): SoundReport;
    /** The game clock's pause reasons now (the menu's "menu", a hidden page's "hidden", ...). */
    pauseReasons(): readonly string[];
    /** The sound's audio clock, in seconds: it stands still while the sound is suspended. */
    audioTime(): number;
    captions(): CaptionsState;
    say(id: string, values?: Readonly<Record<string, number>>): Promise<void>;
    addLines(file: unknown): string[];
    readonly menu: {
        state(): MenuState;
        open(): void;
        close(): void;
        tap(which: MenuButton): void;
        press(which: MenuButton): void;
        slide(which: MenuSlider, place: number): void;
    };
    readonly grownUp: {
        state(): GrownUpState;
        answer(n: number): boolean;
        press(which: 'new-player' | 'roost' | 'page' | 'back' | 'close'): Promise<void>;
        openPage(): void;
    };
    readonly presenter: {
        readonly keys: typeof PRESENTER_KEYS;
        press(which: PresenterKeyId): Promise<void>;
    };
    readonly start: { state(): StartState; press(): Promise<void>; pressNew(): Promise<void> };
    readonly safeSpot: {
        last(): SafeSpot | null;
        mark(spot: SafeSpot): boolean;
        onReturn(handler: ReturnHandler): () => void;
        canReturn(): boolean;
        goBack(): Promise<boolean>;
        returns(): number;
    };
    events(): readonly ShellEventName[];
}

export interface HookParts {
    readonly errors: string[];
    readonly params: Params;
    readonly build: BuildInfo;
    readonly clock: GameClock;
    readonly stage: StartedStage;
    readonly save: SaveKeeper;
    readonly store: SaveStore;
    readonly settings: SettingsHandle;
    readonly sound: Sound;
    readonly captions: Captions;
    readonly places: Places;
    readonly safeSpots: SafeSpots;
    readonly events: ShellEvents;
    readonly menu: Menu;
    readonly start: StartView;
    readonly presenter: (which: PresenterKeyId) => Promise<void>;
    readonly adapter: string;
    readonly problem: () => ProblemKind | null;
    readonly saveNotice: SaveNotice;
}

/** The pause reason the hooks use, apart from the menu's. */
const HOOK_PAUSE = 'hooks';

export function installHooks(p: HookParts): GameHooks {
    const hooks: GameHooks = {
        version: HOOKS_VERSION,
        ready: false,
        errors: p.errors,
        build: p.build,
        params: p.params,
        problem: p.problem,
        warmup: null,
        device: () => ({ ...p.stage.deviceWatch.report(), adapter: p.adapter, renderer: p.stage.renderer() }),
        now: () => p.clock.now,
        paused: () => p.clock.paused,
        pause: () => p.clock.pause(HOOK_PAUSE),
        resume: () => p.clock.resume(HOOK_PAUSE),
        speed: (n) => p.clock.setSpeed(n),
        advance: (ms) => p.clock.advance(ms),
        waitFrames: (n) => p.stage.frames.waitFrames(n),
        sample: (seconds) => p.stage.frames.sample(seconds),
        place: () => p.places.current(),
        places: () => p.places.ids(),
        go: (id) => p.places.go(id),
        save: {
            get kind() { return p.save.kind; },
            get problem() { return p.save.problem; },
            read: () => p.save.current(),
            stored: () => p.store.read(),
            settled: () => p.save.settled(),
            report: () => p.save.report(),
            health: () => p.save.health(),
            notice: () => p.saveNotice.state(),
            write: (change) => p.save.write((s) => ({ ...s, ...change })),
            startOver: () => p.save.startOver()
        },
        settings: { read: () => p.settings.current(), set: (change) => p.settings.set(change) },
        sound: () => p.sound.report(),
        pauseReasons: () => [...p.clock.pauseReasons],
        audioTime: () => p.sound.audioTime(),
        captions: () => p.captions.state(),
        say: (id, values) => p.captions.say(id, values),
        addLines: (file) => p.captions.add(file, 'hooks'),
        menu: {
            state: () => p.menu.state(),
            open: () => p.menu.open(),
            close: () => p.menu.close(),
            tap: (which) => p.menu.tap(which),
            press: (which) => p.menu.press(which),
            slide: (which, place) => p.menu.slide(which, place)
        },
        grownUp: {
            state: () => p.menu.grownUp.state(),
            answer: (n) => p.menu.grownUp.answer(n),
            press: (which) => p.menu.grownUp.press(which),
            openPage: () => p.menu.openGrownUpPage()
        },
        presenter: { keys: PRESENTER_KEYS, press: p.presenter },
        start: { state: () => p.start.state(), press: () => p.start.press(), pressNew: () => p.start.pressNew() },
        safeSpot: {
            last: () => p.save.safeSpot(),
            mark: (spot) => p.save.markSafeSpot(spot),
            onReturn: (handler) => p.safeSpots.onReturn(handler),
            canReturn: () => p.safeSpots.canReturn(),
            goBack: () => p.safeSpots.goBack(),
            returns: () => p.safeSpots.returns()
        },
        events: () => p.events.log()
    };
    (window as unknown as { __game: GameHooks }).__game = hooks;
    return hooks;
}
