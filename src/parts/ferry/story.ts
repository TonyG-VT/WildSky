// All time is in game seconds. The script waits for an actual line ending or
// an action. Looking around and previewing a reply never choose an answer.
export interface RidePort {
    say(id: string, done: () => void, started: () => void): void;
    choices(ids: readonly string[], accept: (id: string) => void): void;
    names(saved: string | null, accept: (name: string) => void): void;
    clearChoices(): void;
    help(ask: () => void): void;
    saveName(name: string): void;
    cue(id: string): void;
    finish(): void;
}
type Step = number | string;
const sleep = ['1.02', '1.03', '1.04'];
const bump = ['1.16', '1.17', '1.18'];
const early = ['1.10a', '1.10b', '1.10c'];
const prompts = ['sleep', 'bump', 'name'];
export const DOCK_TIME = 11;
export const GLIDE_TIME = 7.2;

export interface Action {
    bow: boolean;
    cabin: boolean;
    moving: boolean;
    pull: boolean;
    ready: boolean;
}

export class Ride {
    time = 0;
    line: string | null = null;
    task = 'glide';
    sleepReply: string | null = null;
    bumpReply: string | null = null;
    name: string | null;
    earlyPulls = 0;
    ripple = -1;
    gust = -1;
    pull = -1;
    reveal = -1;
    fourth = -1;
    haven = -1;
    mill = -1;
    dock = -1;
    help = 0;
    asked = false;
    readonly spoken: string[] = [];
    private port: RidePort;
    private steps: Step[] = [];
    private reactions: string[] = [];
    private delay = 0;
    private idle = 0;
    private cabinCall = false;
    private hornReady = false;
    private toot = false;

    constructor(port: RidePort, saved: string | null) {
        this.port = port;
        this.name = saved;
    }

    // The camera signals its actual landing, including when the player
    // steered early. Give the silent hint a beat before Gale calls.
    land(controls: readonly string[]) {
        if (this.task !== 'glide') return;
        this.queue(...(controls.length ? controls : [3.5]), '1.01', 'sleep');
        this.next();
    }

    private queue(...steps: Step[]) {
        this.steps.unshift(...steps);
        this.task = 'play';
        this.idle = 0;
    }

    private reply(id: string | null) {
        const first = this.task === 'sleep';
        if (!first && this.task !== 'bump') return;
        this.port.clearChoices();
        if (first) {
            this.sleepReply = id;
            this.queue('1.08', 1, '1.09', 0.8, 'bow');
            if (id) this.queue(id, ['1.05', '1.06', '1.07'][sleep.indexOf(id)]);
        } else {
            this.bumpReply = id;
            this.queue('1.23', '1.24', '1.25', '1.26', 1, '1.27', 'name');
            if (id) this.queue(id, ['1.19', '1.20', '1.21'][bump.indexOf(id)]);
            else this.queue('1.22');
        }
    }

    private chooseName(name: string) {
        if (this.task !== 'name') return;
        this.port.clearChoices();
        if (this.name !== name) this.port.saveName(name);
        this.name = name;
        this.queue('1.28.' + name, 1, '1.29', 0.8, '1.30', '1.31', '1.32', 'deck');
    }

    private speak(id: string) {
        this.line = id;
        this.spoken.push(id);
        if (id === '1.32') {
            this.port.cue('tassel-button-light');
            this.port.help(() => { this.help = 7; });
        }
        // Decoding can finish later than the request, especially on tablets.
        // Cue each reveal from the actual caption and voice start.
        let staged = false;
        const stage = () => {
            if (staged) return;
            staged = true;
            if (id === '1.34') this.fourth = 0;
            if (id === '1.36') this.haven = 0;
            if (id === '1.37') {
                this.mill = 0;
                this.port.cue('windmill-jerk');
            }
        };
        this.port.say(id, () => {
            stage();
            this.line = null;
            this.delay = 0.24;
            if (id === '1.41') this.hornReady = true;
        }, stage);
    }

    private next() {
        const step = this.steps.shift();
        if (typeof step === 'number') { this.delay = step; return; }
        if (!step) return;
        if (step.startsWith('1.') || step.startsWith('0.')) { this.speak(step); return; }
        this.task = step;
        this.idle = 0;
        switch (step) {
            case 'sleep': case 'bump':
                this.port.choices(step === 'sleep' ? sleep : bump, id => this.reply(id));
                break;
            case 'name':
                this.port.names(this.name, name => this.chooseName(name));
                break;
            case 'gust':
                this.gust = 0;
                this.port.cue('wind-gust');
                this.port.cue('tangle-flight');
                this.queue(3.4, '1.13', 0.8, '1.14', 1.5, '1.15', 'bump');
                break;
            case 'town':
                this.queue('1.36', '1.37', 1.2);
                if (this.sleepReply) this.steps.push(['1.38', '1.39', '1.40'][sleep.indexOf(this.sleepReply)], 1.2);
                this.steps.push('1.41', 'horn');
                break;
            case 'dock':
                this.dock = 0;
                break;
        }
    }

    get canPull() { return !this.asked && (this.pull < 0 || this.pull > 2.9); }
    get atHorn() { return this.hornReady && !this.asked; }

    // Hold the camera and Gale's gesture across the short breath between
    // lines. The caption still ends at the recording's last word.
    get stagingCue() {
        const last = this.spoken.at(-1);
        return this.line ?? (last === '1.23' || last === '1.24' || last === '1.25' ? last : null);
    }

    step(dt: number, action: Action) {
        this.time += dt;
        this.idle += dt;
        this.help = Math.max(0, this.help - dt);
        this.delay -= dt;
        for (const field of ['ripple', 'gust', 'pull', 'reveal', 'fourth', 'haven', 'mill', 'dock'] as const) {
            if (this[field] >= 0) this[field] += dt;
        }
        if (this.gust >= 0) {
            for (const [at, sound] of [[0.25, 'deck-lurch'], [1.2, 'tangle-bonk'], [1.42, 'tassel-unknot'], [2.3, 'tassel-dizzy']] as const)
                if (this.gust >= at && this.gust - dt < at) this.port.cue(sound);
        }
        if (this.dock >= 9 && this.dock - dt < 9) this.port.cue('ferry-tie-up');
        if (this.toot && this.pull >= 0.45) {
            this.toot = false;
            this.port.cue('horn-toot');
        }
        if (action.pull && this.canPull) {
            this.pull = 0;
            this.toot = true;
            this.port.cue('horn-pull');
            if (this.atHorn) {
                this.asked = true;
                this.help = 0;
                this.steps = [];
                this.queue(1, '1.43', 'dock');
            } else {
                this.reactions.push(early[this.earlyPulls++ % early.length]);
            }
        }
        if (action.moving && (this.task === 'sleep' || this.task === 'bump')) this.reply(null);
        if (this.line || this.delay > 0 || (this.pull >= 0 && this.pull < 2.9)) return;
        if (this.reactions.length && !prompts.includes(this.task)) {
            this.speak(this.reactions.shift()!);
            return;
        }
        switch (this.task) {
            case 'play':
                this.next();
                break;
            case 'bow':
                if (action.bow) {
                    this.ripple = 0;
                    this.queue(1, '1.12', 'gust');
                } else if (this.idle >= 20) {
                    this.idle = 0;
                    this.speak('1.11');
                }
                break;
            case 'deck':
                if (action.cabin) {
                    if (!this.cabinCall || this.idle >= 20) {
                        this.cabinCall = true;
                        this.idle = 0;
                        this.speak('1.11');
                    }
                } else if (action.ready) {
                    this.reveal = 0;
                    this.port.cue('cloud-bank-pass');
                    this.queue(1.65, '1.33', 0.8, '1.34', '1.35', 'town');
                }
                break;
            case 'horn':
                // The captain can mime as often as needed at the wheel.
                // Leave quiet time for the child to get down the steps.
                if (this.idle >= 20) {
                    this.speak('1.42');
                    this.idle = 0;
                }
                break;
            case 'dock':
                if (this.dock >= DOCK_TIME) {
                    this.task = 'finished';
                    this.port.finish();
                }
                break;
        }
    }

    // The run can ask for a retry after a failed transition. Keep the ship at
    // the pier and the gate open. Never ask the player to sound the horn twice.
    retry() {
        this.task = 'dock';
        this.delay = 2;
    }
}
