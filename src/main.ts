// Aetherwild's page: the shell every part of the game plugs into. Made from Riverheart's last copy
// (build/b9-10: its app shell, game clock, test hooks, saves, menu, music volume, presenter keys, loading
// page, captions, voice lookup and mixer), with Aetherwild's own names.
//
// In order: catch every error from the first moment; read the test switches; ask the browser for WebGPU
// (none: the plain message naming a browser that can run the game); start the engine on WebGPU only,
// behind the loading cover; open the save and the settings; make the sound, the captions, the places, the
// menu, the grown-up step and the start screen; let the game's parts plug in (src/game/index.ts); build
// every shader behind the cover; then go to the title, and say ready.
import { GameClock } from '../library/rh-game-clock/index.ts';
import { createSound } from './audio/sound.ts';
import { mountCaptions } from './captions/captions.ts';
import { BUILD } from './core/build.ts';
import { createEvents } from './core/events.ts';
import { openKeeper } from './core/keeper.ts';
import { PRESENTER_KEYS, presenterKeyOf, type PresenterKeyId } from './core/keys.ts';
import { readParams } from './core/params.ts';
import { START_PLACE, createPlaces } from './core/places.ts';
import { createSafeSpots } from './core/safe-spot.ts';
import { memoryStore, type SaveStore } from './core/save.ts';
import { createSettings } from './core/settings.ts';
import { wordsFor } from './core/words.ts';
import { mountGame } from './game/index.ts';
import type { Shell } from './game/shell.ts';
import { captureErrors } from './page/errors.ts';
import { pageFullScreen } from './page/full-screen.ts';
import { installHooks, type GameHooks } from './page/hooks.ts';
import { openSaveStore } from './page/save-store.ts';
import { pageSettingStore } from './page/settings-store.ts';
import { NoWebGPUError, webgpuAdapter } from './stage/boot.ts';
import { startStage } from './stage/stage.ts';
import { mountGrownUp } from './ui/grown-up/grown-up.ts';
import { mountMenu } from './ui/menu/menu.ts';
import { hideProblem, problemShown, showProblem } from './ui/problem.ts';
import { mountSaveNotice } from './ui/save-notice.ts';
import { mountStart } from './ui/start.ts';
import { words } from './ui/words.ts';

const errors = captureErrors();
const params = readParams(window.location.search);
const text = (err: unknown): string => (err instanceof Error ? err.message : String(err));
const onError = (message: string): void => { errors.push(message); };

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

async function start(): Promise<void> {
    // ---------- WebGPU, or the plain message ----------
    const adapter = await webgpuAdapter();
    if (!adapter.ok) {
        errors.push(`no WebGPU: ${adapter.why}`);
        showProblem('browser', null);
        return;
    }
    const canvas = document.getElementById('app') as HTMLCanvasElement;
    const clock = new GameClock({ speed: params.speed, onError: (err) => onError(`clock: ${text(err)}`) });
    let stage;
    try {
        stage = await startStage(canvas, clock, {
            still: params.still,
            maxPixelRatio: params.tier === 'low' ? 1 : 2,
            base: import.meta.env.BASE_URL,
            onDeviceFailed: (why) => { onError(`graphics: ${why}`); showProblem('graphics'); },
            onError
        });
    } catch (err) {
        if (err instanceof NoWebGPUError) {
            errors.push(err.message);
            showProblem('browser', null);
            return;
        }
        throw err;
    }

    // ---------- the save and the settings ----------
    const store: SaveStore = params.memorySave ? memoryStore() : await openSaveStore();
    const save = await openKeeper(store, { fresh: params.fresh, onError });
    if (save.problem) console.warn(`Saving in memory only: ${save.problem}`);
    // the family sees when play isn't being saved; another window that saved since stops play here
    const saveNotice = mountSaveNotice({ save, stop: () => clock.pause('save') });
    const settings = createSettings(params.memorySave ? null : pageSettingStore());

    // ---------- sound, captions, places ----------
    const sound = createSound({ clock, audible: !params.bot, onError, look: () => save.current().look });
    sound.apply(settings.current());
    settings.onChange((s) => sound.apply(s));
    // Browsers hold sound back until the person taps or presses a key: any first one wakes it.
    const wake = (): void => sound.wake();
    window.addEventListener('pointerdown', wake, { capture: true });
    window.addEventListener('keydown', wake, { capture: true });
    const captions = mountCaptions({ clock, voice: sound.voice, settings, onError });
    const places = createPlaces(onError);
    places.add({ id: START_PLACE, menu: false });
    const safeSpots = createSafeSpots(() => save.safeSpot());
    const fullScreen = pageFullScreen();
    const events = createEvents(onError);
    const factSources: Array<() => readonly string[]> = [];
    const laneHooks: Record<string, unknown> = {};
    let first: string | null = null;
    let pendingNote = '';
    let startView: ReturnType<typeof mountStart> | null = null;
    let hooks: GameHooks | null = null;

    const shell: Shell = {
        params, build: BUILD, clock, stage, save, settings, sound, captions, places, safeSpots, events, onError,
        firstPlace(id) { first = id; },
        startNote(note) { startView?.setNote(note); pendingNote = note; },
        grownUpFacts(provider) { factSources.push(provider); },
        hook(name, value) { laneHooks[name] = value; if (hooks) (hooks as unknown as Record<string, unknown>)[name] = value; }
    };
    // ---------- the game's parts ----------
    await mountGame(shell);

    /** Where Start carries on: the place the save says, or where a new player starts. */
    function resumePlace(): string {
        const saved = save.current().place;
        if (saved && saved !== START_PLACE && places.has(saved)) return saved;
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
            showProblem('load', () => { hideProblem(); void enterOrSay(id); });
        }
    }

    // ---------- the grown-up actions ----------
    async function newPlayer(): Promise<void> {
        await save.startOver();
        await events.emit('new-player');
        await places.go(START_PLACE);
    }
    async function toRoost(): Promise<void> {
        if (!places.has('roost')) return;
        await events.emit('skip-to-roost');
        await enterOrSay('roost');
    }
    const keyList = Object.values(PRESENTER_KEYS).map((k) => ({ name: k.name, does: wordsFor(k.does as Parameters<typeof wordsFor>[0]) }));

    // ---------- the screens ----------
    startView = mountStart({
        places, fullScreen,
        onStart: async () => {
            sound.wake();
            await enterOrSay(resumePlace());
        }
    });
    startView.setNote(pendingNote);
    const menu = mountMenu({
        clock, settings, places, safeSpots, fullScreen,
        say: (id, said) => sound.sayWord(id, said),
        grownUp: (veil, onClose) => mountGrownUp({
            random, build: BUILD, newPlayer, roost: toRoost, canRoost: () => places.has('roost'),
            facts: () => factSources.flatMap((f) => { try { return [...f()]; } catch (err) { onError(`grown-up page: ${text(err)}`); return []; } }),
            keys: keyList, onClose
        }, veil),
        onOpen: () => { void events.emit('menu-open'); },
        onClose: () => { void events.emit('menu-close'); }
    });
    places.onChange((id) => { if (id === START_PLACE) void events.emit('quit'); });

    // ---------- the presenter's keys ----------
    async function presenterKey(key: PresenterKeyId): Promise<void> {
        if (key === 'newPlayer') { if (menu.isOpen()) menu.close(); await newPlayer(); }
        else if (key === 'roost') { if (menu.isOpen()) menu.close(); await toRoost(); }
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
        menu, start: startView, presenter: presenterKey, adapter: adapter.adapter, problem: () => problemShown(), saveNotice
    });
    Object.assign(hooks, laneHooks);

    // ---------- every shader behind the cover, then the title ----------
    const warmed = await stage.warmUp();
    hooks.warmup = warmed;
    stage.cover.thin();
    await warmPage(() => stage.frames.nextFrame(), [startView.element, menu.element, captions.card.element]);
    const at = params.place && params.place !== START_PLACE && places.has(params.place) ? params.place : START_PLACE;
    // a ?place= that doesn't open leaves play at the title, with the plain message and Try again
    await enterOrSay(at);
    menu.update();
    stage.cover.lift();
    await stage.frames.waitFrames(2);
    hooks.ready = true;
}

start().catch((err: unknown) => {
    errors.push(`start: ${text(err)}`);
    console.warn('The game could not start:', err);
    showProblem('load');
});

// For the loading page in index.html: the words it shows, from the same words as the rest of the page.
document.getElementById('aw-loading-words')?.replaceChildren(document.createTextNode(words('loading')));
