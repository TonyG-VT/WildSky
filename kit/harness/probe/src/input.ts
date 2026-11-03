// Input as DOM events (DESIGN.md §5.5): key, click and tap sequences sent with dispatchEvent, and the
// stand-in gamepad behind navigator.getGamepads. Timing (holds, key repeats, a tap's 80 ms) runs on the run's
// clock, so it follows piece time while the piece is stepped.

import {
  FIRST_TOUCH_POINTER_ID,
  KEY_REPEAT_DELAY_MS,
  KEY_REPEAT_EVERY_MS,
  KEY_START,
  MOUSE_POINTER_ID,
  PAD_BUTTONS,
  PAD_ID,
  PAD_START,
  PRESS_HOLD_MS,
  PRESSURE,
  STICK_LOG_DELTA,
  TAP_FORCE,
  TAP_HOLD_MS,
  TAP_RADIUS_PX,
  TAP_SIZE_PX,
} from './consts.ts';
import { anyFor, buttonFor, keyFor } from './kit.ts';
import type { Action, DeviceName, KitData, TouchDoes, TouchTarget } from './types.ts';
import { nowMs, round3 } from './util.ts';

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export interface InputLog {
  t: number;
  device: string;
  action: string;
  detail: unknown;
  after_frame: number | null;
}

interface KeyInfo {
  key: string;
  keyCode: number;
  location: number;
  letter: boolean;
  press: boolean; // gets a keypress
  modifier: boolean;
}

/** The key table (DESIGN.md §5.5): key, keyCode and location for each code the kit's mapping can name. */
export function keyInfo(code: string): KeyInfo {
  const m = /^Key([A-Z])$/.exec(code);
  if (m) return { key: m[1].toLowerCase(), keyCode: m[1].charCodeAt(0), location: 0, letter: true, press: true, modifier: false };
  const d = /^Digit([0-9])$/.exec(code);
  if (d) return { key: d[1], keyCode: d[1].charCodeAt(0), location: 0, letter: false, press: true, modifier: false };
  const table: Record<string, [string, number, number, boolean, boolean]> = {
    ArrowUp: ['ArrowUp', 38, 0, false, false],
    ArrowLeft: ['ArrowLeft', 37, 0, false, false],
    ArrowDown: ['ArrowDown', 40, 0, false, false],
    ArrowRight: ['ArrowRight', 39, 0, false, false],
    ShiftLeft: ['Shift', 16, 1, false, true],
    ShiftRight: ['Shift', 16, 2, false, true],
    Space: [' ', 32, 0, true, false],
    Escape: ['Escape', 27, 0, false, false],
    Enter: ['Enter', 13, 0, true, false],
    Tab: ['Tab', 9, 0, false, false],
  };
  const r = table[code];
  if (r) return { key: r[0], keyCode: r[1], location: r[2], letter: false, press: r[3], modifier: r[4] };
  return { key: code, keyCode: 0, location: 0, letter: false, press: false, modifier: false };
}

const BASE = { bubbles: true, cancelable: true, composed: true } as const;

/**
 * WebKit (Safari, and every iOS browser) sends a mouse's boundary events pointer and mouse in turn:
 * pointerover, mouseover, pointerenter, mouseenter. Blink and Gecko send both pointer events first.
 */
function webkitOrder(): boolean {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return /AppleWebKit\//.test(ua) && !/Chrom(e|ium)\//.test(ua);
}

type DocTouch = Document & {
  createTouch?: (view: Window, target: EventTarget, id: number, pageX: number, pageY: number, screenX: number, screenY: number, rx: number, ry: number, angle: number, force: number) => Touch;
  createTouchList?: (...touches: Touch[]) => TouchList;
};

/** One Touch: the Touch constructor, or WebKit's document.createTouch where the constructor is closed. */
function makeTouch(el: Element, id: number, x: number, y: number): Touch | null {
  try {
    return new Touch({ identifier: id, target: el, clientX: x, clientY: y, screenX: x, screenY: y, pageX: x + window.scrollX, pageY: y + window.scrollY, radiusX: TAP_RADIUS_PX, radiusY: TAP_RADIUS_PX, force: TAP_FORCE });
  } catch {
    /* WebKit: "Illegal constructor" */
  }
  const d = document as DocTouch;
  if (typeof d.createTouch !== 'function') return null;
  try {
    return d.createTouch(window, el, id, x + window.scrollX, y + window.scrollY, x, y, TAP_RADIUS_PX, TAP_RADIUS_PX, 0, TAP_FORCE);
  } catch {
    return null;
  }
}

/** A touch list for TouchEvent's init: WebKit takes only a TouchList (document.createTouchList), Blink an array. */
function touchList(touches: Touch[]): Touch[] {
  const d = document as DocTouch;
  if (typeof d.createTouchList === 'function') {
    try {
      return d.createTouchList(...touches) as unknown as Touch[];
    } catch {
      /* an array, then */
    }
  }
  return touches;
}

function defineCodes(e: Event, keyCode: number, charCode: number | null): void {
  try {
    Object.defineProperty(e, 'keyCode', { get: () => keyCode });
    Object.defineProperty(e, 'which', { get: () => keyCode });
    if (charCode !== null) Object.defineProperty(e, 'charCode', { get: () => charCode });
  } catch {
    /* a page that froze the prototype */
  }
}

function focusable(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.hasAttribute('tabindex')) return true;
  return /^(A|BUTTON|INPUT|SELECT|TEXTAREA|IFRAME)$/.test(el.tagName) || el.isContentEditable;
}

/** The stand-in gamepad (§5.5): one object, given by navigator.getGamepads() at index 0 on every call. */
export class StandInPad {
  readonly pad: {
    id: string;
    index: number;
    connected: boolean;
    mapping: string;
    timestamp: number;
    axes: number[];
    buttons: { pressed: boolean; touched: boolean; value: number }[];
    vibrationActuator: null;
  };
  installed = false;
  connected = false;

  constructor() {
    this.pad = {
      id: PAD_ID,
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: nowMs(),
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: PAD_BUTTONS }, () => ({ pressed: false, touched: false, value: 0 })),
      vibrationActuator: null,
    };
  }

  install(): boolean {
    const pad = this.pad;
    const list = (): unknown[] => [pad, null, null, null];
    try {
      Object.defineProperty(Navigator.prototype, 'getGamepads', { value: list, configurable: true, writable: true });
    } catch {
      /* fall through to the instance */
    }
    try {
      Object.defineProperty(navigator, 'getGamepads', { value: list, configurable: true, writable: true });
    } catch {
      /* already on the prototype */
    }
    this.installed = typeof navigator.getGamepads === 'function' && navigator.getGamepads()[0] === (pad as unknown);
    return this.installed;
  }

  /** The gamepadconnected event, once, when the sequence's input starts. */
  connect(): void {
    if (this.connected) return;
    this.connected = true;
    const ev = new Event('gamepadconnected', BASE);
    try {
      Object.defineProperty(ev, 'gamepad', { value: this.pad });
    } catch {
      /* hostile page */
    }
    window.dispatchEvent(ev);
  }

  private touch(): void {
    this.pad.timestamp = nowMs();
  }

  setAxes(lx: number, ly: number): boolean {
    const a = this.pad.axes;
    if (a[0] === lx && a[1] === ly) return false;
    a[0] = lx;
    a[1] = ly;
    this.touch();
    return true;
  }

  setButton(i: number, down: boolean): void {
    const b = this.pad.buttons[i];
    if (!b || b.pressed === down) return;
    b.pressed = down;
    b.touched = down;
    b.value = down ? 1 : 0;
    this.touch();
  }

  reset(): void {
    let changed = this.pad.axes.some((x) => x !== 0);
    this.pad.axes.fill(0);
    for (const b of this.pad.buttons) {
      if (b.pressed) changed = true;
      b.pressed = false;
      b.touched = false;
      b.value = 0;
    }
    if (changed) this.touch();
  }
}

export type Move = 'move_forward' | 'move_back' | 'move_left' | 'move_right';

export class Input {
  private clock: Clock;
  private kit: KitData;
  readonly device: DeviceName;
  private logFn: (entry: InputLog) => void;
  private targets: () => TouchTarget[];
  readonly pad = new StandInPad();
  private held = new Set<string>(); // key codes held
  private repeatKey: string | null = null;
  private repeatGen = 0;
  private nextTouchId = FIRST_TOUCH_POINTER_ID;
  private moveKeys = new Set<string>();
  private walkHeld = false;
  private lastStick: [number, number] = [0, 0];
  /** The element the mouse is over: the clicked one, or where a tap's compatibility mouse events went. */
  private mouseOver: Element | null = null;
  private readonly webkit = webkitOrder();
  started = false;

  constructor(clock: Clock, kit: KitData, device: DeviceName, log: (entry: InputLog) => void, targets: () => TouchTarget[]) {
    this.clock = clock;
    this.kit = kit;
    this.device = device;
    this.logFn = log;
    this.targets = targets;
  }

  setKit(kit: KitData): void {
    this.kit = kit;
  }

  log(action: string, detail: unknown, after_frame: number | null = null, device: string = this.device, t = nowMs()): void {
    this.logFn({ t: round3(t), device, action, detail, after_frame });
  }

  /** The sequence's input starts: the stand-in gamepad says it is connected. */
  begin(): void {
    if (this.started) return;
    this.started = true;
    if (this.device === 'pad') this.pad.connect();
  }

  // ---- keys ---------------------------------------------------------------------------------------------

  private keyTarget(): EventTarget {
    const a = document.activeElement;
    return a && a !== document.documentElement ? a : document.body ?? document.documentElement;
  }

  private shift(): boolean {
    return this.held.has('ShiftLeft') || this.held.has('ShiftRight');
  }

  private keyEvent(type: 'keydown' | 'keyup' | 'keypress', code: string, repeat: boolean): boolean {
    const info = keyInfo(code);
    const shift = this.shift() || (info.modifier && type === 'keydown');
    const key = info.letter && info.key.length === 1 && shift ? info.key.toUpperCase() : info.key;
    const e = new KeyboardEvent(type, { ...BASE, view: window, key, code, location: info.location, repeat, shiftKey: info.modifier ? type === 'keydown' : shift });
    if (type === 'keypress') {
      const ch = key === 'Enter' ? 13 : key.length === 1 ? key.charCodeAt(0) : 0;
      defineCodes(e, ch, ch);
    } else defineCodes(e, info.keyCode, 0);
    return this.keyTarget().dispatchEvent(e);
  }

  keyDown(code: string): void {
    if (this.held.has(code)) return;
    const info = keyInfo(code);
    this.held.add(code);
    this.keyEvent('keydown', code, false);
    if (info.press) this.keyEvent('keypress', code, false);
    if (!info.modifier) void this.repeatLoop(code);
  }

  keyUp(code: string): void {
    if (!this.held.has(code)) return;
    if (keyInfo(code).modifier) {
      this.keyEvent('keyup', code, false);
      this.held.delete(code);
    } else {
      this.held.delete(code);
      this.keyEvent('keyup', code, false);
    }
    if (this.repeatKey === code) this.repeatKey = null;
  }

  /** While a key is held: keydown with repeat (plus keypress) after 500 ms, then every 33 ms; only the last key pressed repeats. */
  private async repeatLoop(code: string): Promise<void> {
    const gen = ++this.repeatGen;
    this.repeatKey = code;
    const info = keyInfo(code);
    await this.clock.sleep(KEY_REPEAT_DELAY_MS);
    while (this.held.has(code) && this.repeatKey === code && this.repeatGen === gen) {
      this.keyEvent('keydown', code, true);
      if (info.press) this.keyEvent('keypress', code, true);
      await this.clock.sleep(KEY_REPEAT_EVERY_MS);
    }
  }

  // ---- pointer: click and tap ---------------------------------------------------------------------------

  private pointerInit(x: number, y: number, extra: PointerEventInit): PointerEventInit {
    return { ...BASE, view: window, clientX: x, clientY: y, screenX: x + (window.screenX || 0), screenY: y + (window.screenY || 0), ...extra };
  }

  private mouseInit(x: number, y: number, extra: MouseEventInit): MouseEventInit {
    return { ...BASE, view: window, clientX: x, clientY: y, screenX: x + (window.screenX || 0), screenY: y + (window.screenY || 0), ...extra };
  }

  /** The mouse click sequence (§5.5) at client CSS px. Returns the element it went to. */
  click(x: number, y: number): Element | null {
    const el = document.elementFromPoint(x, y);
    if (!el) return null;
    const p = { pointerId: MOUSE_POINTER_ID, pointerType: 'mouse', isPrimary: true, width: 1, height: 1 };
    const pointerOver = (type: string): boolean => el.dispatchEvent(new PointerEvent(type, this.pointerInit(x, y, { ...p, button: -1, buttons: 0, pressure: 0 })));
    const mouseOver = (type: string): boolean => el.dispatchEvent(new MouseEvent(type, this.mouseInit(x, y, { button: 0, buttons: 0 })));
    if (this.webkit) {
      pointerOver('pointerover');
      mouseOver('mouseover');
      pointerOver('pointerenter');
      mouseOver('mouseenter');
    } else {
      pointerOver('pointerover');
      pointerOver('pointerenter');
      mouseOver('mouseover');
      mouseOver('mouseenter');
    }
    this.mouseOver = el;
    el.dispatchEvent(new PointerEvent('pointermove', this.pointerInit(x, y, { ...p, button: -1, buttons: 0, pressure: 0 })));
    el.dispatchEvent(new MouseEvent('mousemove', this.mouseInit(x, y, { button: 0, buttons: 0 })));
    const downOk = el.dispatchEvent(new PointerEvent('pointerdown', this.pointerInit(x, y, { ...p, button: 0, buttons: 1, pressure: PRESSURE })));
    if (downOk) el.dispatchEvent(new MouseEvent('mousedown', this.mouseInit(x, y, { button: 0, buttons: 1, detail: 1 })));
    if (focusable(el)) {
      try {
        (el as HTMLElement).focus();
      } catch {
        /* hostile */
      }
    }
    el.dispatchEvent(new PointerEvent('pointerup', this.pointerInit(x, y, { ...p, button: 0, buttons: 0, pressure: 0 })));
    if (downOk) el.dispatchEvent(new MouseEvent('mouseup', this.mouseInit(x, y, { button: 0, buttons: 0, detail: 1 })));
    el.dispatchEvent(new PointerEvent('click', this.pointerInit(x, y, { ...p, button: 0, buttons: 0, pressure: 0, detail: 1 })));
    return el;
  }

  /** The touch tap sequence (§5.5) at client CSS px, with its 80 ms between down and up. */
  async tap(x: number, y: number): Promise<Element | null> {
    const el = document.elementFromPoint(x, y);
    if (!el) return null;
    const id = this.nextTouchId++;
    const p = { pointerId: id, pointerType: 'touch', isPrimary: true, width: TAP_SIZE_PX, height: TAP_SIZE_PX };
    el.dispatchEvent(new PointerEvent('pointerover', this.pointerInit(x, y, { ...p, button: -1, buttons: 0, pressure: 0 })));
    el.dispatchEvent(new PointerEvent('pointerenter', this.pointerInit(x, y, { ...p, button: -1, buttons: 0, pressure: 0 })));
    const downOk = el.dispatchEvent(new PointerEvent('pointerdown', this.pointerInit(x, y, { ...p, button: 0, buttons: 1, pressure: PRESSURE })));
    const hasTouch = 'ontouchstart' in window && typeof TouchEvent === 'function';
    let touchOk = true;
    let touch: Touch | null = hasTouch ? makeTouch(el, id, x, y) : null;
    if (touch) {
      try {
        touchOk = el.dispatchEvent(new TouchEvent('touchstart', { ...BASE, view: window, touches: touchList([touch]), targetTouches: touchList([touch]), changedTouches: touchList([touch]) }));
      } catch {
        touch = null;
      }
    }
    await this.clock.sleep(TAP_HOLD_MS);
    el.dispatchEvent(new PointerEvent('pointerup', this.pointerInit(x, y, { ...p, button: 0, buttons: 0, pressure: 0 })));
    el.dispatchEvent(new PointerEvent('pointerout', this.pointerInit(x, y, { ...p, button: -1, buttons: 0, pressure: 0 })));
    el.dispatchEvent(new PointerEvent('pointerleave', this.pointerInit(x, y, { ...p, button: -1, buttons: 0, pressure: 0 })));
    if (touch) {
      try {
        const endOk = el.dispatchEvent(new TouchEvent('touchend', { ...BASE, view: window, touches: touchList([]), targetTouches: touchList([]), changedTouches: touchList([touch]) }));
        touchOk = touchOk && endOk;
      } catch {
        /* no TouchEvent after all */
      }
    }
    if (touchOk) {
      // the compatibility mouse moves to the tap: boundary events when it lands on another element, as
      // Chrome, Safari and Firefox send them for a trusted tap
      if (this.mouseOver !== el) {
        const old = this.mouseOver;
        if (old && old.isConnected) {
          old.dispatchEvent(new MouseEvent('mouseout', this.mouseInit(x, y, { button: 0, buttons: 0, relatedTarget: el })));
          old.dispatchEvent(new MouseEvent('mouseleave', this.mouseInit(x, y, { button: 0, buttons: 0, relatedTarget: el })));
        }
        el.dispatchEvent(new MouseEvent('mouseover', this.mouseInit(x, y, { button: 0, buttons: 0, relatedTarget: old })));
        el.dispatchEvent(new MouseEvent('mouseenter', this.mouseInit(x, y, { button: 0, buttons: 0, relatedTarget: old })));
        this.mouseOver = el;
      }
      el.dispatchEvent(new MouseEvent('mousemove', this.mouseInit(x, y, { button: 0, buttons: 0 })));
      if (downOk) {
        el.dispatchEvent(new MouseEvent('mousedown', this.mouseInit(x, y, { button: 0, buttons: 1, detail: 1 })));
        el.dispatchEvent(new MouseEvent('mouseup', this.mouseInit(x, y, { button: 0, buttons: 0, detail: 1 })));
      }
      el.dispatchEvent(new PointerEvent('click', this.pointerInit(x, y, { ...p, button: 0, buttons: 0, pressure: 0, detail: 1 })));
    }
    return el;
  }

  // ---- actions ------------------------------------------------------------------------------------------

  /** The key an action uses: kit data's first code, or KEY_START for start ("press any key"). */
  keyCodeFor(action: Action): string | null {
    const k = keyFor(this.kit, action);
    if (k) return k;
    if (action === 'start' && (anyFor(this.kit, 'keys', 'start') || !this.kit.inputs?.keys?.start)) return KEY_START;
    return null;
  }

  /** The button an action uses: kit data's button, or PAD_START for start ("any button"). */
  buttonFor(action: Action): number | null {
    const b = buttonFor(this.kit, action);
    if (b !== null) return b;
    if (action === 'start') return PAD_START;
    return null;
  }

  targetFor(does: TouchDoes): TouchTarget | null {
    for (const t of this.targets()) if (t && t.does === does && Array.isArray(t.rect) && t.rect.length === 4) return t;
    return null;
  }

  /**
   * One press of an action with a device (the run's own unless given): a key or a button held for `hold` ms,
   * or a tap on the action's touch target (at `offset` from its middle). Logged on stream inputs, its time
   * taken just before the first event. Resolves once released; false when the action has nothing to press.
   */
  async press(action: Action, opts: { hold?: number; device?: DeviceName; after_frame?: number | null; detail?: Record<string, unknown>; offset?: [number, number] } = {}): Promise<boolean> {
    const device = opts.device ?? this.device;
    const hold = opts.hold ?? PRESS_HOLD_MS;
    const detail: Record<string, unknown> = { ...(opts.detail ?? {}) };
    if (device === 'keys') {
      const code = this.keyCodeFor(action);
      if (!code) return false;
      detail.code = code;
      detail.hold_ms = hold;
      this.log(action, detail, opts.after_frame ?? null, device);
      this.keyDown(code);
      await this.clock.sleep(hold);
      this.keyUp(code);
      return true;
    }
    if (device === 'pad') {
      const b = this.buttonFor(action);
      if (b === null) return false;
      detail.button = b;
      detail.hold_ms = hold;
      this.log(action, detail, opts.after_frame ?? null, device);
      this.pad.setButton(b, true);
      await this.clock.sleep(hold);
      this.pad.setButton(b, false);
      return true;
    }
    const target = this.targetFor(action as TouchDoes);
    if (!target) {
      this.log(action, { ...detail, missing_target: true }, opts.after_frame ?? null, device);
      return false;
    }
    const [x, y, w, h] = target.rect;
    const off = opts.offset ?? [0, 0];
    const px = x + w / 2 + off[0];
    const py = y + h / 2 + off[1];
    detail.x = round3(px);
    detail.y = round3(py);
    detail.rect = [x, y, w, h];
    this.log(action, detail, opts.after_frame ?? null, device);
    await this.tap(px, py);
    return true;
  }

  /** A tap at a client point (the touch bot's ground taps), logged as action 'tap'. */
  async tapAt(x: number, y: number, detail: Record<string, unknown> = {}): Promise<Element | null> {
    this.log('tap', { ...detail, x: round3(x), y: round3(y) });
    return this.tap(x, y);
  }

  /** A click at a client point (download's start at the page's centre), logged as action 'start' or 'click'. */
  clickAt(x: number, y: number, action = 'click', detail: Record<string, unknown> = {}): Element | null {
    this.log(action, { ...detail, x: round3(x), y: round3(y) }, null, 'mouse');
    return this.click(x, y);
  }

  /** Holds a set of move keys (and Shift to walk), releasing the rest. */
  setKeys(moves: Move[], walk: boolean): void {
    const want = new Set<string>();
    for (const m of moves) {
      const c = keyFor(this.kit, m);
      if (c) want.add(c);
    }
    const walkCode = keyFor(this.kit, 'walk');
    const changed = walk !== this.walkHeld || want.size !== this.moveKeys.size || [...want].some((c) => !this.moveKeys.has(c));
    if (!changed) return;
    if (walkCode && walk && !this.walkHeld) {
      this.keyDown(walkCode);
      this.walkHeld = true;
    }
    for (const c of [...this.moveKeys]) if (!want.has(c)) {
      this.keyUp(c);
      this.moveKeys.delete(c);
    }
    for (const c of want) if (!this.moveKeys.has(c)) {
      this.keyDown(c);
      this.moveKeys.add(c);
    }
    if (walkCode && !walk && this.walkHeld) {
      this.keyUp(walkCode);
      this.walkHeld = false;
    }
    this.log('move', { keys: [...want], walk });
  }

  /** Sets the stand-in gamepad's left stick (x right, y down, as the standard mapping has it). */
  setStick(x: number, y: number): void {
    const rx = Math.round(x * 1000) / 1000;
    const ry = Math.round(y * 1000) / 1000;
    if (!this.pad.setAxes(rx, ry)) return;
    if (Math.abs(rx - this.lastStick[0]) > STICK_LOG_DELTA || Math.abs(ry - this.lastStick[1]) > STICK_LOG_DELTA || (rx === 0 && ry === 0)) {
      this.lastStick = [rx, ry];
      this.log('move', { stick: [rx, ry] });
    }
  }

  /** Lets go of every key and button the bot holds. */
  releaseAll(): void {
    for (const c of [...this.held]) if (!keyInfo(c).modifier) this.keyUp(c);
    for (const c of [...this.held]) this.keyUp(c);
    this.moveKeys.clear();
    this.walkHeld = false;
    if (this.pad.installed) {
      const was = this.pad.pad.axes[0] !== 0 || this.pad.pad.axes[1] !== 0;
      this.pad.reset();
      if (was) this.log('move', { stick: [0, 0] });
      this.lastStick = [0, 0];
    }
  }

  get heldKeys(): string[] {
    return [...this.held];
  }
}
