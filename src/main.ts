// Aetherwild's page: the shell every part of the game plugs into. Made from Riverheart's last copy
// (build/b9-10: its app shell, game clock, test hooks, saves, menu, music volume, presenter keys, loading
// page, captions, voice lookup and mixer), with Aetherwild's own names.
//
// In order: catch every error from the first moment; read the test switches; ask the browser for WebGPU
// (none: the plain message naming a browser that can run the game); start the requested graphics device,
// behind the loading cover; open the save and the settings; make the sound, the captions, the places, the
// menu, the grown-up step and the start screen; let the game's parts plug in (src/game/index.ts); build
// every shader behind the cover; then go to the title, and say ready.
import { GameClock } from '../library/rh-game-clock/index.ts';
import { createCues, playOrder } from './audio/cues.ts';
import { createSound } from './audio/sound.ts';
import { mountCaptions } from './captions/captions.ts';
import { BUILD } from './core/build.ts';
import { createEvents } from './core/events.ts';
import { hasPriorSave, startOverAsNewPlayer } from './core/fresh-player.ts';
import { PRESENTER_KEYS, presenterKeyOf, type PresenterKeyId } from './core/keys.ts';
import { readParams } from './core/params.ts';
import { START_PLACE, createPlaces } from './core/places.ts';
import { createSafeSpots } from './core/safe-spot.ts';
import { createSettings } from './core/settings.ts';
import { STAND_IN_WORDS } from './core/words.ts';
import { createRecoveryPlan, LOOP_GUARD_MS } from './core/device-plan.ts';
import { mountGame } from './game/index.ts';
import { openPlayerSave, openPlayerStore } from './game/save.ts';
import type { Shell, StartActions } from './game/shell.ts';
import { captureErrors } from './page/errors.ts';
import { pageFullScreen } from './page/full-screen.ts';
import { installHooks, type GameHooks } from './page/hooks.ts';
import { pageSettingStore } from './page/settings-store.ts';
import { GraphicsError, webgpuAdapter } from './stage/boot.ts';
import { guardLoadingInput, raiseCover, whileOpening, type Cover } from './stage/cover.ts';
import { recoverDevice, type DeviceRecovery } from './stage/device-recovery.ts';
import { askAgain, MOST_REOPENS, reopenPage, reopenWhenBack, takeReopened, waitMs } from './page/gpu-reopen.ts';
import { removeFreshFromAddress } from './page/retry.ts';
import { pipelinesAside } from './stage/pipelines.ts';
import { startStage } from './stage/stage.ts';
import { mountGrownUp } from './ui/grown-up/grown-up.ts';
import { mountMenu } from './ui/menu/menu.ts';
import { problemShown, showProblem } from './ui/problem.ts';
import { mountSaveNotice } from './ui/save-notice.ts';
import { mountStart } from './ui/start.ts';
import { mountSoundOn } from './ui/sound-on.ts';
import { musicArea } from './audio/music-places.ts';
import { lineFor, words, type WordId } from './ui/words.ts';
import { bindStoryCaptions, screenClipUrls, storyVoices, storyVoiceSource } from './ui/story-voices.ts';
import { bindStoryNames } from './ui/story-controls.ts';
import { confirmRestart } from './parts/ending.ts';
import { storyPart } from './parts/card.ts';

/** The game clock's pause reason while the page is hidden (the menu's is "menu"). */
export const HIDDEN_PAUSE = 'hidden';

const errors = captureErrors();
const params = readParams(window.location.search);
const text = (err: unknown): string => (err instanceof Error ? err.message : String(err));
const onError = (message: string): void => { errors.push(message); };
const loadingWords = document.getElementById('aw-loading-words');
function showLoadingWords(id: 'loading' | 'loading.save-blocked'): void {
    if (loadingWords) loadingWords.textContent = id === 'loading' ? STAND_IN_WORDS.loading : words(id);
}
showLoadingWords('loading');
guardLoadingInput(document.getElementById('aw-loading'));

// Until the game is up, the hooks say only whether it is ready, its errors and any plain message showing.
const early = { version: 1, ready: false, errors, build: BUILD, problem: () => problemShown() };
(window as unknown as { __game: unknown }).__game = early;

/** Randomness for the grown-up step's questions: the browser's own, never the time. */
function random(): number {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0]! / 2 ** 32;
}

/** Shows each of these screens for a couple of frames under the thinned cover, so Chrome builds their drawing first (Riverheart's page warm-up). */
async function warmPage(next: () => Promise<void>, screens: readonly HTMLElement[]): Promise<void> {
    for (const node of screens) {
        const was = node.dataset['shown'];
        const hiddenWas = node.hidden;
        node.dataset['shown'] = 'true';
        node.hidden = false;
        await next();
        await next();
        node.dataset['shown'] = was ?? 'false';
        node.hidden = hiddenWas;
    }
}

/**
 * The plain graphics message, watching for the graphics to come back: it opens the page again at the last save
 * when they do, or once after a minute (src/page/gpu-reopen.ts); Try again does it at once.
 */
function graphicsMessage(reopened: number): void {
    const again = (): void => reopenPage(reopened + 1, removeFreshFromAddress);
    const stop = reopened < MOST_REOPENS ? reopenWhenBack(webgpuAdapter, again) : () => undefined;
    showProblem('graphics', () => { stop(); removeFreshFromAddress(); window.location.reload(); });
}

async function start(): Promise<void> {
    // how many times in a row the game opened this page again after its graphics device was lost (engine proof 4)
    const reopened = takeReopened();
    // An explicit static preview can run even in a browser with no WebGPU adapter.
    let adapter = params.graphics === 'webgpu' ? await webgpuAdapter() : null;
    // opened again after a lost device, the browser may still be making its graphics again (src/page/gpu-reopen.ts)
    if (adapter && reopened > 0) adapter = await askAgain(webgpuAdapter, adapter);
    if (adapter && !adapter.ok) {
        errors.push(`no WebGPU: ${adapter.why}`);
        // opened again after a lost device and still none: "the graphics keep failing", until the browser gives them back
        if (reopened > 0) graphicsMessage(reopened);
        else showProblem('browser', null);
        return;
    }
    const canvas = document.getElementById('app') as HTMLCanvasElement;
    const clock = new GameClock({ speed: params.speed, onError: (err) => onError(`clock: ${text(err)}`) });
    let stage;
    let recovery: DeviceRecovery | null = null;
    try {
        stage = await startStage(canvas, clock, {
            graphics: params.graphics,
            still: params.still,
            maxPixelRatio: params.tier === 'low' ? 1 : 2,
            base: import.meta.env.BASE_URL,
            // the device recovery decides what a failed restore does (reload at the last save, or this message)
            onDeviceFailed: (why) => { onError(`graphics: ${why}`); if (!recovery) showProblem('graphics'); },
            onError
        });
    } catch (err) {
        if (err instanceof GraphicsError) {
            errors.push(err.message);
            showProblem('browser', null);
            return;
        }
        throw err;
    }

    // ---------- the save and the settings ----------
    const store = await openPlayerStore(params.memorySave, undefined, () => showLoadingWords('loading.save-blocked'));
    showLoadingWords('loading');
    const save = await openPlayerSave(store, onError);
    if (save.problem) console.warn(save.problem);
    // the family sees when play isn't being saved; another window that saved since stops play here
    // the notice says its words only while reading aloud is on; the sound is made just below
    let sayNotice: (id: WordId) => void = () => undefined;
    const saveNotice = mountSaveNotice({ save, stop: () => clock.pause('save'), say: (id) => sayNotice(id) });
    const settings = createSettings(params.memorySave ? null : pageSettingStore());

    // ---------- a lost graphics device (engine proof 4) ----------
    // While it's down the clock is paused and a cover hides the picture; when it's back, what the chip drew is
    // drawn again (deviceWatch.onRestored) and the shaders are built behind the cover; when it can't come back,
    // the page opens again at the last save, or shows the plain message if that just happened.
    let lossCover: Cover | null = null;
    const startedStage = stage;
    recovery = recoverDevice({
        app: stage.app, device: stage.device, plan: createRecoveryPlan({ reopened: reopened > 0 }), onError,
        now: () => performance.now(),
        hold() { clock.pause('device'); lossCover ??= raiseCover(); },
        async restore() { await startedStage.warmUp(); },
        release() { lossCover?.lift(); lossCover = null; clock.resume('device'); },
        async reload() {
            await save.settled();
            // Chrome's graphics process takes a moment to come back after a crash: a page opened at once can miss it
            await waitMs(1500);
            // counted in a row only while this page hadn't played long (the plan's loop guard)
            reopenPage(performance.now() >= LOOP_GUARD_MS ? 1 : reopened + 1, removeFreshFromAddress);
        },
        message() { graphicsMessage(reopened); }
    });

    // ---------- sound, captions, places ----------
    const sound = createSound({ clock, audible: !params.bot, onError, look: () => save.current().look });
    sound.apply(settings.current());
    sound.useVoices(storyVoices);
    // the cue table (BUILD-LIST 1.7): seeded by the page's seed, so a check replays the same takes
    const cues = createCues(sound, clock, { seed: params.seed });
    sound.useCues((command) => { void cues.play(command, { offClock: true }); });
    const sayWord = (id: WordId, said = words(id)): void => sound.sayWord(lineFor(id), said);
    sayNotice = (id) => sayWord(id);
    settings.onChange((s) => sound.apply(s));
    // Browsers hold sound back until the person taps or presses a key: any first one wakes it.
    const wake = (): void => sound.wake();
    window.addEventListener('pointerdown', wake, { capture: true });
    window.addEventListener('keydown', wake, { capture: true });
    // A hidden page (another tab, the iPad's home screen, a locked screen) pauses the game on its own reason and
    // freezes the sound where it is (the sound plan's BUILD-LIST 1.4). Back in view the sound is woken, and the game
    // waits under that reason until the sound runs again, so nothing plays on in silence (Gemini's check of the plan,
    // item 6); with no sound to wait for (before the first tap, or a silent bot run) it carries on at once.
    let ranBeforeHiding = false;
    const hidden = (): boolean => clock.pauseReasons.includes(HIDDEN_PAUSE);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            if (!hidden()) ranBeforeHiding = sound.running();
            clock.pause(HIDDEN_PAUSE);
            sound.suspend();
            return;
        }
        if (!hidden()) return;
        if (!ranBeforeHiding) { clock.resume(HIDDEN_PAUSE); return; }
        sound.wake();
        if (sound.running()) clock.resume(HIDDEN_PAUSE);
    });
    sound.onRunning(() => { if (hidden() && document.visibilityState === 'visible') clock.resume(HIDDEN_PAUSE); });
    const captions = mountCaptions({ clock, voice: storyVoiceSource(sound.voice), settings, onError });
    bindStoryCaptions(captions, sound.voice);
    bindStoryNames(captions, save);
    const places = createPlaces(onError);
    places.add({ id: START_PLACE, menu: false });
    const safeSpots = createSafeSpots(() => save.safeSpot());
    const fullScreen = pageFullScreen();
    const events = createEvents(onError);
    const factSources: Array<() => readonly string[]> = [saveNotice.grownUpFacts];
    const laneHooks: Record<string, unknown> = {};
    let first: string | null = null;
    let runStart: StartActions | null = null;
    let pendingNote = '';
    let startView: ReturnType<typeof mountStart> | null = null;
    let hooks: GameHooks | null = null;

    const shell: Shell = {
        params, build: BUILD, clock, stage, save, settings, sound, cues, captions, places, safeSpots, events, onError,
        firstPlace(id) { first = id; },
        startActions(actions) { runStart = actions; startView?.update(); },
        startNote(note) { startView?.setNote(note); pendingNote = note; },
        grownUpFacts(provider) { factSources.push(provider); },
        hook(name, value) { laneHooks[name] = value; if (hooks) (hooks as unknown as Record<string, unknown>)[name] = value; }
    };
    // ---------- the game's parts ----------
    const story = await mountGame(shell);

    /** Where Start carries on: the place the save says, or where a new player starts. */
    function resumePlace(): string {
        const saved = save.current().place;
        // Story places need their part's start handler. The standalone visit chooser
        // can only reopen a place that works independently of the run.
        if (saved && saved !== START_PLACE && !saved.startsWith('part.') && saved !== 'demo-end' && places.has(saved)) return saved;
        if (first && places.has(first)) return first;
        return places.ids().find((id) => id !== START_PLACE) ?? START_PLACE;
    }
    // every move into the game is kept, so a reopened game carries on there (a write that fails is
    // reported by the keeper, and the save notice tells the family)
    places.onChange((id) => {
        if (id !== START_PLACE && save.current().place !== id) save.write((s) => ({ ...s, place: id })).catch(() => undefined);
        if (id === START_PLACE) captions.speaker.clear();
    });
    /** Moves play to a place; when it doesn't open, the plain message says so and Try again tries the move once more. */
    async function enterOrSay(id: string): Promise<void> {
        try {
            await places.go(id);
        } catch (err) {
            onError(`places: ${id} didn't open: ${text(err)}`);
            showProblem('load', () => enterOrSay(id));
        }
    }

    /** Runs a start/resume/jump action; when it fails to open, shows the plain message with Try again. */
    async function runOrSay(label: string, fn: () => Promise<void>): Promise<void> {
        try {
            await fn();
        } catch (err) {
            onError(`${label} didn't open: ${text(err)}`);
            showProblem('load', () => runOrSay(label, fn));
        }
    }

    // ---------- the grown-up actions ----------
    async function newPlayer(): Promise<void> {
        // Wipe first, while the menu still holds the clock. The morning then closes onto the fresh
        // save and does not write the old visit back (checkpointBelongsToPlayer).
        await startOverAsNewPlayer({
            wipe: () => save.startOver(),
            closeMenu: () => { if (menu.isOpen()) menu.close(); },
            resetRun: () => events.emit('new-player'),
            leaveOpenPlace: () => places.go(START_PLACE),
        });
    }
    const presenterParts = params.visits ? [] : story.playable().map(storyPart);
    async function jump(id: string): Promise<void> {
        if (!presenterParts.some(p => p.id === id)) return;
        menu.close();
        await runOrSay('presenter', () => story.jump(id, { replayFromHere: true }));
    }
    const keyList = Object.values(PRESENTER_KEYS).map((k) => ({ name: k.name, does: words(k.does) }));

    // ---------- the screens ----------
    startView = mountStart({
        places, fullScreen,
        say: sayWord, reading: () => settings.current().readAloud, tap: () => sound.tap(),
        onSettings: () => menu.openSettings(),
        onStart: async () => {
            sound.wake();
            await enterOrSay(resumePlace());
        },
        run: {
            active: () => runStart?.active ?? false,
            hasPlayer: () => hasPriorSave(save.current()),
            canContinue: () => runStart?.canContinue() ?? false,
            onNewGame: async () => {
                sound.wake();
                if (runStart) await runOrSay('story-run', () => whileOpening(() => runStart!.newGame()));
            },
            onKeepPlaying: async () => {
                sound.wake();
                if (runStart) await runOrSay('story-run', () => runStart!.keepPlaying());
            }
        }
    });
    startView.setNote(pendingNote);
    const soundOn = mountSoundOn({
        places, settings, running: () => sound.running(), onRunning: (l) => sound.onRunning(l), wake: () => sound.wake(),
        say: () => sayWord('sound-on'), tap: () => sound.tap(), isVisit: (id) => musicArea(id) === 'visit'
    });
    save.onChange(() => { if (places.current() === START_PLACE) startView?.update(); });
    const menu = mountMenu({
        clock, settings, places, safeSpots, fullScreen,
        say: sayWord, tap: () => sound.tap(),
        grownUp: (veil, onClose) => mountGrownUp({
            random, build: BUILD, newPlayer, parts: presenterParts, jump,
            roost: () => jump('roost'), canRoost: () => presenterParts.some(p => p.id === 'roost'),
            facts: () => factSources.flatMap((f) => { try { return [...f()]; } catch (err) { onError(`grown-up page: ${text(err)}`); return []; } }),
            keys: keyList, onClose
        }, veil),
        onOpen: () => { void events.emit('menu-open'); },
        onClose: () => { void events.emit('menu-close'); }
    });
    places.onChange((id) => {
        if (id === START_PLACE && story.state().current !== null) void events.emit('quit');
    });

    // ---------- the presenter's keys ----------
    async function presenterKey(key: PresenterKeyId): Promise<void> {
        if (problemShown() || document.querySelector('dialog[open]') || story.state().busy) return;
        if (key === 'newPlayer') {
            clock.pause('restart');
            try {
                if (await confirmRestart(shell)) await newPlayer();
            } finally {
                clock.resume('restart');
            }
        }
        else if (key === 'roost') await jump('roost');
        else menu.openGrownUpPage();
    }
    window.addEventListener('keydown', (e) => {
        if (e.repeat) return;
        const key = presenterKeyOf(e);
        if (!key) return;
        e.preventDefault();
        void presenterKey(key).catch((err: unknown) => onError(`presenter key ${key}: ${text(err)}`));
    });

    // ---------- the test hooks ----------
    hooks = installHooks({
        errors, params, build: BUILD, clock, stage, save, store, settings, sound, captions, places, safeSpots, events,
        menu, start: startView, presenter: presenterKey, adapter: adapter?.adapter ?? stage.renderer(), problem: () => problemShown(), saveNotice
    });
    Object.assign(hooks, laneHooks);

    const deviceRecovery = recovery;
    (hooks as unknown as Record<string, unknown>)['deviceRecovery'] = { report: () => deviceRecovery.report(), log: () => deviceRecovery.log() };
    (hooks as unknown as Record<string, unknown>)['cues'] = { report: () => cues.report() };
    (hooks as unknown as Record<string, unknown>)['soundOn'] = { state: () => soundOn.state() };
    (hooks as unknown as Record<string, unknown>)['soundTaps'] = () => sound.taps();

    // ---------- every shader behind the cover, then the title ----------
    // a device lost and made again while warming took what was built with it: warm again until none was
    let generation = deviceRecovery.generation();
    let warmed = await stage.warmUp();
    await deviceRecovery.whenUp();
    while (deviceRecovery.generation() !== generation) {
        generation = deviceRecovery.generation();
        warmed = await stage.warmUp();
        await deviceRecovery.whenUp();
    }
    hooks.warmup = warmed;
    stage.cover.thin();
    await warmPage(() => stage.frames.nextFrame(), [startView.element, menu.element, captions.card.element]);
    // opened again after a lost device: straight back to where the save says, not the title (engine proof 4)
    const savedPlace = save.current().place;
    const initialRun = runStart as StartActions | null;
    let openedInitial = false;
    // A browser reload during play returns to the last committed part. A fresh visit opens
    // the title with Keep playing. Explicit test starts and the full-script test keep their routes.
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const reload = navigation?.type === 'reload' && !params.standins && (!params.part || params.part === 'pick') && !params.place;
    if ((reopened > 0 || reload) && initialRun?.active && initialRun.canContinue()) {
        await runOrSay('story-run', () => initialRun.keepPlaying());
        openedInitial = true;
    } else if (reopened === 0 && params.part && initialRun?.openInitialPart) {
        const openPart = initialRun.openInitialPart;
        await runOrSay(`part ${params.part}`, async () => { openedInitial = await openPart(); });
    }
    if (!openedInitial) {
        const at = reopened > 0 && savedPlace && savedPlace !== START_PLACE && places.has(savedPlace) ? savedPlace
            : params.place && params.place !== START_PLACE && places.has(params.place) ? params.place : START_PLACE;
        // a ?place= that doesn't open leaves play at the title, with the plain message and Try again
        // (Behind the cover everything may wait for its pipelines at once, and time stands still: nothing plays unseen.)
        clock.pause('cover');
        await pipelinesAside(stage, () => enterOrSay(at), { covers: true });
        clock.resume('cover');
    }
    startView.update();
    menu.update();
    // every sound, read behind the title in play order (BUILD-LIST 1.15): taps, beds, steps, the rest, then the plain voice
    for (const url of [...playOrder(), ...screenClipUrls]) void sound.prefetch(url);
    stage.cover.lift();
    await stage.frames.waitFrames(2);
    hooks.ready = true;
}

start().catch((err: unknown) => {
    errors.push(`start: ${text(err)}`);
    console.warn('The game could not start:', err);
    showProblem('load');
});
