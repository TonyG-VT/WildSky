// Plays a model's clips on the game clock. Where a clip is, at any moment, is worked out from the game time alone
// (when it started, how fast it plays), so pause, speed and a jump need nothing more, and two runs look the same frame
// for frame. Made from Riverheart's proven clip player (riverheart build/b9-10 src/actors/clips.ts), with one fix from
// Aetherwild's characters proof (engine-tests/characters/page/lib/rig.js `Evaluator`): PlayCanvas 2.24's AnimEvaluator
// writes every target it ever bound on every update, with the last value any clip gave it, so a joint no playing clip
// moves keeps an old clip's value; here a target nothing in play wrote this frame is left alone.
//
// It uses the engine's clip evaluator without the engine's anim component, because that component keeps its own time.
import { AnimBinder, AnimClip, AnimEvaluator, DefaultAnimBinder, type AnimTrack, type Entity, type GraphNode } from 'playcanvas';

interface CurvePath { entityPath: string[]; component: string; propertyPath: string[] }
type Handler = (node: GraphNode, name?: string) => unknown;

/** The engine's own binder; nodes are marked as moved through the engine's public calls. */
class ActorBinder extends DefaultAnimBinder {
    private readonly moved: GraphNode[] = [];

    resolve(path: CurvePath): unknown {
        const key = AnimBinder.encode(path.entityPath, path.component, path.propertyPath);
        const cache = this.targetCache as Record<string, unknown>;
        const known = cache[key];
        if (known) return known;
        const node = this.findNode(path) as GraphNode | null;
        if (!node) return null;
        const property = String(path.propertyPath[0] ?? '');
        const handlers = this.handlers as unknown as Record<string, Handler | undefined>;
        const isWeight = property.startsWith('weight.');
        const target = isWeight ? handlers['weight']?.(node, property.slice('weight.'.length)) : handlers[property]?.(node);
        if (!target) return null;
        cache[key] = target;
        if (!isWeight && !this.moved.includes(node)) this.moved.push(node);
        return target;
    }

    unresolve(): void {
        // Clips stay bound for the model's whole life.
    }

    update(): void {
        // The evaluator wrote straight into each node; setting a node's position to itself tells the engine it moved.
        for (const node of this.moved) node.setLocalPosition(node.getLocalPosition());
    }
}

interface EvalInternals {
    _clips: Array<AnimClip & { _update(dt: number): void }>;
    _inputs: Array<Array<ArrayLike<number>>>;
    _outputs: Array<Array<{ value: number[]; blendCounter: number; target: { type: string } }>>;
    _targets: Record<string, { value: number[]; blendCounter: number; target: { set(v: number[]): void } }>;
    _binder: { update(dt: number): void };
}

function setValue(a: number[], b: ArrayLike<number>, type: string): void {
    if (type === 'quaternion') {
        let l = b[0]! * b[0]! + b[1]! * b[1]! + b[2]! * b[2]! + b[3]! * b[3]!;
        l = l > 0 ? 1 / Math.sqrt(l) : l;
        for (let i = 0; i < a.length; ++i) a[i] = b[i]! * l;
    } else for (let i = 0; i < a.length; ++i) a[i] = b[i]!;
}

function blendValue(a: number[], b: ArrayLike<number>, t: number, type: string): void {
    const it = 1 - t;
    if (type === 'quaternion') {
        let tt = t;
        if (a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! + a[3]! * b[3]! < 0) tt = -t;
        for (let i = 0; i < a.length; ++i) a[i] = a[i]! * it + b[i]! * tt;
        let l = a[0]! * a[0]! + a[1]! * a[1]! + a[2]! * a[2]! + a[3]! * a[3]!;
        l = l > 0 ? 1 / Math.sqrt(l) : l;
        for (let i = 0; i < a.length; ++i) a[i] = a[i]! * l;
    } else for (let i = 0; i < a.length; ++i) a[i] = a[i]! * it + b[i]! * t;
}

/** The engine's evaluator, leaving alone every target nothing in play wrote this frame. */
class Evaluator extends AnimEvaluator {
    override update(deltaTime: number, outputAnimation = true): void {
        const self = this as unknown as EvalInternals;
        const clips = self._clips;
        const order = clips.map((_, i) => i).sort((i, j) => clips[i]!.blendOrder - clips[j]!.blendOrder);
        for (const index of order) {
            const clip = clips[index]!;
            const w = clip.blendWeight;
            if (w > 0) clip._update(deltaTime);
            if (!outputAnimation) break;
            if (w <= 0) continue;
            const inputs = self._inputs[index]!, outputs = self._outputs[index]!;
            for (let j = 0; j < inputs.length; ++j) {
                const input = inputs[j]!, output = outputs[j]!;
                if (w >= 1 || output.blendCounter === 0) setValue(output.value, input, output.target.type);
                else blendValue(output.value, input, w, output.target.type);
                output.blendCounter++;
            }
        }
        for (const path in self._targets) {
            const target = self._targets[path]!;
            if (target.blendCounter === 0) continue;
            target.target.set(target.value);
            target.blendCounter = 0;
        }
        self._binder.update(deltaTime);
    }
}

export interface PlayOptions {
    /** How fast it plays: 1 is the clip's own speed. */
    readonly speed?: number;
    /** Seconds to cross-fade from what is playing. 0 cuts. */
    readonly fade?: number;
    readonly loop?: boolean;
    /** Seconds into the clip to start from. */
    readonly from?: number;
}

interface Layer {
    readonly name: string;
    readonly clip: AnimClip;
    readonly length: number;
    startedAt: number;
    speed: number;
    loop: boolean;
    from: number;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

function timeIn(layer: Layer, now: number): number {
    const played = Math.max(0, now - layer.startedAt) * layer.speed + layer.from;
    if (layer.length <= 0) return 0;
    if (!layer.loop) return Math.min(played, layer.length);
    return ((played % layer.length) + layer.length) % layer.length;
}

/** The clips of a container's instantiated model, by name. */
export function tracksOf(animations: ReadonlyArray<{ resource: unknown }>): Map<string, AnimTrack> {
    const out = new Map<string, AnimTrack>();
    for (const a of animations) {
        const t = a.resource as AnimTrack;
        out.set(t.name, t);
    }
    return out;
}

export class ClipPlayer {
    private readonly evaluator: AnimEvaluator;
    private readonly layers = new Map<string, Layer>();
    private current: Layer | null = null;
    private previous: Layer | null = null;
    private fadeStart = 0;
    private fadeSeconds = 0;

    constructor(root: Entity, private readonly tracks: ReadonlyMap<string, AnimTrack>) {
        this.evaluator = new Evaluator(new ActorBinder(root) as unknown as AnimBinder);
    }

    has(name: string): boolean { return this.tracks.has(name); }
    length(name: string): number { return this.tracks.get(name)?.duration ?? 0; }
    get playing(): string | null { return this.current?.name ?? null; }

    /** Starts a clip at game time `now` (seconds). Playing the clip already playing changes only its speed unless `restart`. */
    play(name: string, now: number, options: PlayOptions & { restart?: boolean } = {}): boolean {
        const layer = this.layer(name);
        if (!layer) return false;
        if (layer === this.current && !options.restart) {
            if (options.speed !== undefined && options.speed !== layer.speed) {
                // keep the same place in the clip at the new speed
                const at = timeIn(layer, now);
                layer.startedAt = now;
                layer.from = at;
                layer.speed = options.speed;
            }
            return true;
        }
        const fade = Math.max(0, options.fade ?? 0);
        if (this.previous && this.previous !== layer) this.previous.clip.blendWeight = 0;
        const from = this.current;
        if (fade > 0 && from && from !== layer) {
            this.previous = from;
            this.fadeStart = now;
            this.fadeSeconds = fade;
        } else {
            if (from && from !== layer) from.clip.blendWeight = 0;
            this.previous = null;
            this.fadeSeconds = 0;
        }
        layer.startedAt = now;
        layer.speed = options.speed ?? 1;
        layer.loop = options.loop ?? false;
        layer.from = options.from ?? 0;
        this.current = layer;
        return true;
    }

    /** Seconds into the playing clip at game time `now`. */
    at(now: number): number { return this.current ? timeIn(this.current, now) : 0; }

    /** True when a clip that plays once has reached its end. */
    done(now: number): boolean {
        const layer = this.current;
        if (!layer || layer.loop) return false;
        return Math.max(0, now - layer.startedAt) * layer.speed + layer.from >= layer.length;
    }

    /** Puts the model in its pose for game time `now`. Call once a frame, before anything else moves its joints. */
    update(now: number): void {
        const layer = this.current;
        if (!layer) return;
        let mix = 1;
        if (this.previous) {
            mix = this.fadeSeconds > 0 ? Math.min(1, Math.max(0, (now - this.fadeStart) / this.fadeSeconds)) : 1;
            if (mix >= 1) {
                this.previous.clip.blendWeight = 0;
                this.previous = null;
            }
        }
        const before = this.previous;
        if (before) {
            before.clip.blendWeight = 1;
            before.clip.blendOrder = 0;
            before.clip.time = timeIn(before, now);
            layer.clip.blendWeight = Math.max(1e-4, smooth(mix));
            layer.clip.blendOrder = 1;
        } else {
            layer.clip.blendWeight = 1;
            layer.clip.blendOrder = 0;
        }
        layer.clip.time = timeIn(layer, now);
        this.evaluator.update(0);
    }

    private layer(name: string): Layer | null {
        const made = this.layers.get(name);
        if (made) return made;
        const track = this.tracks.get(name);
        if (!track) return null;
        // the clip never runs by itself: its time is set from the game clock each frame
        const clip = new AnimClip(track, 0, 1, false, false);
        clip.blendWeight = 0;
        this.evaluator.addClip(clip);
        const layer: Layer = { name, clip, length: track.duration, startedAt: 0, speed: 1, loop: false, from: 0 };
        this.layers.set(name, layer);
        return layer;
    }
}
