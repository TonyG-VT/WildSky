// What the shell hands the game's parts (src/game/index.ts): one game clock, the engine, the save, the
// settings, the sound, the captions, the places, the safe spot, the grown-up page's facts, the test hooks
// and the shell's happenings. The parts plug in here; they don't change the shell (the game-shell lane's
// notes list each call).
import type { AppBase, Entity, GraphicsDevice, Material } from 'playcanvas';
import type { GameClock } from '../../library/rh-game-clock/index.ts';
import type { CuePlayer } from '../audio/cues.ts';
import type { Sound } from '../audio/sound.ts';
import type { Captions } from '../captions/captions.ts';
import type { BuildInfo } from '../core/build.ts';
import type { ShellEvents } from '../core/events.ts';
import type { SaveKeeper } from '../core/keeper.ts';
import type { Params } from '../core/params.ts';
import type { Places } from '../core/places.ts';
import type { SafeSpots } from '../core/safe-spot.ts';
import type { SettingsHandle } from '../core/settings.ts';
import type { DeviceWatch } from '../stage/device-watch.ts';
import type { Rehearsal } from '../stage/walkin-warmup.ts';
import type { Frames } from '../stage/frame.ts';

export interface ShellStage {
    readonly app: AppBase;
    readonly device: GraphicsDevice;
    /** The one camera the game draws from. A place moves it as it needs. */
    readonly camera: Entity;
    readonly frames: Frames;
    readonly deviceWatch: DeviceWatch;
    /** Things the warm-up draws behind the loading cover, so no shader is built in front of the child. */
    warm(materials: Iterable<Material>, hidden?: Iterable<Entity>): void;
    /**
     * States a place can be seen in that nothing shows at the start (a walk-in's room, its faded walls, its
     * indoor light): the warm-up puts the place in each, draws it until frames come quickly, and puts it back
     * (engine proof 3; engine-tests/walkin-device/WARMUP-PLAN.md).
     */
    warmStates(states: Iterable<Rehearsal>): void;
}

export interface StartActions {
    /** True when the story run has playable parts in this copy (shows New game / Keep playing on the title). */
    readonly active: boolean;
    /** True when a saved part can be resumed with Keep playing. */
    canContinue(): boolean;
    /** Starts a fresh run from the first playable part. */
    newGame(): Promise<void>;
    /** Opens the part the child was in. */
    keepPlaying(): Promise<void>;
    /** Opens a part requested via ?part=<id> on boot. Returns true if it opened a part. */
    openInitialPart?(): Promise<boolean>;
}

export interface Shell {
    readonly params: Params;
    readonly build: BuildInfo;
    readonly clock: GameClock;
    readonly stage: ShellStage;
    readonly save: SaveKeeper;
    readonly settings: SettingsHandle;
    readonly sound: Sound;
    /** The sound cue table (src/audio/cues.ts): scenes send commands, never file names. */
    readonly cues: CuePlayer;
    readonly captions: Captions;
    readonly places: Places;
    /** Where a new player starts when Start is pressed (a place the game added). */
    firstPlace(id: string): void;
    /** Connects the story run's New game / Keep playing actions to the title screen. */
    startActions(actions: StartActions): void;
    readonly safeSpots: SafeSpots;
    /** What this copy leaves out, under the Start button (the direction, section 1). */
    startNote(text: string): void;
    /** Adds plain facts to the grown-up page (the lesson's record: what the child did and the help used). */
    grownUpFacts(provider: () => readonly string[]): void;
    /** Adds a part's own test hooks under window.__game[name]. */
    hook(name: string, value: unknown): void;
    readonly events: ShellEvents;
    /** Records a problem in window.__game.errors. */
    onError(message: string): void;
}
