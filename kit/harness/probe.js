/* M1 probe, built from kit/harness/probe/src/ by kit/harness/node/tools/build-probe.mjs; don't edit it here.
   harness 0.1.0; probe/src sha256 ebaeff34135c3a5042c2c291ab53137043147e02aca4008a3daef097507f63d3 */
(() => {
  var __defProp = Object.defineProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // ../probe/src/consts.ts
  var PROBE_VERSION = "0.1.0";
  var HOOK_WAIT_MS = 12e4;
  var GOLDEN_WAIT_MS = 12e4;
  var HOOK_POLL_MS = 50;
  var MEASURE_READ_MS = 200;
  var MEASURE_DRAIN_MS = 1e3;
  var WINDOW_RAF_MS = 2e3;
  var WINDOW_RAF_TOLERANCE = 0.03;
  var DEFAULT_HZ = 120;
  var KEY_REPEAT_DELAY_MS = 500;
  var KEY_REPEAT_EVERY_MS = 33;
  var TAP_HOLD_MS = 80;
  var TAP_SIZE_PX = 20;
  var TAP_RADIUS_PX = 10;
  var TAP_FORCE = 0.5;
  var PRESSURE = 0.5;
  var MOUSE_POINTER_ID = 1;
  var FIRST_TOUCH_POINTER_ID = 2;
  var PAD_ID = "M1 probe gamepad (STANDARD GAMEPAD)";
  var PAD_BUTTONS = 17;
  var FROM_REST_WAIT_MS = 2e3;
  var KEY_START = "Enter";
  var PAD_START = 9;
  var BOT_REACH_M = 0.6;
  var BOT_PROGRESS_M = 0.3;
  var BOT_PROGRESS_MS = 3e3;
  var BOT_SIDESTEP_MS = 1e3;
  var BOT_TRIES = 3;
  var BOT_WALK_STICK = 0.45;
  var BOT_SLOW_M = 1.5;
  var BOT_TOUCH_FALLBACK_PX = 300;
  var BOT_ARRIVE_MS = 1e3;
  var R7_TAIL_MS = 3e3;
  var G6_FOLLOW_DELAY_MS = 2e3;
  var G6_CHIME = 3;
  var LOSS_DRAIN_MS = 100;
  var CONTROL_PROBE_EVERY_MS = 500;
  var CONTROL_PROBE_HOLD_MS = 100;
  var G10_GAP_MS = 700;
  var G10_HOLD_MS = 100;
  var G10_CALL_SETTLE_MS = 1e3;
  var G2_CALL_SETTLE_MS = 1e3;
  var G10_FALL_INLAND_M = 3;
  var G10_FALL_PAST_M = 2;
  var K14_READ_MS = 3e3;
  var BURST_MS = 1500;
  var FRAMES_POST_MS = 1e4;
  var CUT_CHARS = 2048;
  var TEXT_CUT_CHARS = 2048;
  var BUILDER_MARK_WAIT_MS = 12e4;
  var BUILDER_FRAMES_MS = 5e3;
  var BUILDER_SETUP_SHOT_MS = 2e3;
  var MAX_BATCH_CHARS = 4e6;
  var LOSS_BATCH_CHARS = 16e3;
  var KEEPALIVE_BUDGET = 6e4;
  var POST_RETRY_FIRST_MS = 500;
  var POST_RETRY_MAX_MS = 8e3;
  var END_FLUSH_MS = 3e4;
  var DRIVER_WAIT_MS = 3e4;
  var LOSS_FLUSH_MS = 1e3;
  var FRAME_RING = 16384;
  var EVENT_HISTORY = 5e4;
  var PRESS_HOLD_MS = 100;
  var READY_WAIT_MS = 12e4;
  var START_WAIT_MS = 1e4;
  var FIRST_FRAME_WAIT_MS = 18e5;
  var FIRST_PLAY_WAIT_MS = 18e5;
  var LEG_TIMEOUT_MS = 24e4;
  var CLIMB_TIMEOUT_MS = 3e4;
  var PUSH_HOLD_MS = 3e3;
  var HOME_EXTRA_MS = 3e4;
  var DONE_WAIT_MS = 18e4;
  var FRAMING_WAIT_MS = 15e3;
  var HELP_OFFER_WAIT_MS = 12e4;
  var HELP_TARGET_WAIT_MS = 15e3;
  var HELP_MAX_TAPS = 8;
  var STEP_DRAW_TIMEOUT_MS = 2e4;
  var HOOK_CALL_WAIT_MS = 2e4;
  var SETUP_FRAME_WAIT_MS = 1e4;
  var POST_WALK_SPEED = 2;
  var FALL_WALK_SPEED = 3;
  var JUMP_WALK_SPEED = 2;
  var K14_WALK_SPEED = 1.5;
  var FALL_WAIT_EXTRA_MS = 8e3;
  var JUMP_STEP_LIMIT = 900;
  var JUMP_PRESS_FRAMES = 3;
  var PAIR_AVOID_EXTRA_M = 2.5;
  var TOUCH_RETAP_MS = 1500;
  var TOUCH_MIN_TAP_GAP_MS = 400;
  var TOUCH_TAP_LIFT_M = 0.5;
  var STICK_LOG_DELTA = 0.05;
  var G2_ANSWER_WAIT_MS = 1500;
  var G3_MOVE_HOLD_MS = 500;
  var G12_MERGE_WAIT_MS = 6e3;
  var G12_DECLINE_EXTRA_MS = 1e3;
  var CROP_SIZE = [480, 270];
  var ROOF_MARGIN_M = 0.6;
  var GROUND_MARGIN_M = 0.6;
  var NEAR_PLACE_M = 8;
  var LOG_EVERY_KIND = 20;

  // ../probe/src/util.ts
  var nowMs = () => performance.now();
  var round3 = (x) => Math.round(x * 1e3) / 1e3;
  function cut(s, max = CUT_CHARS) {
    const str = typeof s === "string" ? s : String(s);
    return str.length > max ? `${str.slice(0, max)}…` : str;
  }
  function safeJson(v) {
    try {
      const out = JSON.stringify(v, (_k, val) => {
        if (typeof val === "string" && val.length > CUT_CHARS) return `${val.slice(0, CUT_CHARS)}…`;
        if (typeof val === "bigint") return String(val);
        if (typeof val === "number" && !Number.isFinite(val)) return null;
        return val;
      });
      return typeof out === "string" ? out : null;
    } catch {
      return null;
    }
  }
  function plainCopy(v) {
    const s = safeJson(v);
    if (s === null) return null;
    try {
      return JSON.parse(s);
    } catch {
      return null;
    }
  }
  function errText(err) {
    if (err instanceof Error) return cut(`${err.name}: ${err.message}`);
    return cut(String(err));
  }
  var SeqError = class extends Error {
    constructor(kind, code, detail) {
      super(`${kind}: ${code}`);
      __publicField(this, "kind");
      __publicField(this, "code");
      __publicField(this, "detail");
      this.name = "SeqError";
      this.kind = kind;
      this.code = code;
      this.detail = detail ?? null;
    }
  };
  function voidRun(code, detail) {
    throw new SeqError("void", code, detail);
  }
  function failRun(code, detail) {
    throw new SeqError("error", code, detail);
  }
  var Aborted = class extends Error {
    constructor() {
      super("aborted");
      this.name = "Aborted";
    }
  };
  var Ctl = class {
    constructor() {
      __publicField(this, "aborted", false);
      __publicField(this, "fns", []);
    }
    abort() {
      if (this.aborted) return;
      this.aborted = true;
      for (const f of this.fns.splice(0)) {
        try {
          f();
        } catch {
        }
      }
    }
    onAbort(f) {
      if (this.aborted) {
        f();
        return () => {
        };
      }
      this.fns.push(f);
      return () => {
        const i = this.fns.indexOf(f);
        if (i >= 0) this.fns.splice(i, 1);
      };
    }
    check() {
      if (this.aborted) throw new Aborted();
    }
  };
  function isObj(v) {
    return typeof v === "object" && v !== null && !Array.isArray(v);
  }
  function isV3(v) {
    return Array.isArray(v) && v.length >= 3 && v.every((x, i) => i > 2 || typeof x === "number" && Number.isFinite(x));
  }
  function hex(buf) {
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  function spreadIndex(k, count, n) {
    if (n <= 0) return -1;
    return Math.min(n - 1, Math.floor((k + 0.5) * n / count));
  }
  function stepMs(k, fps) {
    return Math.round(k * 1e3 / fps) - Math.round((k - 1) * 1e3 / fps);
  }
  function turnDeg(a, b) {
    let d = Math.abs(a - b) % 360;
    if (d > 180) d = 360 - d;
    return d;
  }
  function realSleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
  }
  function within(p, ms, fallback) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(fallback), ms);
      p.then(
        (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        () => {
          clearTimeout(timer);
          resolve(fallback);
        }
      );
    });
  }
  var Latch = class {
    constructor() {
      __publicField(this, "fns", []);
      __publicField(this, "value");
      __publicField(this, "isOpen", false);
    }
    open(v) {
      if (this.isOpen) return;
      this.isOpen = true;
      this.value = v;
      for (const f of this.fns.splice(0)) f(v);
    }
    wait() {
      if (this.isOpen) return Promise.resolve(this.value);
      return new Promise((r) => this.fns.push(r));
    }
  };

  // ../probe/src/kit.ts
  var KIT_BASE = "/m1-kit/";
  async function fetchBytes(path) {
    const res = await fetch(path, { cache: "no-store", credentials: "same-origin" });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return res.arrayBuffer();
  }
  async function sha256(buf) {
    try {
      const subtle = globalThis.crypto?.subtle;
      if (!subtle) return null;
      return hex(await subtle.digest("SHA-256", buf));
    } catch {
      return null;
    }
  }
  async function fetchJson(path, missing) {
    let buf;
    try {
      buf = await fetchBytes(path);
    } catch (err) {
      failRun(missing, String(err));
    }
    try {
      return JSON.parse(new TextDecoder().decode(buf));
    } catch {
      failRun(`${missing.replace(/-missing$/, "")}-not-json`, path);
    }
  }
  async function fetchKit() {
    let buf;
    try {
      buf = await fetchBytes(`${KIT_BASE}kit-data.json`);
    } catch (err) {
      failRun("kit-data-missing", String(err));
    }
    let kit;
    try {
      kit = JSON.parse(new TextDecoder().decode(buf));
    } catch {
      failRun("kit-data-not-json");
    }
    if (!isObj(kit) || kit.format !== "m1-kit-data/1") failRun("kit-data-format", isObj(kit) ? kit.format : null);
    const k = kit;
    if (!isObj(k.n) || !isObj(k.window) || !isObj(k.ids) || !isObj(k.inputs) || !isObj(k.anchors)) failRun("kit-data-shape");
    return { kit: k, sha256: await sha256(buf) };
  }
  async function fetchRoute(id) {
    const data = await fetchJson(`${KIT_BASE}routes/${encodeURIComponent(id)}.json`, "route-file-missing");
    if (!isObj(data) || data.format !== "m1-route/1" || !Array.isArray(data.parts) || !data.parts.length) failRun("route-file-format", id);
    return data;
  }
  async function fetchBot() {
    const data = await fetchJson(`${KIT_BASE}bot.json`, "bot-file-missing");
    if (!isObj(data) || data.format !== "m1-bot/1" || !isObj(data.paths)) failRun("bot-file-format");
    return data;
  }
  async function fetchG14() {
    const data = await fetchJson(`${KIT_BASE}routes/g14.json`, "g14-file-missing");
    if (!isObj(data) || data.format !== "m1-g14/1" || !Array.isArray(data.solids) || !Array.isArray(data.spots)) failRun("g14-file-format");
    return data;
  }
  async function fetchGoldenJob(run2) {
    const q = run2 ? `?run=${encodeURIComponent(run2)}` : "";
    const data = await fetchJson(`${KIT_BASE}golden-job${q}`, "golden-job-missing");
    if (!isObj(data) || data.format !== "m1-golden-job/1" || !Array.isArray(data.cases)) failRun("golden-job-format");
    return data;
  }
  function need(kit, name) {
    const v = kit.n?.[name];
    if (typeof v !== "number" || !Number.isFinite(v)) failRun("kit-number-missing", name);
    return v;
  }
  function anchor(kit, id) {
    const a = kit.anchors?.[id] ?? kit.anchors?.[`anchor.${id}`];
    if (!a || !Array.isArray(a.p) || a.p.length < 3) failRun("kit-anchor-missing", id);
    return [a.p[0], a.p[1], a.p[2]];
  }
  function anchorYaw(kit, id) {
    const a = kit.anchors?.[id] ?? kit.anchors?.[`anchor.${id}`];
    return a && typeof a.yaw === "number" ? a.yaw : 0;
  }
  function keyFor(kit, action) {
    const list = kit.inputs?.keys?.[action];
    if (!Array.isArray(list)) return null;
    const code = list.find((c) => typeof c === "string" && /^[A-Za-z][A-Za-z0-9]*$/.test(c));
    return code ?? null;
  }
  function buttonFor(kit, action) {
    const b = kit.inputs?.pad?.[action];
    return typeof b === "number" && Number.isInteger(b) && b >= 0 && b < 17 ? b : null;
  }
  function anyFor(kit, device, action) {
    const list = kit.inputs?.any?.[device];
    return Array.isArray(list) && list.includes(action);
  }
  function groupId(g) {
    if (g === "grass" || g === "long-grass") return "long-grass";
    if (g === "roof" || g === "barrel") return g;
    failRun("bad-group", g);
  }
  function captionTable(kit) {
    const out = /* @__PURE__ */ new Map();
    for (const [line, def] of Object.entries(kit.lines ?? {})) {
      (def?.variants ?? []).forEach((v, i) => {
        if (typeof v?.caption === "string" && v.caption.trim()) out.set(collapse(v.caption), { line, variant: i + 1 });
      });
    }
    return out;
  }
  function collapse(s) {
    return s.replace(/\s+/g, " ").trim();
  }

  // ../probe/src/captions.ts
  var STYLE_KEYS = [
    "color",
    "font-weight",
    "font-size",
    "line-height",
    "font-family",
    "text-align",
    "background-color",
    "padding-top",
    "padding-right",
    "padding-bottom",
    "padding-left",
    "border-top-width",
    "border-right-width",
    "border-bottom-width",
    "border-left-width",
    "border-top-style",
    "border-right-style",
    "border-bottom-style",
    "border-left-style",
    "border-top-left-radius",
    "border-top-right-radius",
    "border-bottom-right-radius",
    "border-bottom-left-radius",
    "box-shadow",
    "outline-style",
    "outline-width",
    "animation-name",
    "animation-duration",
    "transition-property",
    "transition-duration",
    "opacity",
    "display",
    "visibility",
    "white-space",
    "position",
    "z-index"
  ];
  var SKIP = /* @__PURE__ */ new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "TITLE", "HEAD", "META", "LINK"]);
  function roots(page) {
    const out = [document];
    for (const r of page.shadowRoots) if (r.root) out.push(r.root);
    return out;
  }
  function deepElementFromPoint(page, x, y) {
    let el = document.elementFromPoint(x, y);
    for (let depth = 0; el && depth < 32; depth++) {
      const host = el;
      const root = host.shadowRoot ?? page.shadowRoots.find((r) => r.host === host)?.root ?? null;
      if (!root || typeof root.elementFromPoint !== "function") break;
      const inner = root.elementFromPoint(x, y);
      if (!inner || inner === host) break;
      el = inner;
    }
    return el;
  }
  function asHitTarget(el, fn) {
    const st = el.style;
    if (!st || typeof st.setProperty !== "function") return fn();
    let hadAttr = true;
    let old = "";
    let prio = "";
    try {
      hadAttr = el.hasAttribute("style");
      old = st.getPropertyValue("pointer-events");
      prio = st.getPropertyPriority("pointer-events");
      st.setProperty("pointer-events", "auto", "important");
    } catch {
      return fn();
    }
    try {
      return fn();
    } finally {
      try {
        if (old) st.setProperty("pointer-events", old, prio);
        else st.removeProperty("pointer-events");
        if (!hadAttr && !el.getAttribute("style")) el.removeAttribute("style");
      } catch {
      }
    }
  }
  function within2(inner, outer) {
    let n = inner;
    for (let depth = 0; n && depth < 4096; depth++) {
      if (n === outer) return true;
      const parent = n.parentNode;
      n = parent instanceof ShadowRoot ? parent.host : parent;
    }
    return false;
  }
  function opacityChain(el) {
    let o = 1;
    let n = el;
    for (let depth = 0; n && depth < 4096; depth++) {
      const v = parseFloat(getComputedStyle(n).opacity);
      if (Number.isFinite(v)) o *= v;
      const parent = n.parentNode;
      n = parent instanceof ShadowRoot ? parent.host : parent instanceof Element ? parent : null;
    }
    return o;
  }
  function makeCaptionSearch(kit, page) {
    const table = captionTable(kit);
    let minLen = Infinity;
    let maxLen = 0;
    for (const k of table.keys()) {
      minLen = Math.min(minLen, k.length);
      maxLen = Math.max(maxLen, k.length);
    }
    return function find() {
      if (!table.size) return [];
      const matches = [];
      for (const root of roots(page)) {
        let all;
        try {
          all = root.querySelectorAll("*");
        } catch {
          continue;
        }
        for (const el of all) {
          if (SKIP.has(el.tagName)) continue;
          const raw = el.textContent;
          if (!raw || raw.length < minLen || raw.length > maxLen * 4 + 256) continue;
          const text = collapse(raw);
          const hit = table.get(text);
          if (hit) matches.push({ el, line: hit.line, variant: hit.variant, text });
        }
      }
      const inner = matches.filter((m) => !matches.some((o) => o !== m && o.el !== m.el && within2(o.el, m.el)));
      const out = [];
      for (const m of inner) {
        const el = m.el;
        const cs = getComputedStyle(el);
        const style = {};
        for (const k of STYLE_KEYS) style[k] = cut(cs.getPropertyValue(k), 300);
        const r = el.getBoundingClientRect();
        let textW = 0;
        let lineCount = 0;
        try {
          const range = document.createRange();
          range.selectNodeContents(el);
          textW = range.getBoundingClientRect().width;
          const tops = [...range.getClientRects()].filter((q) => q.width > 0 && q.height > 0).map((q) => q.top).sort((a, b) => a - b);
          for (let i = 0; i < tops.length; i++) if (i === 0 || tops[i] - tops[i - 1] > 4) lineCount++;
        } catch {
        }
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const hitEl = r.width > 0 && r.height > 0 ? asHitTarget(el, () => deepElementFromPoint(page, cx, cy)) : null;
        const onTop = !!hitEl && within2(hitEl, el);
        const displayed = el.getClientRects().length > 0 && (typeof el.checkVisibility !== "function" || el.checkVisibility());
        const visible = displayed && cs.visibility === "visible" && opacityChain(el) === 1 && r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight;
        out.push({
          line: m.line,
          variant: m.variant,
          text: cut(m.text, 500),
          style,
          rect: [round3(r.left), round3(r.top), round3(r.width), round3(r.height)],
          text_w: round3(textW),
          lines: lineCount,
          on_top: onTop,
          visible
        });
      }
      return out;
    };
  }
  function visibleText(kit, page) {
    let text = "";
    try {
      text = document.body ? document.body.innerText : "";
    } catch {
      text = "";
    }
    for (const r of page.shadowRoots) {
      try {
        for (const child of r.root.children) if (child instanceof HTMLElement) text += `
${child.innerText}`;
      } catch {
      }
    }
    let flat = collapse(text);
    if (kit) {
      const captions = [...captionTable(kit).keys()].sort((a, b) => b.length - a.length);
      for (const c of captions) if (c) flat = flat.split(c).join(" ");
      flat = collapse(flat);
    }
    return cut(flat, TEXT_CUT_CHARS);
  }

  // ../probe/src/ctx.ts
  function sleep(ctx, ms, ctl = ctx.ctl) {
    ctl.check();
    return new Promise((resolve, reject) => {
      let done = false;
      const off = ctl.onAbort(() => {
        if (done) return;
        done = true;
        reject(new Aborted());
      });
      void ctx.rt.clock.sleep(ms).then(() => {
        if (done) return;
        done = true;
        off();
        resolve();
      });
    });
  }
  function nextRead(ctx, ctl = ctx.ctl, realMs = 6e4) {
    ctl.check();
    return new Promise((resolve, reject) => {
      let done = false;
      const off = ctl.onAbort(() => {
        if (done) return;
        done = true;
        reject(new Aborted());
      });
      void ctx.rt.nextRead(realMs).then((r) => {
        if (done) return;
        done = true;
        off();
        resolve(r);
      });
    });
  }
  function nextDrawn(ctx, ctl = ctx.ctl, realMs = 6e4) {
    ctl.check();
    return new Promise((resolve, reject) => {
      let done = false;
      const off = ctl.onAbort(() => {
        if (done) return;
        done = true;
        reject(new Aborted());
      });
      void ctx.rt.nextDrawn(realMs).then((r) => {
        if (done) return;
        done = true;
        off();
        resolve(r);
      });
    });
  }
  async function untilRead(ctx, pred, ms, ctl = ctx.ctl) {
    const clock = ctx.rt.clock;
    const t0 = clock.now();
    const last = ctx.rt.read;
    if (last && pred(last)) return last;
    for (; ; ) {
      const left = ms - (clock.now() - t0);
      if (left <= 0) return null;
      const r = await nextRead(ctx, ctl, clock.stepped ? 6e4 : Math.max(50, Math.min(left, 6e4)));
      if (r && pred(r)) return r;
      if (!r && !clock.stepped && clock.now() - t0 >= ms) return null;
    }
  }
  async function untilEvent(ctx, pred, from, ms, ctl = ctx.ctl) {
    const clock = ctx.rt.clock;
    const t0 = clock.now();
    for (; ; ) {
      ctl.check();
      const found = ctx.rt.eventsSince(from, pred)[0];
      if (found) return found;
      const left = ms - (clock.now() - t0);
      if (left <= 0) return null;
      if (clock.stepped) {
        await nextDrawn(ctx, ctl);
      } else {
        const ev = await new Promise((resolve, reject) => {
          let done = false;
          const off = ctl.onAbort(() => {
            if (done) return;
            done = true;
            reject(new Aborted());
          });
          void ctx.rt.waitEvent(pred, from, Math.max(10, left)).then((v) => {
            if (done) return;
            done = true;
            off();
            resolve(v);
          });
        });
        if (ev) return ev;
      }
    }
  }
  async function callHook(ctx, name, fn) {
    let out;
    try {
      out = fn();
    } catch (err) {
      failRun("hook-call-threw", { call: name, error: errText(err) });
    }
    if (out && typeof out.then === "function") {
      const marker = {};
      const v = await within(Promise.resolve(out), HOOK_CALL_WAIT_MS, marker);
      if (v === marker) ctx.log("probe", { kind: "hook-call-slow", call: name, waited_ms: HOOK_CALL_WAIT_MS });
      return v === marker ? void 0 : v;
    }
    return out;
  }
  async function waitReady(ctx) {
    const r = await untilRead(
      ctx,
      (x) => {
        const ready = x.s?.ready;
        return !!ready && ready.collisions === true && ready.sounds === true && ready.assets === true;
      },
      READY_WAIT_MS
    );
    if (!r) ctx.log("probe", { kind: "not-ready", waited_ms: READY_WAIT_MS, ready: ctx.rt.read?.s?.ready ?? null });
    return !!r;
  }
  var readyOnce = false;
  async function doSetup(ctx, name) {
    if (!ctx.kit.ids.setups.includes(name)) failRun("unknown-setup", name);
    if (!readyOnce) {
      readyOnce = true;
      const fif = await waitMark(ctx, "m1:first-interactive-frame", READY_WAIT_MS);
      if (fif === null) ctx.log("probe", { kind: "no-first-interactive-frame", waited_ms: READY_WAIT_MS, before: `setup(${name})` });
      await waitReady(ctx);
    }
    ctx.input.releaseAll();
    const before = ctx.rt.n;
    await callHook(ctx, `setup(${name})`, () => ctx.hook.setup(name));
    ctx.log("probe", { kind: "setup", name, t: ctx.rt.clock.now() });
    const r = await untilRead(ctx, (x) => x.n > before, SETUP_FRAME_WAIT_MS);
    if (!r) ctx.log("probe", { kind: "setup-no-frame", name, waited_ms: SETUP_FRAME_WAIT_MS });
    return r;
  }
  function waitMark(ctx, name, ms) {
    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        resolve(null);
      }, ms);
      ctx.page.onMark(name, (t) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(t);
      });
    });
  }
  async function pressStart(ctx, device = ctx.device) {
    const mark = await waitMark(ctx, "m1:first-interactive-frame", READY_WAIT_MS);
    if (mark === null) ctx.log("probe", { kind: "no-first-interactive-frame", waited_ms: READY_WAIT_MS });
    ctx.input.begin();
    if (device === "touch") {
      const r = await untilRead(ctx, (x) => Array.isArray(x.s?.touch_targets) && x.s.touch_targets.some((t) => t && t.does === "start"), START_WAIT_MS);
      if (!r) ctx.log("probe", { kind: "no-start-target" });
    }
    const sent = await ctx.input.press("start", { device });
    if (!sent) ctx.log("probe", { kind: "start-not-sent", device });
    const started = await untilRead(ctx, (x) => x.s?.started === true, START_WAIT_MS);
    if (!started) ctx.log("probe", { kind: "not-started", waited_ms: START_WAIT_MS });
    return !!started;
  }
  function playerPos(r) {
    const p = r?.s?.player?.position;
    return Array.isArray(p) && p.length >= 3 && p.every((v, i) => i > 2 || typeof v === "number" && Number.isFinite(v)) ? [p[0], p[1], p[2]] : null;
  }
  function readAge(ctx, r) {
    return ctx.rt.clock.stepped ? 0 : Math.max(0, nowMs() - r.t);
  }

  // ../probe/src/input.ts
  function keyInfo(code) {
    const m = /^Key([A-Z])$/.exec(code);
    if (m) return { key: m[1].toLowerCase(), keyCode: m[1].charCodeAt(0), location: 0, letter: true, press: true, modifier: false };
    const d = /^Digit([0-9])$/.exec(code);
    if (d) return { key: d[1], keyCode: d[1].charCodeAt(0), location: 0, letter: false, press: true, modifier: false };
    const table = {
      ArrowUp: ["ArrowUp", 38, 0, false, false],
      ArrowLeft: ["ArrowLeft", 37, 0, false, false],
      ArrowDown: ["ArrowDown", 40, 0, false, false],
      ArrowRight: ["ArrowRight", 39, 0, false, false],
      ShiftLeft: ["Shift", 16, 1, false, true],
      ShiftRight: ["Shift", 16, 2, false, true],
      Space: [" ", 32, 0, true, false],
      Escape: ["Escape", 27, 0, false, false],
      Enter: ["Enter", 13, 0, true, false],
      Tab: ["Tab", 9, 0, false, false]
    };
    const r = table[code];
    if (r) return { key: r[0], keyCode: r[1], location: r[2], letter: false, press: r[3], modifier: r[4] };
    return { key: code, keyCode: 0, location: 0, letter: false, press: false, modifier: false };
  }
  var BASE = { bubbles: true, cancelable: true, composed: true };
  function webkitOrder() {
    const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
    return /AppleWebKit\//.test(ua) && !/Chrom(e|ium)\//.test(ua);
  }
  function makeTouch(el, id, x, y) {
    try {
      return new Touch({ identifier: id, target: el, clientX: x, clientY: y, screenX: x, screenY: y, pageX: x + window.scrollX, pageY: y + window.scrollY, radiusX: TAP_RADIUS_PX, radiusY: TAP_RADIUS_PX, force: TAP_FORCE });
    } catch {
    }
    const d = document;
    if (typeof d.createTouch !== "function") return null;
    try {
      return d.createTouch(window, el, id, x + window.scrollX, y + window.scrollY, x, y, TAP_RADIUS_PX, TAP_RADIUS_PX, 0, TAP_FORCE);
    } catch {
      return null;
    }
  }
  function touchList(touches) {
    const d = document;
    if (typeof d.createTouchList === "function") {
      try {
        return d.createTouchList(...touches);
      } catch {
      }
    }
    return touches;
  }
  function defineCodes(e, keyCode, charCode) {
    try {
      Object.defineProperty(e, "keyCode", { get: () => keyCode });
      Object.defineProperty(e, "which", { get: () => keyCode });
      if (charCode !== null) Object.defineProperty(e, "charCode", { get: () => charCode });
    } catch {
    }
  }
  function focusable(el) {
    if (!(el instanceof HTMLElement)) return false;
    if (el.hasAttribute("tabindex")) return true;
    return /^(A|BUTTON|INPUT|SELECT|TEXTAREA|IFRAME)$/.test(el.tagName) || el.isContentEditable;
  }
  var StandInPad = class {
    constructor() {
      __publicField(this, "pad");
      __publicField(this, "installed", false);
      __publicField(this, "connected", false);
      this.pad = {
        id: PAD_ID,
        index: 0,
        connected: true,
        mapping: "standard",
        timestamp: nowMs(),
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: PAD_BUTTONS }, () => ({ pressed: false, touched: false, value: 0 })),
        vibrationActuator: null
      };
    }
    install() {
      const pad = this.pad;
      const list = () => [pad, null, null, null];
      try {
        Object.defineProperty(Navigator.prototype, "getGamepads", { value: list, configurable: true, writable: true });
      } catch {
      }
      try {
        Object.defineProperty(navigator, "getGamepads", { value: list, configurable: true, writable: true });
      } catch {
      }
      this.installed = typeof navigator.getGamepads === "function" && navigator.getGamepads()[0] === pad;
      return this.installed;
    }
    /** The gamepadconnected event, once, when the sequence's input starts. */
    connect() {
      if (this.connected) return;
      this.connected = true;
      const ev = new Event("gamepadconnected", BASE);
      try {
        Object.defineProperty(ev, "gamepad", { value: this.pad });
      } catch {
      }
      window.dispatchEvent(ev);
    }
    touch() {
      this.pad.timestamp = nowMs();
    }
    setAxes(lx, ly) {
      const a = this.pad.axes;
      if (a[0] === lx && a[1] === ly) return false;
      a[0] = lx;
      a[1] = ly;
      this.touch();
      return true;
    }
    setButton(i, down) {
      const b = this.pad.buttons[i];
      if (!b || b.pressed === down) return;
      b.pressed = down;
      b.touched = down;
      b.value = down ? 1 : 0;
      this.touch();
    }
    reset() {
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
  };
  var Input = class {
    constructor(clock, kit, device, log, targets) {
      __publicField(this, "clock");
      __publicField(this, "kit");
      __publicField(this, "device");
      __publicField(this, "logFn");
      __publicField(this, "targets");
      __publicField(this, "pad", new StandInPad());
      __publicField(this, "held", /* @__PURE__ */ new Set());
      // key codes held
      __publicField(this, "repeatKey", null);
      __publicField(this, "repeatGen", 0);
      __publicField(this, "nextTouchId", FIRST_TOUCH_POINTER_ID);
      __publicField(this, "moveKeys", /* @__PURE__ */ new Set());
      __publicField(this, "walkHeld", false);
      __publicField(this, "lastStick", [0, 0]);
      /** The element the mouse is over: the clicked one, or where a tap's compatibility mouse events went. */
      __publicField(this, "mouseOver", null);
      __publicField(this, "webkit", webkitOrder());
      __publicField(this, "started", false);
      this.clock = clock;
      this.kit = kit;
      this.device = device;
      this.logFn = log;
      this.targets = targets;
    }
    setKit(kit) {
      this.kit = kit;
    }
    log(action, detail, after_frame = null, device = this.device, t = nowMs()) {
      this.logFn({ t: round3(t), device, action, detail, after_frame });
    }
    /** The sequence's input starts: the stand-in gamepad says it is connected. */
    begin() {
      if (this.started) return;
      this.started = true;
      if (this.device === "pad") this.pad.connect();
    }
    // ---- keys ---------------------------------------------------------------------------------------------
    keyTarget() {
      const a = document.activeElement;
      return a && a !== document.documentElement ? a : document.body ?? document.documentElement;
    }
    shift() {
      return this.held.has("ShiftLeft") || this.held.has("ShiftRight");
    }
    keyEvent(type, code, repeat) {
      const info = keyInfo(code);
      const shift = this.shift() || info.modifier && type === "keydown";
      const key = info.letter && info.key.length === 1 && shift ? info.key.toUpperCase() : info.key;
      const e = new KeyboardEvent(type, { ...BASE, view: window, key, code, location: info.location, repeat, shiftKey: info.modifier ? type === "keydown" : shift });
      if (type === "keypress") {
        const ch = key === "Enter" ? 13 : key.length === 1 ? key.charCodeAt(0) : 0;
        defineCodes(e, ch, ch);
      } else defineCodes(e, info.keyCode, 0);
      return this.keyTarget().dispatchEvent(e);
    }
    keyDown(code) {
      if (this.held.has(code)) return;
      const info = keyInfo(code);
      this.held.add(code);
      this.keyEvent("keydown", code, false);
      if (info.press) this.keyEvent("keypress", code, false);
      if (!info.modifier) void this.repeatLoop(code);
    }
    keyUp(code) {
      if (!this.held.has(code)) return;
      if (keyInfo(code).modifier) {
        this.keyEvent("keyup", code, false);
        this.held.delete(code);
      } else {
        this.held.delete(code);
        this.keyEvent("keyup", code, false);
      }
      if (this.repeatKey === code) this.repeatKey = null;
    }
    /** While a key is held: keydown with repeat (plus keypress) after 500 ms, then every 33 ms; only the last key pressed repeats. */
    async repeatLoop(code) {
      const gen = ++this.repeatGen;
      this.repeatKey = code;
      const info = keyInfo(code);
      await this.clock.sleep(KEY_REPEAT_DELAY_MS);
      while (this.held.has(code) && this.repeatKey === code && this.repeatGen === gen) {
        this.keyEvent("keydown", code, true);
        if (info.press) this.keyEvent("keypress", code, true);
        await this.clock.sleep(KEY_REPEAT_EVERY_MS);
      }
    }
    // ---- pointer: click and tap ---------------------------------------------------------------------------
    pointerInit(x, y, extra) {
      return { ...BASE, view: window, clientX: x, clientY: y, screenX: x + (window.screenX || 0), screenY: y + (window.screenY || 0), ...extra };
    }
    mouseInit(x, y, extra) {
      return { ...BASE, view: window, clientX: x, clientY: y, screenX: x + (window.screenX || 0), screenY: y + (window.screenY || 0), ...extra };
    }
    /** The mouse click sequence (§5.5) at client CSS px. Returns the element it went to. */
    click(x, y) {
      const el = document.elementFromPoint(x, y);
      if (!el) return null;
      const p = { pointerId: MOUSE_POINTER_ID, pointerType: "mouse", isPrimary: true, width: 1, height: 1 };
      const pointerOver = (type) => el.dispatchEvent(new PointerEvent(type, this.pointerInit(x, y, { ...p, button: -1, buttons: 0, pressure: 0 })));
      const mouseOver = (type) => el.dispatchEvent(new MouseEvent(type, this.mouseInit(x, y, { button: 0, buttons: 0 })));
      if (this.webkit) {
        pointerOver("pointerover");
        mouseOver("mouseover");
        pointerOver("pointerenter");
        mouseOver("mouseenter");
      } else {
        pointerOver("pointerover");
        pointerOver("pointerenter");
        mouseOver("mouseover");
        mouseOver("mouseenter");
      }
      this.mouseOver = el;
      el.dispatchEvent(new PointerEvent("pointermove", this.pointerInit(x, y, { ...p, button: -1, buttons: 0, pressure: 0 })));
      el.dispatchEvent(new MouseEvent("mousemove", this.mouseInit(x, y, { button: 0, buttons: 0 })));
      const downOk = el.dispatchEvent(new PointerEvent("pointerdown", this.pointerInit(x, y, { ...p, button: 0, buttons: 1, pressure: PRESSURE })));
      if (downOk) el.dispatchEvent(new MouseEvent("mousedown", this.mouseInit(x, y, { button: 0, buttons: 1, detail: 1 })));
      if (focusable(el)) {
        try {
          el.focus();
        } catch {
        }
      }
      el.dispatchEvent(new PointerEvent("pointerup", this.pointerInit(x, y, { ...p, button: 0, buttons: 0, pressure: 0 })));
      if (downOk) el.dispatchEvent(new MouseEvent("mouseup", this.mouseInit(x, y, { button: 0, buttons: 0, detail: 1 })));
      el.dispatchEvent(new PointerEvent("click", this.pointerInit(x, y, { ...p, button: 0, buttons: 0, pressure: 0, detail: 1 })));
      return el;
    }
    /** The touch tap sequence (§5.5) at client CSS px, with its 80 ms between down and up. */
    async tap(x, y) {
      const el = document.elementFromPoint(x, y);
      if (!el) return null;
      const id = this.nextTouchId++;
      const p = { pointerId: id, pointerType: "touch", isPrimary: true, width: TAP_SIZE_PX, height: TAP_SIZE_PX };
      el.dispatchEvent(new PointerEvent("pointerover", this.pointerInit(x, y, { ...p, button: -1, buttons: 0, pressure: 0 })));
      el.dispatchEvent(new PointerEvent("pointerenter", this.pointerInit(x, y, { ...p, button: -1, buttons: 0, pressure: 0 })));
      const downOk = el.dispatchEvent(new PointerEvent("pointerdown", this.pointerInit(x, y, { ...p, button: 0, buttons: 1, pressure: PRESSURE })));
      const hasTouch = "ontouchstart" in window && typeof TouchEvent === "function";
      let touchOk = true;
      let touch = hasTouch ? makeTouch(el, id, x, y) : null;
      if (touch) {
        try {
          touchOk = el.dispatchEvent(new TouchEvent("touchstart", { ...BASE, view: window, touches: touchList([touch]), targetTouches: touchList([touch]), changedTouches: touchList([touch]) }));
        } catch {
          touch = null;
        }
      }
      await this.clock.sleep(TAP_HOLD_MS);
      el.dispatchEvent(new PointerEvent("pointerup", this.pointerInit(x, y, { ...p, button: 0, buttons: 0, pressure: 0 })));
      el.dispatchEvent(new PointerEvent("pointerout", this.pointerInit(x, y, { ...p, button: -1, buttons: 0, pressure: 0 })));
      el.dispatchEvent(new PointerEvent("pointerleave", this.pointerInit(x, y, { ...p, button: -1, buttons: 0, pressure: 0 })));
      if (touch) {
        try {
          const endOk = el.dispatchEvent(new TouchEvent("touchend", { ...BASE, view: window, touches: touchList([]), targetTouches: touchList([]), changedTouches: touchList([touch]) }));
          touchOk = touchOk && endOk;
        } catch {
        }
      }
      if (touchOk) {
        if (this.mouseOver !== el) {
          const old = this.mouseOver;
          if (old && old.isConnected) {
            old.dispatchEvent(new MouseEvent("mouseout", this.mouseInit(x, y, { button: 0, buttons: 0, relatedTarget: el })));
            old.dispatchEvent(new MouseEvent("mouseleave", this.mouseInit(x, y, { button: 0, buttons: 0, relatedTarget: el })));
          }
          el.dispatchEvent(new MouseEvent("mouseover", this.mouseInit(x, y, { button: 0, buttons: 0, relatedTarget: old })));
          el.dispatchEvent(new MouseEvent("mouseenter", this.mouseInit(x, y, { button: 0, buttons: 0, relatedTarget: old })));
          this.mouseOver = el;
        }
        el.dispatchEvent(new MouseEvent("mousemove", this.mouseInit(x, y, { button: 0, buttons: 0 })));
        if (downOk) {
          el.dispatchEvent(new MouseEvent("mousedown", this.mouseInit(x, y, { button: 0, buttons: 1, detail: 1 })));
          el.dispatchEvent(new MouseEvent("mouseup", this.mouseInit(x, y, { button: 0, buttons: 0, detail: 1 })));
        }
        el.dispatchEvent(new PointerEvent("click", this.pointerInit(x, y, { ...p, button: 0, buttons: 0, pressure: 0, detail: 1 })));
      }
      return el;
    }
    // ---- actions ------------------------------------------------------------------------------------------
    /** The key an action uses: kit data's first code, or KEY_START for start ("press any key"). */
    keyCodeFor(action) {
      const k = keyFor(this.kit, action);
      if (k) return k;
      if (action === "start" && (anyFor(this.kit, "keys", "start") || !this.kit.inputs?.keys?.start)) return KEY_START;
      return null;
    }
    /** The button an action uses: kit data's button, or PAD_START for start ("any button"). */
    buttonFor(action) {
      const b = buttonFor(this.kit, action);
      if (b !== null) return b;
      if (action === "start") return PAD_START;
      return null;
    }
    targetFor(does) {
      for (const t of this.targets()) if (t && t.does === does && Array.isArray(t.rect) && t.rect.length === 4) return t;
      return null;
    }
    /**
     * One press of an action with a device (the run's own unless given): a key or a button held for `hold` ms,
     * or a tap on the action's touch target (at `offset` from its middle). Logged on stream inputs, its time
     * taken just before the first event. Resolves once released; false when the action has nothing to press.
     */
    async press(action, opts = {}) {
      const device = opts.device ?? this.device;
      const hold = opts.hold ?? PRESS_HOLD_MS;
      const detail = { ...opts.detail ?? {} };
      if (device === "keys") {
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
      if (device === "pad") {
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
      const target = this.targetFor(action);
      if (!target) {
        this.log(action, { ...detail, missing_target: true }, opts.after_frame ?? null, device);
        return false;
      }
      const [x, y, w2, h] = target.rect;
      const off = opts.offset ?? [0, 0];
      const px = x + w2 / 2 + off[0];
      const py = y + h / 2 + off[1];
      detail.x = round3(px);
      detail.y = round3(py);
      detail.rect = [x, y, w2, h];
      this.log(action, detail, opts.after_frame ?? null, device);
      await this.tap(px, py);
      return true;
    }
    /** A tap at a client point (the touch bot's ground taps), logged as action 'tap'. */
    async tapAt(x, y, detail = {}) {
      this.log("tap", { ...detail, x: round3(x), y: round3(y) });
      return this.tap(x, y);
    }
    /** A click at a client point (download's start at the page's centre), logged as action 'start' or 'click'. */
    clickAt(x, y, action = "click", detail = {}) {
      this.log(action, { ...detail, x: round3(x), y: round3(y) }, null, "mouse");
      return this.click(x, y);
    }
    /** Holds a set of move keys (and Shift to walk), releasing the rest. */
    setKeys(moves, walk) {
      const want = /* @__PURE__ */ new Set();
      for (const m of moves) {
        const c = keyFor(this.kit, m);
        if (c) want.add(c);
      }
      const walkCode = keyFor(this.kit, "walk");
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
      this.log("move", { keys: [...want], walk });
    }
    /** Sets the stand-in gamepad's left stick (x right, y down, as the standard mapping has it). */
    setStick(x, y) {
      const rx = Math.round(x * 1e3) / 1e3;
      const ry = Math.round(y * 1e3) / 1e3;
      if (!this.pad.setAxes(rx, ry)) return;
      if (Math.abs(rx - this.lastStick[0]) > STICK_LOG_DELTA || Math.abs(ry - this.lastStick[1]) > STICK_LOG_DELTA || rx === 0 && ry === 0) {
        this.lastStick = [rx, ry];
        this.log("move", { stick: [rx, ry] });
      }
    }
    /** Lets go of every key and button the bot holds. */
    releaseAll() {
      for (const c of [...this.held]) if (!keyInfo(c).modifier) this.keyUp(c);
      for (const c of [...this.held]) this.keyUp(c);
      this.moveKeys.clear();
      this.walkHeld = false;
      if (this.pad.installed) {
        const was = this.pad.pad.axes[0] !== 0 || this.pad.pad.axes[1] !== 0;
        this.pad.reset();
        if (was) this.log("move", { stick: [0, 0] });
        this.lastStick = [0, 0];
      }
    }
    get heldKeys() {
      return [...this.held];
    }
  };

  // ../probe/src/geom.ts
  var add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  var sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  var dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  var cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  var len = (a) => Math.hypot(a[0], a[1], a[2]);
  function norm(a) {
    const l = len(a);
    return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
  }
  var groundDist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  function normXZ(v) {
    const l = Math.hypot(v[0], v[1]);
    return l > 1e-12 ? [v[0] / l, v[1] / l] : [0, 0];
  }
  var dotXZ = (a, b) => a[0] * b[0] + a[1] * b[1];
  var rightOf = (d) => [-d[1], d[0]];
  function predict(pos, vel, ageMs) {
    const a = Math.max(0, Math.min(ageMs, 1e3)) / 1e3;
    return [pos[0] + vel[0] * a, pos[1] + vel[1] * a, pos[2] + vel[2] * a];
  }
  function cameraBasis(camPos, camTarget) {
    let f = normXZ([camTarget[0] - camPos[0], camTarget[2] - camPos[2]]);
    if (f[0] === 0 && f[1] === 0) f = [0, -1];
    return { forward: f, right: rightOf(f) };
  }
  function padStick(d, camPos, camTarget, mag) {
    const { forward, right } = cameraBasis(camPos, camTarget);
    const sx = dotXZ(d, right);
    const sy = -dotXZ(d, forward);
    const l = Math.hypot(sx, sy);
    if (l < 1e-9) return [0, 0];
    return [sx / l * mag, sy / l * mag];
  }
  var EIGHT = [
    ["move_forward"],
    ["move_forward", "move_right"],
    ["move_right"],
    ["move_back", "move_right"],
    ["move_back"],
    ["move_back", "move_left"],
    ["move_left"],
    ["move_forward", "move_left"]
  ];
  function keysFor(d, camPos, camTarget) {
    const { forward, right } = cameraBasis(camPos, camTarget);
    const a = Math.atan2(dotXZ(d, right), dotXZ(d, forward));
    const k = (Math.round(a / (Math.PI / 4)) % 8 + 8) % 8;
    return EIGHT[k];
  }
  function project(cam, p, w2, h) {
    const f = norm(sub(cam.target, cam.position));
    let r = norm(cross(f, cam.up));
    if (len(r) < 1e-9) r = norm(cross(f, [0, 0, 1]));
    const u = cross(r, f);
    const v = sub(p, cam.position);
    const zc = dot(v, f);
    const near = cam.near > 0 ? cam.near : 0.01;
    if (zc <= near) return null;
    const t = Math.tan((cam.fov > 0 ? cam.fov : 50) * Math.PI / 360);
    const aspect = cam.aspect > 0 ? cam.aspect : w2 / h;
    const nx = dot(v, r) / (zc * t * aspect);
    const ny = dot(v, u) / (zc * t);
    const x = (nx + 1) / 2 * w2;
    const y = (1 - ny) / 2 * h;
    return { x, y, depth: zc, visible: x >= 0 && x <= w2 && y >= 0 && y <= h };
  }
  function nearestIndex(points, p) {
    let best = -1;
    let bd = Infinity;
    for (let i = 0; i < points.length; i++) {
      const d = groundDist(points[i], p);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }
  function reachedPoint(p, target, prev, reach, side = 2) {
    if (groundDist(p, target) <= reach) return true;
    if (!prev) return false;
    const seg = normXZ([target[0] - prev[0], target[2] - prev[2]]);
    if (seg[0] === 0 && seg[1] === 0) return false;
    const rel = [p[0] - target[0], p[2] - target[2]];
    const along = dotXZ(rel, seg);
    const across = Math.abs(dotXZ(rel, rightOf(seg)));
    return along >= 0 && across <= side;
  }
  function aroundCircle(a, b, c, r, stepM = 0.75) {
    const ax = [a[0] - c[0], a[2] - c[2]];
    const bx = [b[0] - c[0], b[2] - c[2]];
    const d = [bx[0] - ax[0], bx[1] - ax[1]];
    const dd = dotXZ(d, d);
    let tClosest = dd > 0 ? -dotXZ(ax, d) / dd : 0;
    tClosest = Math.max(0, Math.min(1, tClosest));
    const closest = [ax[0] + d[0] * tClosest, ax[1] + d[1] * tClosest];
    if (Math.hypot(closest[0], closest[1]) >= r) return [b];
    const ra = Math.max(r, Math.hypot(ax[0], ax[1]));
    const rb = Math.max(r, Math.hypot(bx[0], bx[1]));
    const angA = Math.atan2(ax[1], ax[0]);
    const angB = Math.atan2(bx[1], bx[0]);
    let delta = angB - angA;
    while (delta > Math.PI) delta -= 2 * Math.PI;
    while (delta < -Math.PI) delta += 2 * Math.PI;
    const arcLen = Math.abs(delta) * Math.max(ra, rb);
    const steps = Math.max(2, Math.ceil(arcLen / stepM));
    const out = [];
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const ang = angA + delta * t;
      const rad = ra + (rb - ra) * t;
      const y = a[1] + (b[1] - a[1]) * t;
      out.push([c[0] + Math.cos(ang) * rad, y, c[2] + Math.sin(ang) * rad]);
    }
    out.push(b);
    return out;
  }

  // ../probe/src/bot.ts
  var r3 = (p) => [round3(p[0]), round3(p[1]), round3(p[2])];
  var Bot = class {
    constructor(ctx, ctl, plan, device = ctx.device) {
      __publicField(this, "ctx");
      __publicField(this, "ctl");
      __publicField(this, "plan");
      __publicField(this, "device");
      __publicField(this, "file");
      __publicField(this, "leg", "");
      __publicField(this, "lastTapAt", -Infinity);
      __publicField(this, "lastTapPoint", null);
      __publicField(this, "lastTapProgressAt", -Infinity);
      __publicField(this, "lastTapBest", Infinity);
      __publicField(this, "into");
      __publicField(this, "calledTassel", false);
      /** Where the bot counted the last point of its latest walk reached: its prediction of the player's feet (§5.6), or null. */
      __publicField(this, "arrivedAt", null);
      this.ctx = ctx;
      this.ctl = ctl;
      this.plan = plan;
      this.device = device;
      if (!ctx.files.bot) failRun("bot-file-missing");
      this.file = ctx.files.bot;
      const b = anchor(ctx.kit, "trellis_bottom");
      const t = anchor(ctx.kit, "trellis_top");
      let d = normXZ([t[0] - b[0], t[2] - b[2]]);
      if (d[0] === 0 && d[1] === 0) {
        const yaw = anchorYaw(ctx.kit, "trellis_bottom") * Math.PI / 180;
        d = [-Math.sin(yaw), -Math.cos(yaw)];
      }
      this.into = d;
    }
    path(name) {
      const p = this.file.paths?.[name];
      if (!p || !Array.isArray(p.points) || !p.points.length) failRun("bot-path-missing", name);
      return p;
    }
    // ---- reading -------------------------------------------------------------------------------------------
    /** Waits for the next drawn frame and gives the latest read. No read for 60 s fails the run. */
    async tick() {
      const r = await nextDrawn(this.ctx, this.ctl, 6e4);
      const latest = this.ctx.rt.read;
      if (!latest) failRun("no-state", { plan: this.plan, leg: this.leg });
      if (!r && nowMs() - latest.t > 6e4) failRun("no-frames", { plan: this.plan, leg: this.leg });
      return latest;
    }
    /** The player's feet now: the read's position plus velocity × the read's age (§5.6). */
    where(r) {
      const pos = playerPos(r);
      if (!pos) failRun("state-player-missing", { plan: this.plan, leg: this.leg });
      const vel = r.s.player?.velocity;
      return isV3(vel) ? predict(pos, vel, readAge(this.ctx, r)) : pos;
    }
    cam(r) {
      const c = r.s?.camera;
      if (!c || !isV3(c.position) || !isV3(c.target)) return null;
      return { position: c.position, target: c.target, up: isV3(c.up) ? c.up : [0, 1, 0], fov: c.fov, aspect: c.aspect, near: c.near };
    }
    gearling(r, id) {
      const list = r.s?.gearlings;
      if (!Array.isArray(list)) return null;
      return list.find((g) => g && g.id === id) ?? null;
    }
    stuck(point, index, r, tries) {
      this.ctx.input.releaseAll();
      const info = {
        sequence: this.ctx.route,
        plan: this.plan,
        leg: this.leg,
        point_index: index,
        point: point ? r3(point) : null,
        position: r ? playerPos(r) ? r3(playerPos(r)) : null : null,
        tries,
        t: round3(this.ctx.rt.clock.now())
      };
      failRun("bot-stuck", info);
    }
    // ---- controls ------------------------------------------------------------------------------------------
    /** Sends a ground direction (or none) with the run's device: the pad's stick or W A S D (§5.6). */
    steer(d, walk, r) {
      const input = this.ctx.input;
      const cam = this.cam(r);
      if (this.device === "pad") {
        if (!d || !cam) input.setStick(0, 0);
        else {
          const [x, y] = padStick(d, cam.position, cam.target, walk ? BOT_WALK_STICK : 1);
          input.setStick(x, y);
        }
      } else if (this.device === "keys") {
        if (!d || !cam) input.setKeys([], false);
        else input.setKeys(keysFor(d, cam.position, cam.target), walk);
      }
    }
    halt() {
      this.ctx.input.releaseAll();
    }
    /** A point on screen for a world point: its projection when visible, else 300 px from the player along d. */
    screenPoint(r, p) {
      const cam = this.cam(r);
      if (!cam) return null;
      const w2 = window.innerWidth;
      const h = window.innerHeight;
      const pr = project(cam, p, w2, h);
      let pt = pr && pr.visible ? [pr.x, pr.y] : null;
      if (!pt) {
        const me2 = this.where(r);
        const d = normXZ([p[0] - me2[0], p[2] - me2[2]]);
        const a = project(cam, me2, w2, h);
        const b = project(cam, [me2[0] + d[0], me2[1], me2[2] + d[1]], w2, h);
        if (!a || !b) return null;
        const dir = normXZ([b.x - a.x, b.y - a.y]);
        if (dir[0] === 0 && dir[1] === 0) return null;
        pt = [a.x + dir[0] * BOT_TOUCH_FALLBACK_PX, a.y + dir[1] * BOT_TOUCH_FALLBACK_PX];
      }
      const targets = Array.isArray(r.s?.touch_targets) ? r.s.touch_targets.filter((t) => t && Array.isArray(t.rect)) : [];
      const me = project(cam, this.where(r), w2, h);
      for (let i = 0; i < 12; i++) {
        const x = Math.min(w2 - 12, Math.max(12, pt[0]));
        const y = Math.min(h - 12, Math.max(12, pt[1]));
        const onTarget = targets.some((t) => x >= t.rect[0] - 8 && x <= t.rect[0] + t.rect[2] + 8 && y >= t.rect[1] - 8 && y <= t.rect[1] + t.rect[3] + 8);
        if (!onTarget) return [x, y];
        if (!me) return null;
        pt = [pt[0] + (me.x - pt[0]) * 0.2, pt[1] + (me.y - pt[1]) * 0.2];
      }
      return null;
    }
    /** Touch: taps toward a world point (§5.6), again when it moved or the player made no progress for a while. */
    async touchToward(r, p, dist, why) {
      const now = this.ctx.rt.clock.now();
      if (dist < this.lastTapBest - BOT_PROGRESS_M) {
        this.lastTapBest = dist;
        this.lastTapProgressAt = now;
      }
      const moved2 = !this.lastTapPoint || groundDist(this.lastTapPoint, p) > 1 || Math.abs(this.lastTapPoint[1] - p[1]) > 1;
      const stale = now - this.lastTapProgressAt > TOUCH_RETAP_MS;
      if (!moved2 && !stale || now - this.lastTapAt < TOUCH_MIN_TAP_GAP_MS) return;
      const pt = this.screenPoint(r, p);
      if (!pt) return;
      this.lastTapAt = now;
      this.lastTapPoint = p;
      this.lastTapBest = dist;
      this.lastTapProgressAt = now;
      await this.ctx.input.tapAt(pt[0], pt[1], { bot: why, at: r3(p) });
    }
    resetTouch() {
      this.lastTapPoint = null;
      this.lastTapBest = Infinity;
      this.lastTapProgressAt = -Infinity;
    }
    // ---- moving to a point, with the stuck rule ---------------------------------------------------------
    /**
     * Steers until reach(r) holds. `toward(r)` gives the point to head for (it may move: a chased Gearling).
     * `dist(r)` measures progress. No 0.3 m of progress in 3 s: sidestep right 1 s, then jump, then sidestep
     * left; after 3 tries, bot-stuck (§5.6). `pushMs` turns the stuck rule off for that long (the barrel).
     */
    async goTo(opts) {
      const clock = this.ctx.rt.clock;
      const t0 = clock.now();
      let r = await this.tick();
      let best = opts.dist(r);
      let lastProgress = clock.now();
      let tries = 0;
      let trick = null;
      this.resetTouch();
      for (; ; ) {
        if (opts.reach(r)) return r;
        const now = clock.now();
        const target = opts.toward(r);
        const dist = opts.dist(r);
        if (dist < best - BOT_PROGRESS_M) {
          best = dist;
          lastProgress = now;
        }
        const pushing = opts.pushMs !== void 0 && now - t0 < opts.pushMs;
        if (pushing) lastProgress = now;
        if (!trick && now - lastProgress > BOT_PROGRESS_MS) {
          if (tries >= BOT_TRIES) this.stuck(target, opts.pointIndex, r, tries);
          tries++;
          lastProgress = now;
          best = dist;
          this.ctx.log("probe", { kind: "bot-try", try: tries, plan: this.plan, leg: this.leg, point: r3(target) });
          if (tries === 2) {
            void this.ctx.input.press("jump", { device: this.device, detail: { bot: "unstick" } });
          } else trick = { kind: tries === 1 ? "right" : "left", until: now + BOT_SIDESTEP_MS };
        }
        if ((opts.timeoutMs ?? LEG_TIMEOUT_MS) < now - t0) this.stuck(target, opts.pointIndex, r, tries);
        const me = this.where(r);
        let d = opts.direction ? opts.direction(r) : null;
        if (!d) {
          d = normXZ([target[0] - me[0], target[2] - me[2]]);
          if (d[0] === 0 && d[1] === 0) d = null;
        }
        if (trick && now >= trick.until) trick = null;
        if (trick && d) d = trick.kind === "right" ? rightOf(d) : [-rightOf(d)[0], -rightOf(d)[1]];
        if (this.device === "touch") {
          if (trick && d) await this.touchToward(r, [me[0] + d[0] * 2, me[1], me[2] + d[1] * 2], dist, "sidestep");
          else await this.touchToward(r, opts.touchPoint ? opts.touchPoint(r) : target, dist, this.leg);
        } else this.steer(d, opts.walk(r), r);
        r = await this.tick();
      }
    }
    /** Walks a path's points in order (§5.6). The first point is the one after the nearest, when `fromNearest`. */
    async walk(name, path, opts = {}) {
      this.leg = name;
      const pts = opts.points ?? path.points;
      let r = await this.tick();
      let i = 0;
      if (opts.fromNearest) {
        const me = this.where(r);
        i = Math.max(0, nearestIndex(pts, me));
        if (i < pts.length - 1 && groundDist(pts[i], me) <= BOT_REACH_M * 2) i++;
      }
      const speed = opts.speed ?? path.speed;
      const stopAt = opts.stop !== false;
      this.arrivedAt = null;
      for (; i < pts.length; i++) {
        const target = pts[i];
        const prev = i > 0 ? pts[i - 1] : null;
        const last = i === pts.length - 1;
        const on = path.on;
        r = await this.goTo({
          toward: () => target,
          dist: (x) => on === "trellis" ? len(sub(this.where(x), target)) : groundDist(this.where(x), target),
          reach: (x) => {
            const me = this.where(x);
            const ok = on === "trellis" ? len(sub(me, target)) <= BOT_REACH_M : reachedPoint(me, target, prev, BOT_REACH_M) && (on !== "roof" || Math.abs(me[1] - target[1]) < 1.5);
            if (ok && last) this.arrivedAt = me;
            return ok;
          },
          walk: (x) => speed === "walk" || stopAt && last && groundDist(this.where(x), target) < BOT_SLOW_M,
          pointIndex: i,
          direction: on === "trellis" ? (x) => this.trellisDir(x, target) : void 0,
          touchPoint: on === "trellis" ? (x) => this.trellisTapPoint(x, target) : void 0
        });
      }
      if (stopAt) this.halt();
      return r;
    }
    /** On the trellis, straight above or below a point: into the trellis to go up, away from it to go down. */
    trellisDir(r, target) {
      const me = this.where(r);
      if (groundDist(me, target) > 0.3) return null;
      return target[1] >= me[1] ? this.into : [-this.into[0], -this.into[1]];
    }
    /** Touch on the trellis: tap the trellis to climb up, the yard below to climb down (BOC-16). */
    trellisTapPoint(r, target) {
      const me = this.where(r);
      const b = anchor(this.ctx.kit, "trellis_bottom");
      const t = anchor(this.ctx.kit, "trellis_top");
      if (target[1] > me[1] + 0.5) return [(b[0] + t[0]) / 2, (b[1] + t[1]) / 2, (b[2] + t[2]) / 2];
      if (target[1] < me[1] - 0.5) return [b[0] - this.into[0] * 1.5, b[1], b[2] - this.into[1] * 1.5];
      return target;
    }
    onRoof(r) {
      const top = anchor(this.ctx.kit, "trellis_top");
      const me = playerPos(r);
      const p = r.s?.player;
      return !!me && !!p && p.grounded === true && p.climbing !== true && me[1] >= top[1] - ROOF_MARGIN_M;
    }
    onGroundBelow(r) {
      const bottom = anchor(this.ctx.kit, "trellis_bottom");
      const me = playerPos(r);
      const p = r.s?.player;
      return !!me && !!p && p.grounded === true && p.climbing !== true && me[1] <= bottom[1] + GROUND_MARGIN_M;
    }
    /** Up the trellis (§5.6): walk into it until player.climbing has been true and the player is on the roof. */
    async climbUp() {
      this.leg = "climb-up";
      const top = anchor(this.ctx.kit, "trellis_top");
      const bottom = anchor(this.ctx.kit, "trellis_bottom");
      let climbed = false;
      const mid = [(bottom[0] + top[0]) / 2, (bottom[1] + top[1]) / 2, (bottom[2] + top[2]) / 2];
      const r = await this.goTo({
        toward: (x) => {
          const me = this.where(x);
          return [me[0] + this.into[0] * 2, top[1] + 0.5, me[2] + this.into[1] * 2];
        },
        dist: (x) => len(sub(this.where(x), top)),
        reach: (x) => {
          if (x.s?.player?.climbing === true) climbed = true;
          return climbed && this.onRoof(x);
        },
        walk: () => false,
        pointIndex: null,
        timeoutMs: CLIMB_TIMEOUT_MS,
        direction: () => this.into,
        touchPoint: () => mid
      });
      this.halt();
      return r;
    }
    /** Down the trellis (§5.6): walk roof-trellis, then on toward the trellis until back on the ground. */
    async climbDown() {
      const p = this.path("roof-trellis");
      await this.walk("roof-trellis", p, { stop: false });
      this.leg = "climb-down";
      const bottom = anchor(this.ctx.kit, "trellis_bottom");
      const pts = p.points;
      const lastDir = pts.length >= 2 ? normXZ([pts[pts.length - 1][0] - pts[pts.length - 2][0], pts[pts.length - 1][2] - pts[pts.length - 2][2]]) : [-this.into[0], -this.into[1]];
      const out = lastDir[0] === 0 && lastDir[1] === 0 ? [-this.into[0], -this.into[1]] : lastDir;
      const yard = this.path("trellis-roost").points[0];
      const r = await this.goTo({
        toward: (x) => {
          const me = this.where(x);
          return [me[0] + out[0] * 2, bottom[1], me[2] + out[1] * 2];
        },
        dist: (x) => len(sub(this.where(x), bottom)),
        reach: (x) => this.onGroundBelow(x),
        walk: () => false,
        pointIndex: null,
        timeoutMs: CLIMB_TIMEOUT_MS,
        direction: () => out,
        touchPoint: () => yard
      });
      this.halt();
      return r;
    }
    /** The barrel (§5.6): walk barrel-push, pushing on into the barrel for PUSH_HOLD_MS at its end. */
    push() {
      return this.pushAlong("barrel-push", this.path("barrel-push"));
    }
    /**
     * Walks a path whose last point lies beyond the barrel: the last leg pushes on, with the stuck rule off for
     * a while (the barrel holds the player up as it moves), until the end is reached or the player has pushed
     * for PUSH_HOLD_MS within 2.5 m of the barrel's anchor.
     */
    async pushAlong(name, p) {
      const pts = p.points;
      if (pts.length > 1) await this.walk(name, p, { stop: false, points: pts.slice(0, -1) });
      this.leg = name;
      const end = pts[pts.length - 1];
      const barrel = anchor(this.ctx.kit, "barrel");
      const clock = this.ctx.rt.clock;
      let nearAt = null;
      this.arrivedAt = null;
      const r = await this.goTo({
        toward: () => end,
        dist: (x) => groundDist(this.where(x), end),
        reach: (x) => {
          const me = this.where(x);
          if (groundDist(me, barrel) < 2.5 && nearAt === null) nearAt = clock.now();
          if (groundDist(me, end) <= BOT_REACH_M) {
            this.arrivedAt = me;
            return true;
          }
          return nearAt !== null && clock.now() - nearAt >= PUSH_HOLD_MS;
        },
        walk: () => false,
        pointIndex: pts.length - 1,
        pushMs: PUSH_HOLD_MS * 2,
        touchPoint: () => add(barrel, [0, TOUCH_TAP_LIFT_M, 0])
      });
      this.halt();
      return r;
    }
    /** A runaway (§5.6): chases it at its live position in state().gearlings until it follows. */
    async chase(id) {
      this.leg = `chase ${id}`;
      const pos = (x) => {
        const g = this.gearling(x, id);
        return g && isV3(g.position) ? g.position : this.where(x);
      };
      const r = await this.goTo({
        toward: pos,
        dist: (x) => groundDist(this.where(x), pos(x)),
        reach: (x) => {
          const g = this.gearling(x, id);
          return !g || g.state !== "lost";
        },
        walk: (x) => groundDist(this.where(x), pos(x)) < BOT_SLOW_M,
        pointIndex: null
      });
      this.halt();
      return r;
    }
    /** Waits for every follower to go home: none following or going home, up to hop_ms each plus 30 s. */
    async waitHome() {
      this.leg = "home";
      this.halt();
      const r0 = this.ctx.rt.read;
      const followers = r0 && Array.isArray(r0.s?.gearlings) ? r0.s.gearlings.filter((g) => g && (g.state === "following" || g.state === "going-home")).length : 0;
      const ms = Math.max(1, followers) * need(this.ctx.kit, "hop_ms") + HOME_EXTRA_MS;
      const r = await untilRead(this.ctx, (x) => Array.isArray(x.s?.gearlings) && !x.s.gearlings.some((g) => g && (g.state === "following" || g.state === "going-home")), ms, this.ctl);
      if (!r) this.ctx.log("probe", { kind: "home-timeout", plan: this.plan, waited_ms: ms });
      return r;
    }
    lostIn(r, group) {
      const ids = this.ctx.kit.ids.groups[group] ?? [];
      return ids.filter((id) => this.gearling(r, id)?.state === "lost");
    }
    following(r) {
      return (Array.isArray(r.s?.gearlings) ? r.s.gearlings : []).filter((g) => g && (g.state === "following" || g.state === "going-home")).map((g) => g.id);
    }
    /** Chases each lost Gearling of a group, nearest first. */
    async chaseGroup(group) {
      for (let guard = 0; guard < 20; guard++) {
        const r = await this.tick();
        const lost = this.lostIn(r, group);
        if (!lost.length) return;
        const me = this.where(r);
        lost.sort((a, b) => {
          const ga = this.gearling(r, a);
          const gb = this.gearling(r, b);
          const da = ga && isV3(ga.position) ? groundDist(me, ga.position) : Infinity;
          const db = gb && isV3(gb.position) ? groundDist(me, gb.position) : Infinity;
          return da - db || (a < b ? -1 : 1);
        });
        await this.chase(lost[0]);
      }
    }
    // ---- the groups -----------------------------------------------------------------------------------
    /** One group: its approach, its Gearlings, and (with home) the way back and the wait for them to go home. */
    async group(g, opts) {
      const approach = async (name) => {
        if (opts.approach === "here") return;
        if (opts.approach === "avoid") await this.walkAvoiding(name);
        else await this.walk(name, this.path(name), { stop: false, fromNearest: true });
      };
      if (g === "roof") {
        await approach("roost-yard");
        await this.walk("yard-trellis", this.path("yard-trellis"), { stop: false });
        await this.climbUp();
        await this.walk("roof-pair", this.path("roof-pair"), { stop: false });
        await this.chaseGroup("roof");
        await this.climbDown();
        if (opts.home) {
          await this.walk("trellis-roost", this.path("trellis-roost"));
          await this.waitHome();
        }
      } else if (g === "barrel") {
        await approach("roost-barrel");
        await this.push();
        await this.chaseGroup("barrel");
        if (opts.home) {
          await this.walk("barrel-roost", this.path("barrel-roost"));
          await this.waitHome();
        }
      } else {
        await approach("roost-grass");
        await this.chaseGroup("long-grass");
        if (opts.home) {
          await this.walk("grass-roost", this.path("grass-roost"));
          await this.waitHome();
        }
      }
    }
    /** A path's points beyond the roost's going-home circle, reached around that circle (pair plans). */
    async walkAvoiding(name) {
      const p = this.path(name);
      const roost = anchor(this.ctx.kit, "roost");
      const radius = need(this.ctx.kit, "home_m") + PAIR_AVOID_EXTRA_M;
      const outside = p.points.filter((q) => groundDist(q, roost) >= radius);
      if (!outside.length) return;
      const r = await this.tick();
      const me = this.where(r);
      const pts = [...aroundCircle(me, outside[0], roost, radius), ...outside.slice(1)];
      await this.walk(`${name} (around the roost)`, p, { stop: false, points: pts });
    }
    /** Takes every follower home from wherever the player is: the nearest of the paths that end at the roost. */
    async homeFromHere() {
      const r = await this.tick();
      const me = this.where(r);
      let best = "grass-roost";
      let bd = Infinity;
      for (const name of ["grass-roost", "barrel-roost", "trellis-roost"]) {
        const p = this.file.paths?.[name];
        if (!p) continue;
        for (const q of p.points) {
          const d = groundDist(q, me);
          if (d < bd) {
            bd = d;
            best = name;
          }
        }
      }
      await this.walk(best, this.path(best), { fromNearest: true });
      await this.waitHome();
    }
    /** At the roost: once the framing that reaching it plays has ended, Tassel is called once (plan full). */
    async callTasselOnce(fromEvent) {
      if (this.calledTassel) return;
      this.calledTassel = true;
      this.halt();
      const end = await untilEvent(this.ctx, (e) => e.type === "framing-end", fromEvent, FRAMING_WAIT_MS, this.ctl);
      if (!end) this.ctx.log("probe", { kind: "no-framing-end", waited_ms: FRAMING_WAIT_MS });
      await this.ctx.input.press("call_tassel", { device: this.device, detail: { bot: "call-once" } });
    }
    /** Waits for state().done. */
    async waitDone() {
      this.leg = "done";
      this.halt();
      const r = await untilRead(this.ctx, (x) => x.s?.done === true, DONE_WAIT_MS, this.ctl);
      if (!r) this.ctx.log("probe", { kind: "done-timeout", plan: this.plan, waited_ms: DONE_WAIT_MS });
      return r;
    }
    // ---- plans (§5.6) ---------------------------------------------------------------------------------
    /** full and order:a-b-c, from wherever the setup put the player (the soak starts plans from setups). */
    async playOrder(order) {
      let r = await this.tick();
      const kit = this.ctx.kit;
      const begun = (x) => {
        const core = x.s?.roost_core;
        return isObj(core) && core.begun === true;
      };
      if (!begun(r)) {
        const from = this.ctx.rt.eventCount;
        await this.walk("start-roost", this.path("start-roost"), { fromNearest: true });
        const reach = await untilRead(this.ctx, (x) => begun(x), 1e4, this.ctl);
        if (!reach) this.ctx.log("probe", { kind: "roost-not-reached", plan: this.plan });
        await this.callTasselOnce(from);
        r = await this.tick();
      }
      if (this.following(r).length) await this.homeFromHere();
      r = await this.tick();
      const edge = this.file.paths?.["edge-grass"]?.points?.[0];
      let first = null;
      if (edge && groundDist(this.where(r), edge) <= NEAR_PLACE_M && this.lostIn(r, "long-grass").length && groundDist(this.where(r), anchor(kit, "roost")) > NEAR_PLACE_M) {
        await this.walk("edge-grass", this.path("edge-grass"), { stop: false, fromNearest: true });
        await this.group("long-grass", { home: true, approach: "here" });
        first = "long-grass";
      }
      for (const g of order) {
        if (g === first) continue;
        r = await this.tick();
        if (!this.lostIn(r, g).length) continue;
        await this.group(g, { home: true, approach: "path" });
      }
      r = await this.tick();
      if (this.following(r).length) await this.homeFromHere();
      await this.waitDone();
    }
    /** pair:a+b: both groups following at once, home together, then the rest in the usual order. */
    async playPair(a, b) {
      let r = await this.tick();
      const begun = (x) => isObj(x.s?.roost_core) && x.s.roost_core.begun === true;
      if (!begun(r)) {
        const from = this.ctx.rt.eventCount;
        await this.walk("start-roost", this.path("start-roost"), { fromNearest: true });
        await untilRead(this.ctx, (x) => begun(x), 1e4, this.ctl);
        await this.callTasselOnce(from);
      }
      await this.group(a, { home: false, approach: "path" });
      await this.group(b, { home: true, approach: "avoid" });
      r = await this.tick();
      for (const g of ["roof", "barrel", "long-grass"]) {
        if (g === a || g === b) continue;
        r = await this.tick();
        if (this.lostIn(r, g).length) await this.group(g, { home: true, approach: "path" });
      }
      r = await this.tick();
      if (this.following(r).length) await this.homeFromHere();
      await this.waitDone();
    }
    /**
     * help-one and help-all (§5.6): stand still until a help-offer event, tap, then tap every r8_tap_ms up to
     * together; then walk to target.at in the latest helpTarget answer and take that runaway home; again for
     * every runaway (all) or stop after one.
     */
    async playHelp(all) {
      const ctx = this.ctx;
      this.halt();
      this.leg = "wait-offer";
      const from = ctx.rt.eventCount;
      const offer = await untilEvent(ctx, (e) => e.type === "help-offer", from, HELP_OFFER_WAIT_MS, this.ctl);
      if (!offer) {
        ctx.log("probe", { kind: "no-help-offer", waited_ms: HELP_OFFER_WAIT_MS });
        return;
      }
      this.leg = "taps";
      const tapMs = need(ctx.kit, "r8_tap_ms");
      for (let k = 0; k < HELP_MAX_TAPS; k++) {
        await ctx.input.press("tap_tassel", { device: this.device, detail: { bot: "help", tap: k + 1 } });
        const r = await this.tick();
        if (r.s?.tassel?.help_level === 6) break;
        await sleep(ctx, tapMs, this.ctl);
        const r2 = await this.tick();
        if (r2.s?.tassel?.help_level === 6) break;
      }
      for (let guard = 0; guard < 12; guard++) {
        const r = await this.tick();
        const lost = (Array.isArray(r.s?.gearlings) ? r.s.gearlings : []).filter((g) => g && g.state === "lost" && !(ctx.kit.ids.groups.home ?? []).includes(g.id));
        if (!lost.length) break;
        const target = await this.latestHelpTarget();
        if (!target || !target.gearling) {
          ctx.log("probe", { kind: "no-help-target", plan: this.plan });
          break;
        }
        await this.takeHome(target.gearling, target.at);
        if (!all) return;
      }
      if (all) {
        const r = await this.tick();
        if (this.following(r).length) await this.homeFromHere();
        await this.waitDone();
      }
    }
    /** The target of the latest helpTarget answer among the roost-core-call events (at in metres). */
    async latestHelpTarget() {
      const clock = this.ctx.rt.clock;
      const t0 = clock.now();
      for (; ; ) {
        const calls = this.ctx.rt.eventsSince(0, (e) => e.type === "roost-core-call" && e.call === "helpTarget");
        for (let i = calls.length - 1; i >= 0; i--) {
          const ans = calls[i].e.answer;
          if (!isObj(ans) || ans.ok !== true || !isObj(ans.target)) continue;
          const t = ans.target;
          const at = t.at;
          if (!isObj(at) || typeof at.x !== "number" || typeof at.z !== "number") continue;
          return { gearling: typeof t.gearling === "string" ? t.gearling : null, goal: String(t.goal), at: [at.x / 1e3, 0, at.z / 1e3] };
        }
        if (clock.now() - t0 > HELP_TARGET_WAIT_MS) return null;
        await this.tick();
      }
    }
    /** Walks to a runaway's group by its approach path, then at the target's at, and takes it home. */
    async takeHome(id, at) {
      const group = ["roof", "barrel", "long-grass"].find((g) => (this.ctx.kit.ids.groups[g] ?? []).includes(id));
      if (!group) failRun("help-target-unknown", id);
      this.leg = `help ${id}`;
      if (group === "roof") {
        await this.walk("roost-yard", this.path("roost-yard"), { stop: false, fromNearest: true });
        await this.walk("yard-trellis", this.path("yard-trellis"), { stop: false });
        await this.climbUp();
        await this.walk("roof-pair", this.path("roof-pair"), { stop: false });
        await this.chase(id);
        await this.climbDown();
        await this.walk("trellis-roost", this.path("trellis-roost"));
      } else if (group === "barrel") {
        await this.walk("roost-barrel", this.path("roost-barrel"), { stop: false, fromNearest: true });
        await this.push();
        await this.chase(id);
        await this.walk("barrel-roost", this.path("barrel-roost"));
      } else {
        await this.walk("roost-grass", this.path("roost-grass"), { stop: false, fromNearest: true });
        const latest = await this.latestHelpTarget() ?? { at, gearling: id, goal: "long-grass" };
        await this.walk(`help-at ${id}`, { points: [latest.at], on: "ground", speed: "run" }, { stop: false });
        await this.chase(id);
        await this.walk("grass-roost", this.path("grass-roost"));
      }
      await this.waitHome();
    }
  };
  async function playPlan(ctx, plan, ctl, device = ctx.device) {
    const bot = new Bot(ctx, ctl, plan, device);
    try {
      if (plan === "full") return await bot.playOrder(["roof", "barrel", "long-grass"]);
      const ord = /^order:(roof|barrel|grass)-(roof|barrel|grass)-(roof|barrel|grass)$/.exec(plan);
      if (ord) return await bot.playOrder([groupId(ord[1]), groupId(ord[2]), groupId(ord[3])]);
      const pair = /^pair:(roof|barrel|grass)\+(roof|barrel|grass)$/.exec(plan);
      if (pair) return await bot.playPair(groupId(pair[1]), groupId(pair[2]));
      if (plan === "help-one") return await bot.playHelp(false);
      if (plan === "help-all") return await bot.playHelp(true);
      failRun("unknown-plan", plan);
    } finally {
      ctx.input.releaseAll();
    }
  }
  function g1Plan(seq) {
    const pair = /^g1-pair-(roof|barrel|grass)-(roof|barrel|grass)$/.exec(seq);
    if (pair) return `pair:${pair[1]}+${pair[2]}`;
    const ord = /^g1-(roof|barrel|grass)-(roof|barrel|grass)-(roof|barrel|grass)$/.exec(seq);
    if (ord && (/* @__PURE__ */ new Set([ord[1], ord[2], ord[3]])).size === 3) return `order:${ord[1]}-${ord[2]}-${ord[3]}`;
    return null;
  }

  // ../probe/src/wrap.ts
  var POST_PATH = `${KIT_BASE}api/post`;
  function ownPost(url) {
    try {
      return new URL(url, location.href).pathname === POST_PATH;
    } catch {
      return false;
    }
  }
  function describe(target) {
    try {
      if (target && typeof target === "object" && "tagName" in target) {
        const el = target;
        const src = el.src || el.href || "";
        return cut(`${String(el.tagName).toLowerCase()}${src ? ` ${src}` : ""}`, 500);
      }
    } catch {
    }
    return "";
  }
  function installPage(emit) {
    const w2 = window;
    const origRaf = window.requestAnimationFrame.bind(window);
    let current = null;
    let lastSeen = -1;
    let clearQueued = false;
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      clearQueued = false;
      current = null;
    };
    let gpuConfigured = false;
    let webgl2Given = false;
    let transferred = false;
    const moments = { webgpu: null, webgl2: null, worker: null };
    const deviceFns = { webgpu: [], webgl2: [], worker: [] };
    const seeDevice = (path) => {
      if (moments[path] !== null) return;
      moments[path] = nowMs();
      for (const fn of deviceFns[path].splice(0)) {
        try {
          fn();
        } catch {
        }
      }
    };
    const page = {
      rafTs: () => current,
      rafFrames: 0,
      origRaf,
      path: () => gpuConfigured ? "webgpu" : transferred ? "worker" : webgl2Given ? "webgl2" : null,
      deviceMoment: (p) => moments[p],
      onDevice: (p, fn) => {
        if (moments[p] !== null) fn();
        else deviceFns[p].push(fn);
      },
      shadowRoots: [],
      marks: /* @__PURE__ */ new Map(),
      onMark: () => {
      },
      visibility: () => document.visibilityState,
      dialogs: 0,
      errors: 0,
      cspViolations: 0
    };
    const wrappedRaf = function requestAnimationFrame(cb) {
      if (typeof cb !== "function") return origRaf(cb);
      return origRaf((ts) => {
        current = ts;
        if (ts !== lastSeen) {
          lastSeen = ts;
          page.rafFrames++;
        }
        if (!clearQueued) {
          clearQueued = true;
          channel.port2.postMessage(0);
        }
        cb(ts);
      });
    };
    try {
      window.requestAnimationFrame = wrappedRaf;
    } catch (err) {
      emit.log("probe", `requestAnimationFrame not wrapped: ${errText(err)}`);
    }
    const seenContexts = /* @__PURE__ */ new WeakMap();
    for (const [kind, ctor] of [
      ["html", w2.HTMLCanvasElement],
      ["offscreen", w2.OffscreenCanvas]
    ]) {
      if (!ctor || !ctor.prototype || typeof ctor.prototype.getContext !== "function") continue;
      const orig = ctor.prototype.getContext;
      ctor.prototype.getContext = function getContext(type, ...rest) {
        const ctx = orig.call(this, type, ...rest);
        try {
          const ty = cut(String(type), 40);
          const key = `${ty}:${ctx ? 1 : 0}`;
          let seen = seenContexts.get(this);
          if (!seen) {
            seen = /* @__PURE__ */ new Set();
            seenContexts.set(this, seen);
          }
          if (!seen.has(key)) {
            seen.add(key);
            emit.graphics("context", { canvas: kind, type: ty, given: !!ctx });
          }
          if (ctx && ty === "webgl2" && !webgl2Given) {
            webgl2Given = true;
            seeDevice("webgl2");
          }
        } catch {
        }
        return ctx;
      };
    }
    const gpuCtor = w2.GPU;
    if (gpuCtor?.prototype?.requestAdapter) {
      const orig = gpuCtor.prototype.requestAdapter;
      gpuCtor.prototype.requestAdapter = async function requestAdapter(...a) {
        const adapter = await orig.apply(this, a);
        try {
          const info = adapter ? adapter.info : null;
          emit.graphics("adapter", {
            given: !!adapter,
            vendor: info ? cut(String(info.vendor ?? ""), 100) : null,
            architecture: info ? cut(String(info.architecture ?? ""), 100) : null
          });
        } catch {
        }
        return adapter;
      };
    }
    const adapterCtor = w2.GPUAdapter;
    if (adapterCtor?.prototype?.requestDevice) {
      const orig = adapterCtor.prototype.requestDevice;
      adapterCtor.prototype.requestDevice = async function requestDevice(...a) {
        const device = await orig.apply(this, a);
        try {
          emit.graphics("device", { given: !!device });
          if (device) {
            seeDevice("webgpu");
            const lost = device.lost;
            if (lost && typeof lost.then === "function") {
              void lost.then((info) => emit.log("device-lost", { reason: cut(String(info?.reason ?? ""), 100), message: cut(String(info?.message ?? ""), 500) }));
            }
          }
        } catch {
        }
        return device;
      };
    }
    const ctxCtor = w2.GPUCanvasContext;
    if (ctxCtor?.prototype?.configure) {
      const orig = ctxCtor.prototype.configure;
      ctxCtor.prototype.configure = function configure(...a) {
        const out = orig.apply(this, a);
        try {
          const cfg = a[0];
          const withDevice = !!(cfg && cfg.device);
          emit.graphics("configure", { format: typeof cfg?.format === "string" ? cut(cfg.format, 60) : null, device: withDevice });
          if (withDevice) gpuConfigured = true;
        } catch {
        }
        return out;
      };
    }
    const canvasCtor = w2.HTMLCanvasElement;
    if (canvasCtor?.prototype?.transferControlToOffscreen) {
      const orig = canvasCtor.prototype.transferControlToOffscreen;
      canvasCtor.prototype.transferControlToOffscreen = function transferControlToOffscreen(...a) {
        const out = orig.apply(this, a);
        transferred = true;
        emit.graphics("transfer", {});
        return out;
      };
    }
    const elCtor = w2.Element;
    if (elCtor?.prototype?.attachShadow) {
      const orig = elCtor.prototype.attachShadow;
      elCtor.prototype.attachShadow = function attachShadow(init) {
        const root = orig.call(this, init);
        try {
          page.shadowRoots.push({ host: this, root });
        } catch {
        }
        return root;
      };
    }
    const dialog = (name, answer) => function(message) {
      page.dialogs++;
      emit.log("dialog", { call: name, message: cut(String(message ?? ""), 500) });
      return answer;
    };
    try {
      window.alert = dialog("alert", void 0);
      window.confirm = dialog("confirm", false);
      window.prompt = dialog("prompt", null);
    } catch (err) {
      emit.log("probe", `dialogs not wrapped: ${errText(err)}`);
    }
    window.addEventListener(
      "securitypolicyviolation",
      (e) => {
        page.cspViolations++;
        emit.log("csp", {
          blocked: cut(e.blockedURI ?? "", 500),
          directive: cut(e.effectiveDirective || e.violatedDirective || "", 100),
          disposition: e.disposition,
          source: cut(e.sourceFile ?? "", 300),
          line: e.lineNumber ?? null,
          sample: cut(e.sample ?? "", 200)
        });
      },
      true
    );
    window.addEventListener(
      "error",
      (e) => {
        page.errors++;
        if (e instanceof ErrorEvent) {
          emit.log("error", { message: cut(e.message ?? "", 1e3), file: cut(e.filename ?? "", 300), line: e.lineno ?? null, col: e.colno ?? null });
        } else {
          emit.log("error", { resource: describe(e.target) || "unknown" });
        }
      },
      true
    );
    window.addEventListener("unhandledrejection", (e) => {
      page.errors++;
      emit.log("unhandledrejection", { reason: errText(e.reason) });
    });
    document.addEventListener("visibilitychange", () => emit.visibility(document.visibilityState));
    window.addEventListener("pagehide", (e) => emit.pagehide(!!e.persisted));
    window.addEventListener("pageshow", (e) => {
      if (e.persisted) emit.pageshow(true);
    });
    const markFns = /* @__PURE__ */ new Map();
    page.onMark = (name, fn) => {
      const at = page.marks.get(name);
      if (at !== void 0) {
        fn(at);
        return;
      }
      const list = markFns.get(name) ?? [];
      list.push(fn);
      markFns.set(name, list);
    };
    const seeMark = (name, at) => {
      if (page.marks.has(name)) return;
      page.marks.set(name, at);
      emit.log("mark", { name, t: round3(at) });
      for (const fn of markFns.get(name) ?? []) {
        try {
          fn(at);
        } catch {
        }
      }
      markFns.delete(name);
    };
    try {
      const po = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.entryType === "mark") seeMark(cut(entry.name, 200), entry.startTime);
          else if (entry.entryType === "resource") {
            const r = entry;
            if (ownPost(r.name)) continue;
            emit.log("resource", {
              name: cut(r.name, 500),
              type: r.initiatorType,
              start: round3(r.startTime),
              end: round3(r.responseEnd),
              transfer: r.transferSize ?? null,
              encoded: r.encodedBodySize ?? null,
              decoded: r.decodedBodySize ?? null,
              protocol: r.nextHopProtocol ?? null,
              status: r.responseStatus ?? null
            });
          }
        }
      });
      try {
        po.observe({ type: "mark", buffered: true });
        po.observe({ type: "resource", buffered: true });
      } catch {
        po.observe({ entryTypes: ["mark", "resource"] });
      }
    } catch (err) {
      emit.log("probe", `no PerformanceObserver: ${errText(err)}`);
    }
    const pollMarks = () => {
      try {
        for (const m of performance.getEntriesByType("mark")) seeMark(cut(m.name, 200), m.startTime);
      } catch {
      }
    };
    pollMarks();
    const markTimer = setInterval(() => {
      pollMarks();
      if (page.marks.has("m1:first-play") && page.marks.has("m1:first-interactive-frame")) clearInterval(markTimer);
    }, 250);
    return page;
  }
  function countLoad(run2) {
    if (!run2) return { load: 1, stored: false };
    try {
      const key = `m1probe.loads.${run2}`;
      const n = (Number(sessionStorage.getItem(key)) || 0) + 1;
      sessionStorage.setItem(key, String(n));
      return { load: n, stored: true };
    } catch {
      return { load: 1, stored: false };
    }
  }
  function readPosition(run2) {
    if (!run2) return null;
    try {
      const raw = sessionStorage.getItem(`m1probe.pos.${run2}`);
      if (!raw) return null;
      const v = JSON.parse(raw);
      return v && typeof v === "object" ? v : null;
    } catch {
      return null;
    }
  }
  function writePosition(run2, pos) {
    if (!run2) return false;
    try {
      sessionStorage.setItem(`m1probe.pos.${run2}`, JSON.stringify(pos));
      return true;
    } catch {
      return false;
    }
  }
  function navType() {
    try {
      const nav = performance.getEntriesByType("navigation")[0];
      return nav ? String(nav.type) : null;
    } catch {
      return null;
    }
  }

  // ../probe/src/loss.ts
  var MOMENTS = { "g6-loss-load": "load", "g6-loss-follow": "follow", "g6-loss-chimes": "chimes" };
  var wallNow = () => round3(performance.timeOrigin + nowMs());
  function lossLine(k, edge, n, s, text) {
    k.poster.line("loss", { edge, wall: wallNow(), n, s, text });
  }
  function waitHookFn(maxMs) {
    const t0 = nowMs();
    return new Promise((resolve) => {
      const look = () => {
        const h = window.__m1;
        if (h && typeof h.loseDevice === "function") resolve(h);
        else if (nowMs() - t0 > maxMs) resolve(null);
        else setTimeout(look, HOOK_POLL_MS);
      };
      look();
    });
  }
  async function loseNow(k, moment) {
    k.ensureEnv();
    k.rt.drain();
    const read = k.rt.read;
    lossLine(k, "before", k.rt.n, read ? read.s : null, visibleText(k.kit(), k.page));
    const rec = { moment, lost_wall: null, before_n: k.rt.n, event_from: k.rt.eventCount, url: location.href, load: k.load };
    k.poster.small = true;
    if (moment !== "load") await k.poster.flush(LOSS_FLUSH_MS);
    if (k.chrome && k.driver) {
      rec.lost_wall = wallNow();
      writePosition(k.run, { route: k.route, phase: "awaiting-recovery", ...rec });
      lossLine(k, "lost", k.rt.n, null, null);
      try {
        await k.driver({ type: "crash-gpu" });
      } catch (err) {
        k.log("error", { kind: "crash-gpu", error: errText(err) });
      }
    } else {
      const hook = moment === "load" ? await waitHookFn(HOOK_WAIT_MS) : window.__m1 ?? null;
      rec.lost_wall = wallNow();
      writePosition(k.run, { route: k.route, phase: "awaiting-recovery", ...rec });
      lossLine(k, "lost", k.rt.n, null, null);
      try {
        if (!hook || typeof hook.loseDevice !== "function") throw new Error("no __m1.loseDevice");
        hook.loseDevice();
      } catch (err) {
        k.log("error", { kind: "loseDevice", error: errText(err) });
      }
    }
    k.log("probe", { kind: "loss", moment, chrome: k.chrome });
    return rec;
  }
  function armLoadLoss(k, path) {
    const latch = new Latch();
    let fired = false;
    const fire = () => {
      if (fired) return;
      fired = true;
      setTimeout(() => {
        void loseNow(k, "load").then((rec) => latch.open(rec));
      }, 0);
    };
    const paths = path === "webgpu" || path === "webgl2" ? [path] : ["webgpu", "webgl2"];
    if (!(path === "webgpu" || path === "webgl2")) k.log("probe", { kind: "m1-path-missing", armed: paths });
    for (const p of paths) k.page.onDevice(p, fire);
    return latch;
  }
  function moved(a, b, kit) {
    const pa = a.s?.player?.position;
    const pb = b.s?.player?.position;
    if (!isV3(pa) || !isV3(pb)) return false;
    const d = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
    const fa = a.s.player.facing;
    const fb = b.s.player.facing;
    const turned = typeof fa === "number" && typeof fb === "number" ? turnDeg(fa, fb) : 0;
    return d > need(kit, "g10_move_m") || turned > need(kit, "g10_turn_deg");
  }
  async function recover(ctx, rec) {
    const k = lossKitOf(ctx);
    const kit = ctx.kit;
    const waitMs = need(kit, "loss_wait_ms");
    const lostWall = rec.lost_wall ?? wallNow();
    const deadline = lostWall + waitMs;
    ctx.poster.small = true;
    const drainTimer = setInterval(() => ctx.rt.drain(), LOSS_DRAIN_MS);
    const ctl = new Ctl();
    const offRun = ctx.ctl.onAbort(() => ctl.abort());
    const left = () => Math.max(0, deadline - wallNow());
    try {
      const from = rec.load === ctx.load && typeof rec.event_from === "number" ? rec.event_from : 0;
      const restored = untilEvent(ctx, (e) => e.type === "device-restored", from, left(), ctl).then((ev) => {
        if (ev) {
          lossLine(k, "restored", ctx.rt.n, null, null);
          void ctx.poster.flush(5e3);
        }
        return ev;
      });
      if (rec.moment === "load") {
        const fif = await waitMark(ctx, "m1:first-interactive-frame", left());
        if (fif !== null && ctx.rt.read?.s?.started !== true) await pressStart(ctx);
        const fp = await waitMark(ctx, "m1:first-play", left());
        if (fp === null) return giveUp(ctx, k, lostWall);
      } else {
        const ev = await restored;
        if (!ev) return giveUp(ctx, k, lostWall);
      }
      let probe = 0;
      while (left() > 0) {
        const key = probe % 2 === 0 ? "move_forward" : "move_back";
        probe++;
        let base = null;
        let sentN = -1;
        const sent = ctx.rt.afterFrame(true, (n, movingFlag, read) => {
          sentN = n;
          base = read;
          void ctx.input.press(key, { device: "keys", hold: CONTROL_PROBE_HOLD_MS, after_frame: n, detail: { control_probe: probe, ...movingFlag ? { moving: true } : {} } });
        });
        const ok = await Promise.race([sent.then(() => true), new Promise((res) => setTimeout(() => res(false), Math.min(left(), 5e3)))]);
        if (!ok) {
          ctx.rt.cancelPresses();
          continue;
        }
        const next = await untilRead(ctx, (x) => x.n > sentN, 2e3, ctl);
        const b0 = base;
        if (b0 && next && next.n === sentN + 1 && moved(b0, next, kit)) {
          const wall = wallNow();
          ctx.poster.line("loss", { edge: "live", wall, n: next.n, s: null, text: null });
          ctx.poster.line("loss", { edge: "after", wall, n: next.n, s: next.s, text: visibleText(kit, ctx.page) });
          void ctx.poster.flush(5e3);
          ctx.summary.loss = { moment: rec.moment, way: ctx.load > 1 ? "reload" : "in-page", seconds: round3((wall - lostWall) / 1e3), load: ctx.load, probes: probe };
          return;
        }
        await sleep(ctx, CONTROL_PROBE_EVERY_MS, ctl);
      }
      return giveUp(ctx, k, lostWall);
    } catch (err) {
      if (err instanceof Aborted) return;
      throw err;
    } finally {
      clearInterval(drainTimer);
      ctl.abort();
      offRun();
      ctx.poster.small = false;
    }
  }
  function giveUp(ctx, k, lostWall) {
    lossLine(k, "gave-up", ctx.rt.n, null, null);
    ctx.summary.loss = { moment: ctx.summary.loss_moment ?? null, way: "none", seconds: null, load: ctx.load, waited_s: round3((wallNow() - lostWall) / 1e3) };
  }
  function lossKitOf(ctx) {
    return {
      run: ctx.sw.run,
      route: ctx.route,
      load: ctx.load,
      poster: ctx.poster,
      rt: ctx.rt,
      page: ctx.page,
      kit: () => ctx.kit,
      driver: ctx.driver,
      chrome: ctx.chrome,
      ensureEnv: () => {
      },
      log: ctx.log
    };
  }
  async function lossSequence(ctx, moment, loadLoss) {
    ctx.summary.loss_moment = moment;
    let rec;
    if (moment === "load") {
      if (!loadLoss) throw new Error("the loading loss was not armed");
      const got = await Promise.race([loadLoss.wait(), new Promise((res) => setTimeout(() => res(null), need(ctx.kit, "loss_wait_ms")))]);
      if (!got) {
        ctx.log("probe", { kind: "no-device-moment" });
        ctx.summary.loss = { moment, way: "none", seconds: null, load: ctx.load, why: "no device moment" };
        return;
      }
      rec = got;
    } else if (moment === "follow") {
      await doSetup(ctx, "grass-four-following");
      await sleep(ctx, G6_FOLLOW_DELAY_MS);
      rec = await loseNow(lossKitOf(ctx), "follow");
    } else {
      await pressStart(ctx);
      await waitMark(ctx, "m1:first-play", 12e4);
      const chime = new Latch();
      const listener = (ev) => {
        if (ev.e.type === "chime" && ev.e.n === G6_CHIME) chime.open();
      };
      ctx.rt.eventListeners.push(listener);
      const planCtl = new Ctl();
      const off = ctx.ctl.onAbort(() => planCtl.abort());
      const plan = playPlan(ctx, "full", planCtl).then(
        () => "ended",
        (err) => {
          if (err instanceof Aborted) return "aborted";
          throw err;
        }
      );
      const first = await Promise.race([plan, chime.wait().then(() => "chime")]);
      planCtl.abort();
      off();
      ctx.input.releaseAll();
      if (first !== "chime") {
        ctx.log("probe", { kind: "no-chime", chime: G6_CHIME });
        ctx.summary.loss = { moment, way: "none", seconds: null, load: ctx.load, why: `plan ended before chime ${G6_CHIME}` };
        return;
      }
      rec = await loseNow(lossKitOf(ctx), "chimes");
    }
    await recover(ctx, rec);
  }
  async function resumeLoss(ctx, pos) {
    const moment = MOMENTS[ctx.route] ?? pos.moment;
    ctx.summary.loss_moment = moment;
    ctx.summary.reload = { url_same: pos.url === location.href, nav_type: ctx.navType, load: ctx.load };
    if (pos.url !== location.href || ctx.navType !== "reload") ctx.log("probe", { kind: "reload-check", url_same: pos.url === location.href, nav_type: ctx.navType });
    await recover(ctx, { moment, lost_wall: typeof pos.lost_wall === "number" ? pos.lost_wall : null, event_from: 0, load: typeof pos.load === "number" ? pos.load : 1 });
  }

  // ../probe/src/modes.ts
  var RealClock = class {
    constructor() {
      __publicField(this, "stepped", false);
    }
    now() {
      return nowMs();
    }
    sleep(ms) {
      return realSleep(ms);
    }
  };
  var Runtime = class {
    constructor(opts) {
      __publicField(this, "mode");
      __publicField(this, "page");
      __publicField(this, "poster");
      __publicField(this, "logFn");
      __publicField(this, "hook", null);
      __publicField(this, "clock", new RealClock());
      /** drawn() calls in this page. */
      __publicField(this, "n", 0);
      /** The page time of the last drawn() call. */
      __publicField(this, "lastDrawnAt", -Infinity);
      __publicField(this, "ring", new Float64Array(FRAME_RING * 3));
      __publicField(this, "ringLen", 0);
      __publicField(this, "framesPostedAt", nowMs());
      __publicField(this, "framesTimer", null);
      __publicField(this, "read", null);
      __publicField(this, "prev", null);
      __publicField(this, "lastReadAt", -Infinity);
      __publicField(this, "lastDrainAt", -Infinity);
      __publicField(this, "readQueuedFor", -1);
      __publicField(this, "coreText", null);
      __publicField(this, "coreObj", null);
      __publicField(this, "reads", 0);
      /** Post state lines (check, capture, and measure's post walk). */
      __publicField(this, "postStates");
      /** Post captions (check runs). */
      __publicField(this, "postCaptions");
      /** While above 0, read every drawn frame even in measure. */
      __publicField(this, "forceReads", 0);
      /** Captions search, set by the run once kit data is in (check runs). */
      __publicField(this, "captions", null);
      /** Thresholds for a frame at rest: g10_move_m and g10_turn_deg, from kit data. */
      __publicField(this, "rest", { move_m: 1e-3, turn_deg: 0.5 });
      __publicField(this, "events", []);
      __publicField(this, "eventCount", 0);
      __publicField(this, "eventWaiters", []);
      __publicField(this, "readWaiters", []);
      __publicField(this, "drawnWaiters", []);
      __publicField(this, "readListeners", []);
      __publicField(this, "eventListeners", []);
      __publicField(this, "presses", []);
      __publicField(this, "pressChannel", new MessageChannel());
      __publicField(this, "pressQueued", false);
      __publicField(this, "pressFrame", 0);
      __publicField(this, "logged", /* @__PURE__ */ new Map());
      this.mode = opts.mode;
      this.page = opts.page;
      this.poster = opts.poster;
      this.logFn = opts.log;
      this.postStates = opts.mode !== "measure";
      this.postCaptions = opts.mode === "check";
      this.pressChannel.port1.onmessage = () => this.runPresses();
      this.framesTimer = setInterval(() => {
        if (nowMs() - this.framesPostedAt >= FRAMES_POST_MS) this.postFrames();
      }, FRAMES_POST_MS);
    }
    /** A probe note, at most LOG_EVERY_KIND times per kind in a page. */
    note(kind, msg, level = "probe") {
      const k = (this.logged.get(kind) ?? 0) + 1;
      this.logged.set(kind, k);
      if (k <= LOG_EVERY_KIND) this.logFn(level, k === LOG_EVERY_KIND ? { kind, msg, last_of_kind: true } : { kind, msg });
    }
    // ---- drawn() --------------------------------------------------------------------------------------------
    /** What window.__m1probe.drawn() does while a route is set. */
    drawn() {
      const callTs = nowMs();
      const raf = this.page.rafTs();
      const n = ++this.n;
      this.lastDrawnAt = callTs;
      const i = this.ringLen % FRAME_RING * 3;
      this.ring[i] = n;
      this.ring[i + 1] = raf === null ? Number.NaN : raf;
      this.ring[i + 2] = callTs;
      this.ringLen++;
      if (this.ringLen >= FRAME_RING || callTs - this.framesPostedAt >= FRAMES_POST_MS) this.postFrames();
      const wantRead = this.hook !== null && (this.mode !== "measure" || this.forceReads > 0 || callTs - this.lastReadAt >= MEASURE_READ_MS || callTs - this.lastDrainAt >= MEASURE_DRAIN_MS || this.presses.length > 0);
      if (wantRead && this.readQueuedFor !== n) {
        this.readQueuedFor = n;
        queueMicrotask(() => this.afterDrawn(n, callTs, true));
      } else if (this.drawnWaiters.length) {
        queueMicrotask(() => this.afterDrawn(n, callTs, false));
      }
      if (this.presses.length) {
        this.pressFrame = n;
        if (!this.pressQueued) {
          this.pressQueued = true;
          this.pressChannel.port2.postMessage(0);
        }
      }
    }
    afterDrawn(n, callTs, doRead) {
      let r = null;
      if (doRead) {
        const measureRead = this.mode !== "measure" || this.forceReads > 0 || callTs - this.lastReadAt >= MEASURE_READ_MS || this.presses.length > 0;
        if (measureRead) r = this.readState(n);
        const drain = this.mode !== "measure" || callTs - this.lastDrainAt >= MEASURE_DRAIN_MS;
        if (drain) this.drain();
        if (r && this.postCaptions && this.captions) {
          try {
            const found = this.captions(n);
            this.poster.line("captions", { n, found });
          } catch (err) {
            this.note("captions", errText(err));
          }
        }
      }
      for (const w2 of this.drawnWaiters.splice(0)) {
        if (w2.timer) clearTimeout(w2.timer);
        w2.fn(r ?? (this.read && this.read.n === n ? this.read : null));
      }
    }
    /** Reads state() now, for drawn frame n. Posts it when state lines are on. */
    readState(n) {
      const hook = this.hook;
      if (!hook) return null;
      const t = nowMs();
      this.lastReadAt = t;
      let s;
      try {
        s = hook.state();
      } catch (err) {
        this.note("state-threw", errText(err), "error");
        return null;
      }
      if (!isObj(s)) {
        this.note("state-not-object", typeof s, "error");
        return null;
      }
      let coreText;
      try {
        coreText = safeJson(s.roost_core);
      } catch {
        coreText = null;
      }
      const coreChanged = coreText !== this.coreText;
      const rest = { ...s, roost_core: void 0 };
      const restText = safeJson(rest);
      if (restText === null) {
        this.note("state-not-json", "state() is not JSON", "error");
        return null;
      }
      if (coreChanged) {
        this.coreText = coreText;
        try {
          this.coreObj = coreText === null ? null : JSON.parse(coreText);
        } catch {
          this.coreObj = null;
        }
      }
      let parsed;
      try {
        parsed = JSON.parse(restText);
      } catch {
        return null;
      }
      parsed.roost_core = this.coreObj;
      if (this.postStates) {
        const sText = coreChanged && coreText !== null ? `${restText.slice(0, -1)}${restText.length > 2 ? "," : ""}"roost_core":${coreText}}` : restText;
        this.poster.raw("state", `{"n":${n},"t":${round3(t)},"s":${sText}}`);
      }
      const r = { n, t, s: parsed };
      this.prev = this.read;
      this.read = r;
      this.reads++;
      for (const w2 of this.readWaiters.splice(0)) {
        if (w2.timer) clearTimeout(w2.timer);
        w2.fn(r);
      }
      for (const fn of this.readListeners) {
        try {
          fn(r);
        } catch (err) {
          this.note("read-listener", errText(err));
        }
      }
      return r;
    }
    /** Takes every entry out of __m1.events (splice(0, n)) and posts them on stream events. */
    drain() {
      const hook = this.hook;
      if (!hook) return 0;
      this.lastDrainAt = nowMs();
      let list;
      try {
        list = hook.events;
      } catch (err) {
        this.note("events-threw", errText(err), "error");
        return 0;
      }
      if (!Array.isArray(list)) {
        this.note("events-not-array", typeof list, "error");
        return 0;
      }
      if (!list.length) return 0;
      let taken;
      try {
        taken = list.splice(0, list.length);
      } catch (err) {
        this.note("events-splice", errText(err), "error");
        return 0;
      }
      const t = this.clock.now();
      for (const raw of taken) {
        const text = safeJson(raw) ?? '{"unserializable":true}';
        this.poster.raw("events", text);
        let e;
        try {
          const v = JSON.parse(text);
          e = isObj(v) && typeof v.type === "string" ? v : { type: "(malformed)", value: v };
        } catch {
          e = { type: "(malformed)" };
        }
        const ev = { e, idx: this.eventCount++, n: this.n, t };
        this.events.push(ev);
        for (const fn of this.eventListeners) {
          try {
            fn(ev);
          } catch (err) {
            this.note("event-listener", errText(err));
          }
        }
        for (let i = this.eventWaiters.length - 1; i >= 0; i--) {
          const w2 = this.eventWaiters[i];
          if (ev.idx >= w2.from && w2.pred(e)) {
            this.eventWaiters.splice(i, 1);
            if (w2.timer) clearTimeout(w2.timer);
            w2.fn(ev);
          }
        }
      }
      if (this.events.length > EVENT_HISTORY) this.events.splice(0, this.events.length - EVENT_HISTORY);
      return taken.length;
    }
    /** Posts the frames ring on stream frames: [n, raf_ts | null, call_ts]. */
    postFrames() {
      const count = Math.min(this.ringLen, FRAME_RING);
      const start2 = this.ringLen - count;
      for (let k = start2; k < this.ringLen; k++) {
        const i = k % FRAME_RING * 3;
        const raf = this.ring[i + 1];
        this.poster.raw("frames", `[${this.ring[i]},${Number.isNaN(raf) ? "null" : round3(raf)},${round3(this.ring[i + 2])}]`);
      }
      this.ringLen = 0;
      this.framesPostedAt = nowMs();
    }
    stop() {
      if (this.framesTimer) clearInterval(this.framesTimer);
      this.framesTimer = null;
      this.postFrames();
    }
    // ---- waits ----------------------------------------------------------------------------------------------
    /** The next state read (any drawn frame that is read), or null after realMs of page time. */
    nextRead(realMs = 6e4) {
      return new Promise((resolve) => {
        const w2 = { fn: resolve, timer: null };
        w2.timer = setTimeout(() => {
          const i = this.readWaiters.indexOf(w2);
          if (i >= 0) this.readWaiters.splice(i, 1);
          resolve(null);
        }, realMs);
        this.readWaiters.push(w2);
      });
    }
    /** The next drawn frame, with its read if it was read; null after realMs of page time. */
    nextDrawn(realMs = 6e4) {
      return new Promise((resolve) => {
        const w2 = { fn: resolve, timer: null };
        w2.timer = setTimeout(() => {
          const i = this.drawnWaiters.indexOf(w2);
          if (i >= 0) this.drawnWaiters.splice(i, 1);
          resolve(null);
        }, realMs);
        this.drawnWaiters.push(w2);
      });
    }
    /**
     * The first event matching pred among those drained from index `from` on (already drained ones count), or
     * null after realMs of page time.
     */
    waitEvent(pred, from, realMs) {
      for (const ev of this.events) if (ev.idx >= from && pred(ev.e)) return Promise.resolve(ev);
      return new Promise((resolve) => {
        const w2 = { pred, from, fn: resolve, timer: null };
        w2.timer = setTimeout(() => {
          const i = this.eventWaiters.indexOf(w2);
          if (i >= 0) this.eventWaiters.splice(i, 1);
          resolve(null);
        }, realMs);
        this.eventWaiters.push(w2);
      });
    }
    /** Events drained from index `from` on that match pred. */
    eventsSince(from, pred = () => true) {
      return this.events.filter((ev) => ev.idx >= from && pred(ev.e));
    }
    // ---- presses right after a frame (§5.5) ----------------------------------------------------------------
    /** Queues a press for the task right after the next drawn frame's read; resolves once it is sent. */
    afterFrame(fromRest, send) {
      return new Promise((resolve) => {
        this.presses.push({
          fromRest,
          queuedAt: nowMs(),
          send: (n, moving, read) => {
            send(n, moving, read);
            resolve(n);
          }
        });
      });
    }
    /** Drops the presses still queued (their waits never resolve; the caller has given up on them). */
    cancelPresses() {
      this.presses.splice(0);
    }
    /** Whether drawn frame n was at rest against the frame before: moved ≤ g10_move_m, turned ≤ g10_turn_deg. */
    atRest() {
      const a = this.prev;
      const b = this.read;
      if (!a || !b || b.n !== this.pressFrame || a.n !== b.n - 1) return false;
      const pa = a.s?.player?.position;
      const pb = b.s?.player?.position;
      if (!isV3(pa) || !isV3(pb)) return false;
      const moved2 = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
      const fa = a.s.player.facing;
      const fb = b.s.player.facing;
      if (typeof fa !== "number" || typeof fb !== "number") return false;
      return moved2 <= this.rest.move_m && turnDeg(fa, fb) <= this.rest.turn_deg;
    }
    runPresses() {
      this.pressQueued = false;
      const n = this.pressFrame;
      const read = this.read && this.read.n === n ? this.read : null;
      const keep = [];
      const due = this.presses.splice(0);
      let sentOne = false;
      for (const p of due) {
        if (sentOne) {
          keep.push(p);
          continue;
        }
        if (!p.fromRest || this.atRest()) {
          p.send(n, false, read);
          sentOne = true;
        } else if (nowMs() - p.queuedAt >= FROM_REST_WAIT_MS) {
          p.send(n, true, read);
          sentOne = true;
        } else keep.push(p);
      }
      this.presses.unshift(...keep);
    }
  };
  var StepClock = class {
    constructor(rt, fps) {
      __publicField(this, "stepped", true);
      __publicField(this, "rt");
      __publicField(this, "fps");
      __publicField(this, "k", 0);
      __publicField(this, "piece", 0);
      // piece time of the frame being made or last made, ms
      __publicField(this, "timers", []);
      __publicField(this, "running", false);
      __publicField(this, "stopped", false);
      __publicField(this, "stopFns", []);
      __publicField(this, "onFrame", null);
      __publicField(this, "beforeStep", null);
      __publicField(this, "failure", null);
      __publicField(this, "frames", 0);
      this.rt = rt;
      this.fps = fps;
    }
    now() {
      return this.piece;
    }
    sleep(ms) {
      const at = this.piece + Math.max(0, ms);
      return new Promise((resolve) => {
        this.timers.push({ at, fn: resolve });
      });
    }
    /** Restarts the frame count for a new part (each part's piece time starts again at 0 after its setup). */
    restart() {
      for (const t of this.timers) t.at -= this.piece;
      this.k = 0;
      this.piece = 0;
    }
    async fireDue() {
      for (let round = 0; round < 50; round++) {
        const due = this.timers.filter((t) => t.at <= this.piece);
        if (!due.length) return;
        this.timers = this.timers.filter((t) => t.at > this.piece);
        due.sort((a, b) => a.at - b.at);
        for (const t of due) t.fn();
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    /** Makes one frame. Returns its read, or null when the step drew nothing in time. */
    async stepOnce() {
      const hook = this.rt.hook;
      if (!hook) return null;
      this.k++;
      const ms = stepMs(this.k, this.fps);
      this.piece += ms;
      await this.fireDue();
      if (this.beforeStep) this.beforeStep(this.piece, this.k);
      const drawn = this.rt.nextDrawn(STEP_DRAW_TIMEOUT_MS);
      const before = this.rt.n;
      try {
        hook.step(ms);
      } catch (err) {
        this.failure = `step() threw: ${errText(err)}`;
        return null;
      }
      const r = await drawn;
      if (this.rt.n === before) {
        this.failure = `step(${ms}) drew no frame within ${STEP_DRAW_TIMEOUT_MS} ms`;
        return null;
      }
      this.frames++;
      if (this.onFrame) await this.onFrame(r, this.k, this.piece);
      await new Promise((res) => setTimeout(res, 0));
      return r;
    }
    /** Runs frames until stop(). Resolves when stopped; a step that draws nothing ends it with a failure. */
    async run() {
      if (this.running) return;
      this.running = true;
      try {
        while (!this.stopped) {
          const r = await this.stepOnce();
          if (this.failure) break;
          void r;
        }
      } finally {
        this.running = false;
        for (const f of this.stopFns.splice(0)) f();
      }
    }
    stop() {
      this.stopped = true;
      if (!this.running) return Promise.resolve();
      return new Promise((r) => this.stopFns.push(r));
    }
    get isRunning() {
      return this.running && !this.stopped;
    }
  };

  // ../probe/src/post.ts
  var UNLOAD_ORDER = ["env", "events", "loss", "log", "phases", "inputs", "graphics", "golden", "end", "state", "captions", "frames"];
  var defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function gzip(text) {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  function byteLength(text) {
    return new TextEncoder().encode(text).length;
  }
  var Poster = class {
    constructor(opts) {
      __publicField(this, "run");
      __publicField(this, "load");
      __publicField(this, "base");
      __publicField(this, "fetchFn");
      __publicField(this, "sleep");
      __publicField(this, "onFatal");
      __publicField(this, "queues", /* @__PURE__ */ new Map());
      __publicField(this, "age", 0);
      __publicField(this, "seq", 0);
      __publicField(this, "envQueued", false);
      __publicField(this, "holds", 0);
      __publicField(this, "running", false);
      __publicField(this, "idle", []);
      __publicField(this, "ended", false);
      __publicField(this, "gen", 0);
      // bumped at pagehide: a post started before it no longer moves seq on
      __publicField(this, "inflight", null);
      __publicField(this, "unloading", false);
      /** Small batches (a recovery is awaited), so the post in flight fits a pagehide keepalive post. */
      __publicField(this, "small", false);
      __publicField(this, "dead", null);
      __publicField(this, "posted", 0);
      // posts the server took
      __publicField(this, "linesPosted", 0);
      __publicField(this, "unloadPosts", 0);
      this.run = opts.run;
      this.load = Number.isInteger(opts.load) && opts.load >= 1 ? opts.load : 1;
      this.base = opts.base ?? (typeof location !== "undefined" ? location.origin : "http://localhost");
      this.fetchFn = opts.fetchFn ?? ((...a) => fetch(...a));
      this.sleep = opts.sleep ?? defaultSleep;
      this.onFatal = opts.onFatal ?? (() => {
      });
    }
    get enabled() {
      return !!this.run && !this.dead;
    }
    get nextSeq() {
      return this.seq;
    }
    get queued() {
      let n = 0;
      for (const q of this.queues.values()) n += q.length;
      return n;
    }
    /** Holds every post until release() (download runs fetch nothing before m1:first-play). */
    hold() {
      this.holds++;
    }
    release() {
      if (this.holds > 0) this.holds--;
      this.kick();
    }
    /** Queues one line. Nothing is posted before the env line is queued (§5.9: env first). */
    line(stream, value) {
      if (!this.run || this.ended) return;
      let text = safeJson(value);
      if (text === null) text = safeJson({ unserializable: true, stream }) ?? "{}";
      this.push(stream, text);
    }
    /** Queues a line that is already JSON text (the caller cut its strings). */
    raw(stream, text) {
      if (!this.run || this.ended) return;
      this.push(stream, text);
    }
    push(stream, text) {
      let q = this.queues.get(stream);
      if (!q) {
        q = [];
        this.queues.set(stream, q);
      }
      if (stream === "env") {
        q.push({ i: -1, text });
        this.envQueued = true;
      } else q.push({ i: this.age++, text });
      this.kick();
    }
    kick() {
      if (this.running || !this.enabled || this.unloading || this.holds > 0 || !this.envQueued || !this.queued) {
        if (!this.queued || !this.enabled) this.wakeIdle();
        return;
      }
      this.running = true;
      void this.loop();
    }
    wakeIdle() {
      if (this.running && this.queued && this.enabled) return;
      for (const f of this.idle.splice(0)) f();
    }
    /** The stream whose oldest queued line is oldest, and as many of its lines as one post takes. */
    takeBatch() {
      let best = null;
      let bestI = Infinity;
      for (const [s, q2] of this.queues) {
        if (!q2.length) continue;
        if (s === "end" && this.queued > q2.length) continue;
        if (q2[0].i < bestI) {
          bestI = q2[0].i;
          best = s;
        }
      }
      if (!best) return null;
      const q = this.queues.get(best);
      const limit = this.small ? LOSS_BATCH_CHARS : MAX_BATCH_CHARS;
      let n = 0;
      let chars = 0;
      while (n < q.length) {
        chars += q[n].text.length + 1;
        if (n > 0 && chars > limit) break;
        n++;
      }
      return { stream: best, items: q.splice(0, n) };
    }
    async loop() {
      try {
        while (this.enabled && !this.unloading && this.holds === 0 && this.queued) {
          const batch = this.takeBatch();
          if (!batch) break;
          const ok = await this.send(batch.stream, batch.items);
          if (!ok) break;
        }
      } finally {
        this.running = false;
        if (this.queued && this.enabled && !this.unloading && this.holds === 0) this.kick();
        else this.wakeIdle();
      }
    }
    url(stream, seq) {
      return `${this.base}/m1-kit/api/post?run=${encodeURIComponent(this.run ?? "")}&load=${this.load}&stream=${stream}&seq=${seq}`;
    }
    /** Posts one batch, retrying the same seq and lines until the server takes it or refuses for good. */
    async send(stream, items) {
      const text = items.map((b) => b.text).join("\n") + "\n";
      const gen = this.gen;
      const seq = this.seq;
      this.inflight = { seq, stream, text };
      let body;
      try {
        body = await gzip(text);
      } catch (err) {
        this.inflight = null;
        this.fatal(`gzip: ${errText(err)}`);
        return false;
      }
      let delay = POST_RETRY_FIRST_MS;
      for (; ; ) {
        if (this.dead) return false;
        if (gen !== this.gen) return false;
        let status = 0;
        let answer = null;
        try {
          const res = await this.fetchFn(this.url(stream, seq), {
            method: "POST",
            headers: { "content-type": "application/x-ndjson", "content-encoding": "gzip" },
            body,
            cache: "no-store",
            credentials: "same-origin"
          });
          status = res.status;
          try {
            answer = await res.json();
          } catch {
            answer = null;
          }
        } catch (err) {
          status = 0;
          answer = errText(err);
        }
        if (gen !== this.gen) return false;
        if (status >= 200 && status < 300) {
          this.seq = seq + 1;
          this.inflight = null;
          this.posted++;
          this.linesPosted += items.length;
          return true;
        }
        if (status === 400 || status === 403 || status === 404 || status === 405 || status === 409 || status === 413 || status === 415) {
          this.inflight = null;
          this.fatal(`post ${stream} load ${this.load} seq ${seq}: HTTP ${status} ${cut(JSON.stringify(answer), 300)}`);
          return false;
        }
        await this.sleep(delay);
        delay = Math.min(delay * 2, POST_RETRY_MAX_MS);
      }
    }
    fatal(why) {
      this.dead = why;
      try {
        console.error(`[m1 probe] posting stopped: ${why}`);
      } catch {
      }
      this.onFatal(why);
      this.wakeIdle();
    }
    /**
     * pagehide (§5.7): sends what the poster holds at once, uncompressed, with keepalive. The post in flight goes
     * again under its own seq first, so the lines after it can't overtake it; then the queue, most needed
     * streams first, as far as keepalive's budget allows. Returns the number of posts sent.
     */
    pagehide() {
      if (!this.run || this.dead || this.holds > 0 || !this.envQueued) return 0;
      const posts = [];
      let budget = KEEPALIVE_BUDGET;
      let seq = this.seq;
      if (this.inflight) {
        const bytes = byteLength(this.inflight.text);
        if (bytes > budget) return 0;
        posts.push({ ...this.inflight });
        budget -= bytes;
        seq = this.inflight.seq + 1;
      }
      for (const stream of UNLOAD_ORDER) {
        const q = this.queues.get(stream);
        if (!q || !q.length) continue;
        if (stream === "end" && posts.length && this.queued > q.length) continue;
        const take = [];
        let bytes = 0;
        for (const item of q) {
          const b = byteLength(item.text) + 1;
          if (bytes + b > budget) break;
          bytes += b;
          take.push(item);
        }
        if (!take.length) continue;
        q.splice(0, take.length);
        posts.push({ seq: seq++, stream, text: take.map((x) => x.text).join("\n") + "\n" });
        budget -= bytes;
        this.linesPosted += take.length;
      }
      if (!posts.length) return 0;
      this.gen++;
      this.inflight = null;
      this.seq = seq;
      this.unloading = true;
      for (const p of posts) {
        try {
          void this.fetchFn(this.url(p.stream, p.seq), {
            method: "POST",
            headers: { "content-type": "application/x-ndjson" },
            body: p.text,
            keepalive: true,
            cache: "no-store",
            credentials: "same-origin"
          }).catch(() => {
          });
        } catch {
        }
      }
      this.unloadPosts += posts.length;
      this.posted += posts.length;
      return posts.length;
    }
    /** pageshow after a pagehide that kept the page (the back-forward cache): posting goes on from the next seq. */
    pageshow() {
      if (!this.unloading) return;
      this.unloading = false;
      this.kick();
    }
    /** Resolves once every queued line is posted (or posting is dead, held or ungated), or after timeoutMs. */
    flush(timeoutMs = END_FLUSH_MS) {
      if (!this.run || this.dead) return Promise.resolve(!this.queued);
      if (!this.queued && !this.running) return Promise.resolve(true);
      return new Promise((resolve) => {
        let done = false;
        const finish = (v) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(v);
        };
        const timer = setTimeout(() => finish(false), timeoutMs);
        const check2 = () => {
          if (!this.queued && !this.running) finish(true);
          else if (this.dead || this.holds > 0 || !this.envQueued || this.unloading) finish(false);
          else this.idle.push(check2);
        };
        this.idle.push(check2);
        this.kick();
      });
    }
    /** Queues the end line, posts everything, and stops taking lines. */
    async end(value) {
      if (!this.run) return true;
      if (this.ended) return true;
      this.holds = 0;
      this.line("end", value);
      this.ended = true;
      return this.flush();
    }
  };

  // ../probe/src/route.ts
  function samplesFrom(samples, from) {
    const sorted = [...samples].sort((a, b) => a.t_ms - b.t_ms);
    if (!sorted.length) return [];
    const out = [];
    const after = sorted.filter((s) => s.t_ms >= from);
    const before = sorted.filter((s) => s.t_ms < from);
    if (before.length && (!after.length || after[0].t_ms > from)) {
      const a = before[before.length - 1];
      const b = after[0];
      if (!b) out.push({ ...a, t_ms: 0 });
      else {
        const k = (from - a.t_ms) / (b.t_ms - a.t_ms);
        const lerp = (p, q) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
        out.push({ t_ms: 0, position: lerp(a.position, b.position), target: lerp(a.target, b.target), fov: a.fov + (b.fov - a.fov) * k });
      }
    }
    for (const s of after) out.push({ t_ms: s.t_ms - from, position: s.position, target: s.target, fov: s.fov });
    return out;
  }
  function cameraPlan(part) {
    if (!part.camera) return [{ at: 0, kind: "auto" }];
    const spans = [...part.camera.auto ?? []].filter((s) => Array.isArray(s) && s.length === 2).sort((a, b) => a[0] - b[0]);
    const out = [];
    const inSpan = (t) => spans.some(([a, b]) => t >= a && t < b);
    out.push({ at: 0, kind: inSpan(0) ? "auto" : "play" });
    for (const [a, b] of spans) {
      if (a > 0) out.push({ at: a, kind: "auto" });
      if (part.ms === null || b < part.ms) out.push({ at: b, kind: "play" });
    }
    return out.sort((x, y) => x.at - y.at);
  }
  function camOf(r) {
    const c = r?.s?.camera;
    if (!c || !isV3(c.position) || !isV3(c.target)) return null;
    return { position: c.position, target: c.target, up: isV3(c.up) ? c.up : [0, 1, 0], fov: c.fov, aspect: c.aspect, near: c.near };
  }
  function cropRect(ctx, crop, r) {
    const w2 = window.innerWidth;
    const h = window.innerHeight;
    if (Array.isArray(crop.rect) && crop.rect.length === 4) return crop.rect;
    let p = null;
    if (crop.body) {
      const b = Array.isArray(r?.s?.bodies) ? r.s.bodies.find((x2) => x2 && x2.id === crop.body) : null;
      if (b && isV3(b.position)) p = b.position;
      else if (crop.body === "player") p = playerPos(r);
    } else if (crop.anchor) {
      const a = ctx.kit.anchors?.[crop.anchor] ?? ctx.kit.anchors?.[`anchor.${crop.anchor}`];
      if (a && isV3(a.p)) p = a.p;
    }
    const cam = camOf(r);
    if (!p || !cam) return null;
    const pr = project(cam, p, w2, h);
    if (!pr) return null;
    const [cw, ch] = Array.isArray(crop.size) && crop.size.length === 2 ? crop.size : CROP_SIZE;
    const x = Math.min(Math.max(0, pr.x - cw / 2), Math.max(0, w2 - cw));
    const y = Math.min(Math.max(0, pr.y - ch / 2), Math.max(0, h - ch));
    return [round3(x), round3(y), Math.min(cw, w2), Math.min(ch, h)];
  }
  function stillFor(ctx, part, name, r) {
    const crops = (part.crops ?? []).filter((c) => c && (c.still === name || c.still === "*"));
    return { name, crops: crops.map((c) => ({ name: c.name, rect: cropRect(ctx, c, r) })) };
  }
  async function frameToDriver(ctx, n, piece, still) {
    if (!ctx.driver) return;
    try {
      await ctx.driver({ type: "frame", n, piece_ms: piece, still });
    } catch (err) {
      ctx.log("probe", { kind: "driver-frame", error: errText(err) });
    }
  }
  async function playRoute(ctx, file, opts) {
    const parts = file.parts.filter((p) => p && p.tier === ctx.tier);
    if (!parts.length) failRun("route-no-part-for-tier", { route: file.route, tier: ctx.tier });
    let clock = null;
    if (opts.stepped) {
      await waitReady(ctx);
      await callHook(ctx, "pause()", () => ctx.hook.pause());
      clock = new StepClock(ctx.rt, need(ctx.kit, "capture_fps"));
      ctx.rt.clock = clock;
    }
    try {
      for (let i = 0; i < parts.length; i++) await playPart(ctx, file, parts[i], i, clock, opts);
    } finally {
      if (clock) {
        if (ctx.rt.clock === clock) ctx.rt.clock = new RealClock();
        try {
          ctx.hook.resume();
        } catch {
        }
      }
    }
  }
  async function playPart(ctx, file, part, index, clock, opts) {
    const kit = ctx.kit;
    const partCtl = new Ctl();
    const offRun = ctx.ctl.onAbort(() => partCtl.abort());
    const label = `${file.route}#part${index + 1}`;
    const stills = Array.isArray(part.stills) ? part.stills.map((s) => ({ name: s.name, at: s.at_ms, done: false })) : [];
    const r32 = part.stills === "r3-events";
    const r3AfterPerch = r32 ? need(kit, "r3_after_perch_ms") : 0;
    const r3AfterCheer = r32 ? need(kit, "r3_after_cheer_ms") : 0;
    const r3Max = r32 ? need(kit, "r3_max_ms") : 0;
    let perchCount = 0;
    let cheerAt = null;
    let doneAt = null;
    let botDone = part.bot === null;
    let botError = null;
    const seenR3 = /* @__PURE__ */ new Set();
    let lastEvent = -1;
    const phaseState = (opts.phases ?? []).map((p) => ({ ...p, started: false }));
    if (clock) {
      if (!kit.ids.setups.includes(part.setup)) failRun("unknown-setup", part.setup);
      ctx.input.releaseAll();
      await callHook(ctx, `setup(${part.setup})`, () => ctx.hook.setup(part.setup));
      ctx.log("probe", { kind: "setup", name: part.setup, part: label });
      clock.restart();
    } else {
      await doSetup(ctx, part.setup);
    }
    const t0 = ctx.rt.clock.now();
    const partTime = () => ctx.rt.clock.now() - t0;
    const eventFrom = ctx.rt.eventCount;
    for (const ph of phaseState) {
      if (ph.from_ms === null || ph.from_ms <= 0) {
        ph.started = true;
        await ctx.phase(ph.name, "start");
      }
    }
    const timeline = [];
    for (const m of cameraPlan(part)) {
      timeline.push({
        at: m.at,
        run: () => {
          if (m.kind === "auto") ctx.hook.camera.auto();
          else ctx.hook.camera.play(samplesFrom(part.camera?.samples ?? [], m.at));
        }
      });
    }
    for (const w2 of part.walk ?? []) {
      timeline.push({
        at: w2.at_ms,
        run: () => {
          void Promise.resolve().then(() => ctx.hook.puppet.walk(w2.points, w2.speed)).then(
            (v) => ctx.log("probe", { kind: "puppet-walk", part: label, at_ms: w2.at_ms, settled: typeof v === "string" ? v : null, t: round3(partTime()) }),
            (err) => ctx.log("error", { kind: "puppet-walk", part: label, error: errText(err) })
          );
        }
      });
    }
    for (const inp of part.inputs ?? []) {
      timeline.push({
        at: inp.at_ms,
        run: async () => {
          if (inp.action === "tap") {
            if (!isV3(inp.at)) return;
            const cam = camOf(ctx.rt.read);
            const pr = cam ? project(cam, inp.at, window.innerWidth, window.innerHeight) : null;
            if (pr && pr.visible) await ctx.input.tapAt(pr.x, pr.y, { route: label, at: inp.at });
            else ctx.log("probe", { kind: "route-tap-offscreen", part: label, at: inp.at });
          } else {
            await ctx.input.press(inp.action, { hold: inp.hold_ms, detail: { route: label, at_ms: inp.at_ms } });
          }
        }
      });
    }
    timeline.sort((a, b) => a.at - b.at);
    const runTimeline = (async () => {
      for (const item of timeline) {
        const wait = item.at - partTime();
        if (wait > 0) await sleep(ctx, wait, partCtl);
        try {
          await item.run();
        } catch (err) {
          if (err instanceof Aborted) throw err;
          ctx.log("error", { kind: "route-step", part: label, at: item.at, error: errText(err) });
        }
      }
    })().catch((err) => {
      if (!(err instanceof Aborted)) ctx.log("error", { kind: "route-timeline", error: errText(err) });
    });
    const botRun = part.bot ? playPlan(ctx, part.bot, partCtl).then(
      () => {
        botDone = true;
      },
      (err) => {
        botDone = true;
        if (!(err instanceof Aborted)) botError = err;
      }
    ) : Promise.resolve();
    const r7Tail = opts.tailAfterDone === true;
    const decide = (read) => {
      const t = partTime();
      if (r32) {
        const fresh = [];
        for (let i = ctx.rt.events.length - 1; i >= 0 && ctx.rt.events[i].idx > lastEvent; i--) fresh.push(ctx.rt.events[i]);
        fresh.reverse();
        for (const ev of fresh) {
          lastEvent = ev.idx;
          if (ev.idx < eventFrom || seenR3.has(ev.idx)) continue;
          seenR3.add(ev.idx);
          const e = ev.e;
          if (e.type === "perch") {
            perchCount++;
            stills.push({ name: `perch-${perchCount}`, at: t + r3AfterPerch, done: false });
          } else if (e.type === "chime" && (e.n === 5 || e.n === 10)) stills.push({ name: `chime-${e.n}`, at: t, done: false });
          else if (e.type === "bell") stills.push({ name: "bell", at: t, done: false });
          else if (e.type === "cheer") {
            cheerAt = t;
            stills.push({ name: "cheer", at: t, done: false });
            stills.push({ name: "after-cheer", at: t + r3AfterCheer, done: false });
          }
        }
      }
      let still = null;
      const due = stills.filter((s) => !s.done && t >= s.at).sort((a, b) => a.at - b.at)[0];
      if (due) {
        due.done = true;
        still = stillFor(ctx, part, due.name, read);
      }
      if (r7Tail && doneAt === null && read?.s?.done === true) doneAt = t;
      let end;
      if (r32) end = cheerAt !== null && t >= cheerAt + r3AfterCheer && stills.every((s) => s.done) || t >= r3Max;
      else if (part.ms !== null) end = t >= part.ms && stills.every((s) => s.done || s.at > part.ms);
      else if (r7Tail) end = doneAt !== null && t >= doneAt + R7_TAIL_MS || botDone && doneAt === null;
      else end = botDone;
      return { still, end };
    };
    try {
      if (clock) {
        for (; ; ) {
          partCtl.check();
          const read = await clock.stepOnce();
          if (clock.failure) failRun("step-failed", clock.failure);
          for (const ph of phaseState) {
            if (!ph.started && ph.from_ms !== null && partTime() >= ph.from_ms) {
              ph.started = true;
              await ctx.phase(ph.name, "start");
            }
          }
          const { still, end } = decide(read);
          if (opts.everyFrame || still) await frameToDriver(ctx, ctx.rt.n, round3(clock.now()), still);
          if (botError) throw botError;
          if (end) break;
        }
      } else {
        for (; ; ) {
          partCtl.check();
          const read = await ctx.rt.nextDrawn(6e4);
          if (!read && !ctx.rt.read) failRun("no-frames", { part: label });
          for (const ph of phaseState) {
            if (!ph.started && ph.from_ms !== null && partTime() >= ph.from_ms) {
              ph.started = true;
              await ctx.phase(ph.name, "start");
            }
          }
          const { end } = decide(read ?? ctx.rt.read);
          if (botError) throw botError;
          if (end) break;
        }
      }
    } finally {
      partCtl.abort();
      offRun();
      ctx.input.releaseAll();
      await Promise.race([Promise.allSettled([botRun, runTimeline]), new Promise((res) => setTimeout(res, 5e3))]);
      for (const ph of phaseState) if (ph.started) await ctx.phase(ph.name, "end");
    }
    const missed = stills.filter((s) => !s.done).map((s) => s.name);
    if (missed.length) ctx.log("probe", { kind: "stills-missed", part: label, missed });
  }

  // ../probe/src/shapes.ts
  var V3 = { k: "tuple", of: [{ k: "prim", t: "number" }, { k: "prim", t: "number" }, { k: "prim", t: "number" }] };
  var ShapeError = class extends Error {
  };
  function parseShape(src) {
    let i = 0;
    const ws = () => {
      while (i < src.length && /\s/.test(src[i])) i++;
    };
    const peek = () => {
      ws();
      return src[i] ?? "";
    };
    const eat = (c) => {
      ws();
      if (src[i] !== c) throw new ShapeError(`expected '${c}' at ${i} in ${src}`);
      i++;
    };
    const word = () => {
      ws();
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
      if (!m) throw new ShapeError(`expected a name at ${i} in ${src}`);
      i += m[0].length;
      return m[0];
    };
    function union() {
      const parts = [postfix()];
      while (peek() === "|") {
        i++;
        parts.push(postfix());
      }
      return parts.length === 1 ? parts[0] : { k: "union", of: parts };
    }
    function postfix() {
      let t2 = primary();
      for (; ; ) {
        ws();
        if (src[i] === "[" && src[i + 1] === "]") {
          i += 2;
          t2 = { k: "array", of: t2 };
        } else if (src[i] === "[" && /^\[\s*\]/.test(src.slice(i))) {
          i = i + /^\[\s*\]/.exec(src.slice(i))[0].length;
          t2 = { k: "array", of: t2 };
        } else return t2;
      }
    }
    function primary() {
      const c = peek();
      if (c === "(") {
        i++;
        const t2 = union();
        eat(")");
        return t2;
      }
      if (c === "{") {
        i++;
        const fields = [];
        while (peek() !== "}") {
          const key = word();
          eat(":");
          fields.push({ key, t: union() });
          const sep = peek();
          if (sep === ";" || sep === ",") i++;
          else if (sep !== "}") throw new ShapeError(`expected ';' or '}' at ${i} in ${src}`);
        }
        eat("}");
        return { k: "obj", fields };
      }
      if (c === "[") {
        i++;
        const of = [];
        while (peek() !== "]") {
          of.push(union());
          if (peek() === ",") i++;
          else if (peek() !== "]") throw new ShapeError(`expected ',' or ']' at ${i} in ${src}`);
        }
        eat("]");
        return { k: "tuple", of };
      }
      if (c === "'" || c === '"') {
        i++;
        const end = src.indexOf(c, i);
        if (end < 0) throw new ShapeError(`unclosed quote at ${i} in ${src}`);
        const v = src.slice(i, end);
        i = end + 1;
        return { k: "lit", v };
      }
      if (/[-0-9]/.test(c)) {
        const m = /^-?[0-9]+(\.[0-9]+)?/.exec(src.slice(i));
        if (!m) throw new ShapeError(`bad number at ${i} in ${src}`);
        i += m[0].length;
        return { k: "lit", v: Number(m[0]) };
      }
      const w2 = word();
      if (w2 === "V3") return V3;
      if (w2 === "true" || w2 === "false") return { k: "lit", v: w2 === "true" };
      if (w2 === "number" || w2 === "boolean" || w2 === "string" || w2 === "object" || w2 === "unknown" || w2 === "null") return { k: "prim", t: w2 };
      throw new ShapeError(`unknown type ${w2} in ${src}`);
    }
    const t = union();
    ws();
    if (i < src.length) throw new ShapeError(`trailing text at ${i} in ${src}`);
    return t;
  }
  var MAX_ITEMS = 64;
  var MAX_REPORTED = 200;
  function typeName(v) {
    if (v === null) return "null";
    if (Array.isArray(v)) return "array";
    return typeof v;
  }
  function describe2(t) {
    switch (t.k) {
      case "prim":
        return t.t;
      case "lit":
        return JSON.stringify(t.v);
      case "union":
        return t.of.map(describe2).join(" | ");
      case "array":
        return `${describe2(t.of)}[]`;
      case "tuple":
        return `[${t.of.map(describe2).join(", ")}]`;
      case "obj":
        return `{ ${t.fields.map((f) => `${f.key}: ${describe2(f.t)}`).join("; ")} }`;
    }
  }
  function fits(v, t) {
    const out = { missing: [], wrong_type: [] };
    checkShape(v, t, "", out);
    return !out.missing.length && !out.wrong_type.length;
  }
  function checkShape(v, t, path, out) {
    if (out.wrong_type.length + out.missing.length >= MAX_REPORTED) return;
    switch (t.k) {
      case "prim": {
        const ok = t.t === "unknown" || (t.t === "null" ? v === null : t.t === "number" ? typeof v === "number" && Number.isFinite(v) : t.t === "object" ? typeName(v) === "object" : typeof v === t.t);
        if (!ok) out.wrong_type.push({ path, expected: t.t, got: typeName(v) });
        return;
      }
      case "lit":
        if (v !== t.v) out.wrong_type.push({ path, expected: JSON.stringify(t.v), got: typeof v === "string" || typeof v === "number" ? JSON.stringify(v).slice(0, 64) : typeName(v) });
        return;
      case "union":
        if (!t.of.some((u) => fits(v, u))) out.wrong_type.push({ path, expected: describe2(t).slice(0, 200), got: typeof v === "string" || typeof v === "number" ? JSON.stringify(v).slice(0, 64) : typeName(v) });
        return;
      case "array":
        if (!Array.isArray(v)) {
          out.wrong_type.push({ path, expected: "array", got: typeName(v) });
          return;
        }
        v.slice(0, MAX_ITEMS).forEach((item, i) => checkShape(item, t.of, `${path}[${i}]`, out));
        return;
      case "tuple":
        if (!Array.isArray(v) || v.length !== t.of.length) {
          out.wrong_type.push({ path, expected: describe2(t), got: Array.isArray(v) ? `an array of ${v.length}` : typeName(v) });
          return;
        }
        t.of.forEach((tt, i) => checkShape(v[i], tt, `${path}[${i}]`, out));
        return;
      case "obj":
        if (typeName(v) !== "object") {
          out.wrong_type.push({ path, expected: "object", got: typeName(v) });
          return;
        }
        for (const f of t.fields) {
          if (!Object.prototype.hasOwnProperty.call(v, f.key)) out.missing.push(`${path}.${f.key}`);
          else checkShape(v[f.key], f.t, `${path}.${f.key}`, out);
        }
        return;
    }
  }
  function checkState(state, shapes) {
    const out = { missing: [], wrong_type: [] };
    const unparsed = [];
    if (typeName(state) !== "object") {
      out.wrong_type.push({ path: "state()", expected: "object", got: typeName(state) });
      return { ...out, unparsed };
    }
    for (const [field, src] of Object.entries(shapes)) {
      let t;
      try {
        t = parseShape(src);
      } catch {
        unparsed.push(field);
        continue;
      }
      if (!Object.prototype.hasOwnProperty.call(state, field)) out.missing.push(`state().${field}`);
      else checkShape(state[field], t, `state().${field}`, out);
    }
    return { ...out, unparsed };
  }
  function checkEvents(events, shapes) {
    const out = { missing: [], wrong_type: [] };
    const unknown = /* @__PURE__ */ new Set();
    const parsed = /* @__PURE__ */ new Map();
    events.slice(0, 500).forEach((e, i) => {
      const path = `events[${i}]`;
      if (typeName(e) !== "object") {
        out.wrong_type.push({ path, expected: "object", got: typeName(e) });
        return;
      }
      const ev = e;
      if (typeof ev.type !== "string") out.wrong_type.push({ path: `${path}.type`, expected: "string", got: typeName(ev.type) });
      if (typeof ev.frame !== "number") out.wrong_type.push({ path: `${path}.frame`, expected: "number", got: typeName(ev.frame) });
      if (typeof ev.time_ms !== "number") out.wrong_type.push({ path: `${path}.time_ms`, expected: "number", got: typeName(ev.time_ms) });
      if (typeof ev.type !== "string") return;
      if (!Object.prototype.hasOwnProperty.call(shapes, ev.type)) {
        unknown.add(ev.type.slice(0, 64));
        return;
      }
      if (!parsed.has(ev.type)) {
        const src = shapes[ev.type];
        try {
          parsed.set(ev.type, src ? parseShape(src) : null);
        } catch {
          parsed.set(ev.type, null);
        }
      }
      const t = parsed.get(ev.type);
      if (t) checkShape(ev, t, path, out);
    });
    return { ...out, unknown_types: [...unknown] };
  }

  // ../probe/src/sequences.ts
  var G1_IDS = ["g1-roof-barrel-grass", "g1-roof-grass-barrel", "g1-barrel-roof-grass", "g1-barrel-grass-roof", "g1-grass-roof-barrel", "g1-grass-barrel-roof", "g1-pair-roof-barrel", "g1-pair-barrel-grass"];
  var SEQUENCE_IDS = [
    "warm-measure",
    "gpu-r9",
    "gpu-r9-lowest",
    "download",
    "load-check",
    "golden",
    ...G1_IDS,
    "g2-keys",
    "g2-pad",
    "g2-touch",
    "g2-targets",
    "g3-skip",
    "g6-loss-load",
    "g6-loss-follow",
    "g6-loss-chimes",
    "g10-response",
    "g10-baseline",
    "g10-falls",
    "g10-jump",
    "g12-ladder",
    "g12-merge",
    "g12-decline",
    "g14-sweep",
    "g14-spots-keys",
    "g14-spots-pad",
    "g14-spots-touch",
    "g15-close",
    "k14-pointing",
    "builder-check"
  ];
  function routeNumber(id) {
    const m = /^R([1-9])-[a-z0-9-]+$/.exec(id);
    return m ? Number(m[1]) : null;
  }
  var wallNow2 = () => round3(performance.timeOrigin + nowMs());
  async function startPlay(ctx, device = ctx.device) {
    await pressStart(ctx, device);
    const fp = await waitMark(ctx, "m1:first-play", 12e4);
    if (fp === null) ctx.log("probe", { kind: "no-first-play", waited_ms: 12e4 });
  }
  async function burst(ctx) {
    await ctx.phase("burst", "start");
    if (ctx.driver) {
      try {
        await ctx.driver({ type: "burst", ms: BURST_MS });
      } catch (err) {
        ctx.log("probe", { kind: "driver-burst", error: errText(err) });
      }
    }
    const t0 = nowMs();
    let x = 0;
    while (nowMs() - t0 < BURST_MS) x += Math.sqrt(x + 1);
    void x;
    await ctx.phase("burst", "end");
  }
  async function planFor(ctx, plan, ms) {
    const planCtl = new Ctl();
    const off = ctx.ctl.onAbort(() => planCtl.abort());
    let failure = null;
    const p = playPlan(ctx, plan, planCtl).then(
      () => "plan",
      (err) => {
        if (!(err instanceof Aborted)) failure = err;
        return "plan";
      }
    );
    const t = sleep(ctx, Math.max(0, ms), planCtl).then(
      () => "time",
      () => "time"
    );
    const first = await Promise.race([p, t]);
    planCtl.abort();
    off();
    await p;
    ctx.input.releaseAll();
    if (failure) throw failure;
    return first;
  }
  async function soak(ctx) {
    const soakMs = need(ctx.kit, "soak_ms");
    const every = need(ctx.kit, "soak_every_ms");
    const round = ["at-roost", "edge-walk", "all-following"];
    await ctx.phase("soak", "start");
    const clock = ctx.rt.clock;
    const t0 = clock.now();
    await startPlay(ctx);
    let k = 0;
    while (clock.now() - t0 < soakMs) {
      const sliceEnd = Math.min(t0 + (k + 1) * every, t0 + soakMs);
      if (k > 0) await doSetup(ctx, round[(k - 1) % round.length]);
      const why = await planFor(ctx, "full", sliceEnd - clock.now());
      if (why === "plan" && sliceEnd > clock.now()) await sleep(ctx, sliceEnd - clock.now());
      k++;
    }
    ctx.summary.soak = { slices: k, ms: round3(clock.now() - t0) };
    await ctx.phase("soak", "end");
  }
  function routeFile(ctx, id) {
    const f = ctx.files.routes.get(id);
    if (!f) failRun("route-file-missing", id);
    return f;
  }
  function r9Phases(ctx, file, suffix) {
    const part = file.parts.find((p) => p.tier === ctx.tier);
    const last = need(ctx.kit, "r9_last_ms");
    const ms = part && typeof part.ms === "number" ? part.ms : null;
    return [
      { name: `R9-busiest${suffix}`, from_ms: null },
      ...ms !== null ? [{ name: `R9-last15${suffix}`, from_ms: Math.max(0, ms - last) }] : []
    ];
  }
  async function measuredR7(ctx, k) {
    await playRoute(ctx, routeFile(ctx, "R7-playthrough"), { stepped: false, everyFrame: false, phases: [{ name: `R7-playthrough#${k}`, from_ms: null }], tailAfterDone: true });
  }
  async function measuredR9(ctx, k) {
    const f = routeFile(ctx, "R9-busiest");
    await playRoute(ctx, f, { stepped: false, everyFrame: false, phases: r9Phases(ctx, f, `#${k}`) });
  }
  async function seqRoute(ctx) {
    const n = routeNumber(ctx.route);
    const file = routeFile(ctx, ctx.route);
    const stepped = ctx.mode === "capture";
    const phases = n === 9 ? r9Phases(ctx, file, "") : n === 7 ? [{ name: "R7-playthrough", from_ms: null }] : [];
    await playRoute(ctx, file, { stepped, everyFrame: stepped, phases, tailAfterDone: n === 7 });
  }
  async function seqWarm(ctx) {
    await burst(ctx);
    await soak(ctx);
    const reps = need(ctx.kit, "repeats");
    for (let k = 1; k <= reps; k++) {
      await measuredR7(ctx, k);
      await measuredR9(ctx, k);
    }
  }
  async function seqGpu(ctx) {
    await burst(ctx);
    await soak(ctx);
    await measuredR7(ctx, 1);
    const reps = need(ctx.kit, "repeats");
    for (let k = 1; k <= reps; k++) await measuredR9(ctx, k);
  }
  async function seqGpuLowest(ctx) {
    const reps = need(ctx.kit, "repeats");
    for (let k = 1; k <= reps; k++) await measuredR9(ctx, k);
  }
  async function seqFirstPlay(ctx, extra) {
    const kit = ctx.kit;
    const post = anchor(kit, "collision_post");
    const start2 = anchor(kit, "player_start");
    const fromM = need(kit, "post_from_m");
    const d = normXZ([start2[0] - post[0], start2[2] - post[2]]);
    const away = d[0] === 0 && d[1] === 0 ? [0, 1] : d;
    const from = [post[0] + away[0] * fromM, start2[1], post[2] + away[1] * fromM];
    ctx.rt.forceReads++;
    const wasPosting = ctx.rt.postStates;
    ctx.rt.postStates = true;
    let minM = Infinity;
    const watch = (r) => {
      const p = playerPos(r);
      if (p) minM = Math.min(minM, groundDist(p, post));
    };
    await ctx.phase("first-play-check", "start");
    const walks = [];
    try {
      walks.push(await callHook(ctx, "puppet.walk(back off)", () => ctx.hook.puppet.walk([from], POST_WALK_SPEED)));
      ctx.rt.readListeners.push(watch);
      walks.push(await callHook(ctx, "puppet.walk(at the post)", () => ctx.hook.puppet.walk([[post[0], start2[1], post[2]]], POST_WALK_SPEED)));
    } finally {
      ctx.rt.readListeners.splice(ctx.rt.readListeners.indexOf(watch), 1);
      ctx.rt.forceReads--;
      ctx.rt.postStates = wasPosting;
      await ctx.phase("first-play-check", "end");
    }
    ctx.summary.first_play = {
      mark_ms: extra.firstPlay?.at ?? null,
      first_interactive_frame_ms: extra.firstPlay?.fif_at ?? null,
      ready_at_mark: extra.firstPlay?.ready ?? null,
      walks: walks.map((w2) => typeof w2 === "string" ? w2 : null),
      from: from.map(round3),
      min_m: Number.isFinite(minM) ? round3(minM) : null,
      post_min_m: need(kit, "post_min_m")
    };
  }
  async function seqGolden(ctx, extra) {
    const job = await fetchGoldenJob(ctx.sw.run);
    extra.golden.job.open(job);
    const result = await Promise.race([extra.golden.done.wait(), new Promise((res) => setTimeout(() => res(null), GOLDEN_WAIT_MS))]);
    if (!result) failRun("golden-timeout", { waited_ms: GOLDEN_WAIT_MS });
    ctx.poster.line("golden", result);
    ctx.summary.golden = { job: job.id, cases: Array.isArray(result.cases) ? result.cases.length : null };
  }
  async function seqG1(ctx) {
    const plan = g1Plan(ctx.route);
    if (!plan) failRun("unknown-sequence", ctx.route);
    await startPlay(ctx);
    await playPlan(ctx, plan, ctx.ctl);
  }
  async function seqG2Device(ctx) {
    await startPlay(ctx, ctx.device);
    await playPlan(ctx, "full", ctx.ctl, ctx.device);
  }
  function targetsOf(r) {
    const list = r?.s?.touch_targets;
    return Array.isArray(list) ? list.filter((t) => t && typeof t.does === "string" && Array.isArray(t.rect) && t.rect.length === 4) : [];
  }
  async function walkToFraming(ctx, device) {
    const from = ctx.rt.eventCount;
    const ctl = new Ctl();
    const off = ctx.ctl.onAbort(() => ctl.abort());
    const bot = new Bot(ctx, ctl, "to-framing", device);
    let failure = null;
    const walking = bot.walk("start-roost", bot.path("start-roost")).catch((err) => {
      if (!(err instanceof Aborted)) failure = err;
    });
    const ev = await untilEvent(ctx, (e) => e.type === "framing-start", from, 12e4);
    ctl.abort();
    off();
    await walking;
    ctx.input.releaseAll();
    if (failure && !ev) throw failure;
    return ev ? ev.e : null;
  }
  async function seqG2Targets(ctx) {
    const kit = ctx.kit;
    const off = need(kit, "touch_offset_px");
    const sizes = {};
    const taps = [];
    const note = (r) => {
      for (const t of targetsOf(r)) {
        const s = sizes[t.does];
        sizes[t.does] = s ? [Math.min(s[0], t.rect[2]), Math.min(s[1], t.rect[3])] : [t.rect[2], t.rect[3]];
      }
    };
    ctx.rt.readListeners.push(note);
    const offsets = [
      { axis: "x", d: [off, 0] },
      { axis: "y", d: [0, off] }
    ];
    const tap = async (does, d) => {
      const r = await untilRead(ctx, (x) => targetsOf(x).some((t) => t.does === does), 5e3);
      if (!r) return false;
      return ctx.input.press(does, { device: "touch", offset: d, detail: { g2: does } });
    };
    try {
      await waitMark(ctx, "m1:first-interactive-frame", 12e4);
      ctx.input.begin();
      const sent = await tap("start", offsets[0].d);
      const started = sent ? await untilRead(ctx, (x) => x.s?.started === true, G2_ANSWER_WAIT_MS) : null;
      taps.push({ does: "start", axis: "x", sent, answered: !!started });
      await waitMark(ctx, "m1:first-play", 12e4);
      await doSetup(ctx, "at-roost");
      for (const o of offsets) {
        await untilRead(ctx, (x) => x.s?.player?.grounded === true, 5e3);
        const s2 = await tap("jump", o.d);
        const ans = s2 ? await untilRead(ctx, (x) => x.s?.player?.grounded === false, G2_ANSWER_WAIT_MS) : null;
        taps.push({ does: "jump", axis: o.axis, sent: s2, answered: !!ans });
        await untilRead(ctx, (x) => x.s?.player?.grounded === true, 5e3);
        await sleep(ctx, 300);
      }
      for (const o of offsets) {
        const from = ctx.rt.eventCount;
        const s3 = await tap("tap_tassel", o.d);
        const ev = s3 ? await untilEvent(ctx, (e) => e.type === "roost-core-call" && e.call === "tapTassel", from, G2_ANSWER_WAIT_MS) : null;
        taps.push({ does: "tap_tassel", axis: o.axis, sent: s3, answered: !!ev });
      }
      for (const o of offsets) {
        await doSetup(ctx, "at-roost");
        await sleep(ctx, G2_CALL_SETTLE_MS);
        const from = ctx.rt.eventCount;
        const s4 = await tap("call_tassel", o.d);
        const ev = s4 ? await untilEvent(ctx, (e) => e.type === "ask-way", from, G2_ANSWER_WAIT_MS) : null;
        taps.push({ does: "call_tassel", axis: o.axis, sent: s4, answered: !!ev });
      }
      for (const o of offsets) {
        await doSetup(ctx, "start");
        const from = ctx.rt.eventCount;
        const fs = await walkToFraming(ctx, "touch");
        const s5 = fs ? await tap("skip_camera_help", o.d) : false;
        const ev = s5 ? await untilEvent(ctx, (e) => e.type === "framing-end", from, G2_ANSWER_WAIT_MS) : null;
        taps.push({ does: "skip_camera_help", axis: o.axis, sent: s5, answered: !!ev && ev.e.skipped === true });
      }
    } finally {
      ctx.rt.readListeners.splice(ctx.rt.readListeners.indexOf(note), 1);
    }
    ctx.summary.g2_targets = { sizes, min_px: need(kit, "touch_min_px"), offset_px: off, taps };
  }
  async function seqG3(ctx) {
    const out = {};
    await startPlay(ctx, "keys");
    await doSetup(ctx, "start");
    let from = ctx.rt.eventCount;
    const fs1 = await walkToFraming(ctx, "keys");
    const end1 = fs1 ? await untilEvent(ctx, (e) => e.type === "framing-end", from, need(ctx.kit, "framing_max_ms") + FRAMING_WAIT_MS) : null;
    out.whole = { started: !!fs1, ended: !!end1, skipped: end1 ? end1.e.skipped === true : null, ms: fs1 && end1 && typeof fs1.time_ms === "number" && typeof end1.e.time_ms === "number" ? round3(end1.e.time_ms - fs1.time_ms) : null };
    await doSetup(ctx, "start");
    from = ctx.rt.eventCount;
    const fs2 = await walkToFraming(ctx, "keys");
    if (fs2) await ctx.input.press("skip_camera_help", { device: "keys", detail: { g3: "escape" } });
    const end2 = fs2 ? await untilEvent(ctx, (e) => e.type === "framing-end", from, need(ctx.kit, "framing_max_ms") + FRAMING_WAIT_MS) : null;
    out.escape = { started: !!fs2, skipped: end2 ? end2.e.skipped === true : null };
    await doSetup(ctx, "start");
    from = ctx.rt.eventCount;
    const fs3 = await walkToFraming(ctx, "keys");
    let movedM = null;
    if (fs3) {
      await untilRead(ctx, () => true, 1e3);
      const before = playerPos(ctx.rt.read);
      await ctx.input.press("move_forward", { device: "keys", hold: G3_MOVE_HOLD_MS, detail: { g3: "move" } });
      const after = await untilRead(ctx, () => true, 1e3);
      const a = playerPos(after);
      if (before && a) movedM = round3(Math.hypot(a[0] - before[0], a[1] - before[1], a[2] - before[2]));
    }
    out.move = { started: !!fs3, moved_m: movedM };
    ctx.summary.g3 = out;
  }
  async function seqLoss(ctx, extra) {
    const moment = MOMENTS[ctx.route];
    await lossSequence(ctx, moment, extra.loadLoss);
  }
  async function seqG10(ctx, none) {
    const count = need(ctx.kit, "g10_inputs");
    await doSetup(ctx, "at-roost");
    let k = 0;
    const one = async (action, kind, hold) => {
      const idx = k++;
      await ctx.rt.afterFrame(true, (n, moving, read) => {
        const detail = { g10: kind, k: idx, frame: typeof read?.s?.frame === "number" ? read.s.frame : null };
        if (moving) detail.moving = true;
        if (none) ctx.input.log(action, { ...detail, none: true }, n, "keys");
        else void ctx.input.press(action, { device: "keys", hold, after_frame: n, detail });
      });
      await sleep(ctx, Math.max(G10_GAP_MS, hold));
    };
    for (let i = 0; i < count; i++) await one(i % 2 === 0 ? "move_forward" : "move_back", "move", G10_HOLD_MS);
    for (let i = 0; i < count; i++) await one("jump", "jump", PRESS_HOLD_MS);
    for (let i = 0; i < count; i++) {
      await doSetup(ctx, "at-roost");
      await sleep(ctx, G10_CALL_SETTLE_MS);
      await one("call_tassel", "call", PRESS_HOLD_MS);
    }
    ctx.summary.g10 = { presses: k, none };
  }
  async function seqFalls(ctx) {
    const kit = ctx.kit;
    const pts = kit.edge_points ?? [];
    const count = need(kit, "g10_falls");
    if (!pts.length) failRun("no-edge-points");
    const roost = anchor(kit, "roost");
    const wait = need(kit, "fall_ms") + FALL_WAIT_EXTRA_MS;
    const falls = [];
    for (let k = 0; k < count; k++) {
      if (ctx.sw.fall !== null && ctx.sw.fall !== k + 1) continue;
      const i = spreadIndex(k, count, pts.length);
      const e = pts[i];
      const inward = normXZ([roost[0] - e[0], roost[2] - e[2]]);
      const inland = [e[0] + inward[0] * G10_FALL_INLAND_M, e[1], e[2] + inward[1] * G10_FALL_INLAND_M];
      const past = [e[0] - inward[0] * G10_FALL_PAST_M, e[1], e[2] - inward[1] * G10_FALL_PAST_M];
      await doSetup(ctx, "all-following");
      await ctx.phase(`fall#${k + 1}`, "start");
      const w1 = await callHook(ctx, "puppet.walk(inland)", () => ctx.hook.puppet.walk([inland], FALL_WALK_SPEED));
      const from = ctx.rt.eventCount;
      const walk2 = callHook(ctx, "puppet.walk(past the edge)", () => ctx.hook.puppet.walk([past], FALL_WALK_SPEED));
      const start2 = await Promise.race([untilEvent(ctx, (x) => x.type === "fall-start", from, wait), walk2.then(() => null)]);
      const fs = start2 ?? await untilEvent(ctx, (x) => x.type === "fall-start", from, 1e3);
      const fr = fs ? await untilEvent(ctx, (x) => x.type === "fall-return", from, wait) : null;
      falls.push({ k: k + 1, index: i, edge: e, walk_inland: typeof w1 === "string" ? w1 : null, fall_start: !!fs, fall_return_s: fr && typeof fr.e.seconds === "number" ? fr.e.seconds : null });
      await ctx.phase(`fall#${k + 1}`, "end");
    }
    ctx.summary.falls = falls;
  }
  function holdDirection(ctx, dir, r) {
    const cam = r?.s?.camera;
    if (!dir || !cam || !isV3(cam.position) || !isV3(cam.target)) {
      ctx.input.setStick(0, 0);
      ctx.input.setKeys([], false);
      return;
    }
    if (ctx.device === "keys") ctx.input.setKeys(keysFor(dir, cam.position, cam.target), false);
    else {
      const [x, y] = padStick(dir, cam.position, cam.target, 1);
      ctx.input.setStick(x, y);
    }
  }
  function jumpDown(ctx, down) {
    if (ctx.device === "keys") {
      const code = ctx.input.keyCodeFor("jump");
      if (code) down ? ctx.input.keyDown(code) : ctx.input.keyUp(code);
    } else {
      const b = ctx.input.buttonFor("jump");
      if (b !== null) ctx.input.pad.setButton(b, down);
    }
  }
  async function seqJump(ctx) {
    const bot = ctx.files.bot;
    if (!bot) failRun("bot-file-missing");
    const grace = need(ctx.kit, "jump_grace_ms");
    const max = need(ctx.kit, "g10_jumps");
    await waitReady(ctx);
    await callHook(ctx, "pause()", () => ctx.hook.pause());
    const clock = new StepClock(ctx.rt, need(ctx.kit, "capture_fps"));
    ctx.rt.clock = clock;
    const results = [];
    const step = async () => {
      const r = await clock.stepOnce();
      if (clock.failure) failRun("step-failed", clock.failure);
      const latest = r ?? ctx.rt.read;
      if (!latest) failRun("no-state");
      return latest;
    };
    const stepUntil = async (pred) => {
      for (let k = 1; k <= JUMP_STEP_LIMIT; k++) {
        const r = await step();
        if (pred(r)) return { k, r };
      }
      return null;
    };
    const approach = async (spot) => {
      ctx.input.releaseAll();
      await callHook(ctx, "setup(at-roost)", () => ctx.hook.setup("at-roost"));
      clock.restart();
      await step();
      let settled = false;
      void Promise.resolve(ctx.hook.puppet.walk([spot.from], JUMP_WALK_SPEED)).then(
        () => settled = true,
        () => settled = true
      );
      for (let k = 0; k < JUMP_STEP_LIMIT * 4 && !settled; k++) await step();
      const dir = normXZ([spot.dir[0], spot.dir[2]]);
      return { dir };
    };
    try {
      for (const spot of (bot.jumps?.coyote ?? []).slice(0, max)) {
        const { dir } = await approach(spot);
        let r = ctx.rt.read;
        holdDirection(ctx, dir, r);
        const left = await stepUntil((x) => {
          holdDirection(ctx, dir, x);
          return x.s?.player?.grounded === false;
        });
        if (!left) {
          results.push({ id: spot.id, kind: "coyote", left: false });
          continue;
        }
        const kNow = clock.now();
        let j = 0;
        let sum = 0;
        for (let q = 1; q < 100; q++) {
          sum += stepMs(Math.round(kNow / (1e3 / need(ctx.kit, "capture_fps"))) + q, need(ctx.kit, "capture_fps"));
          if (sum > grace) break;
          j = q;
        }
        for (let q = 1; q < j; q++) {
          r = await step();
          holdDirection(ctx, dir, r);
        }
        const pressN = ctx.rt.n + 1;
        ctx.input.log("jump", { g10: "coyote", spot: spot.id, frames_after_leaving: j }, null);
        jumpDown(ctx, true);
        for (let q = 0; q < JUMP_PRESS_FRAMES; q++) {
          r = await step();
          holdDirection(ctx, dir, r);
        }
        jumpDown(ctx, false);
        const land = await stepUntil((x) => x.s?.player?.grounded === true);
        results.push({ id: spot.id, kind: "coyote", left_n: left.r.n, press_n: pressN, landed: !!land });
        holdDirection(ctx, null, null);
      }
      for (const spot of (bot.jumps?.buffer ?? []).slice(0, max)) {
        let { dir } = await approach(spot);
        const dryLeft = await stepUntil((x) => {
          holdDirection(ctx, dir, x);
          return x.s?.player?.grounded === false;
        });
        let total = dryLeft ? dryLeft.k : 0;
        const dryLand = dryLeft ? await stepUntil((x) => {
          holdDirection(ctx, dir, x);
          return x.s?.player?.grounded === true;
        }) : null;
        holdDirection(ctx, null, null);
        if (!dryLeft || !dryLand) {
          results.push({ id: spot.id, kind: "buffer", dry_run: false });
          continue;
        }
        total += dryLand.k;
        ({ dir } = await approach(spot));
        const fps = need(ctx.kit, "capture_fps");
        const base = Math.round(clock.now() / (1e3 / fps));
        let pressAt = total;
        let sum = 0;
        for (let q = total; q > 1; q--) {
          sum += stepMs(base + q, fps);
          if (sum > grace) break;
          pressAt = q;
        }
        let pressN = null;
        for (let q = 1; q <= total + 30; q++) {
          if (q === pressAt) {
            pressN = ctx.rt.n + 1;
            ctx.input.log("jump", { g10: "buffer", spot: spot.id, frames_before_landing: total - q }, null);
            jumpDown(ctx, true);
          }
          if (pressN !== null && q === pressAt + Math.max(JUMP_PRESS_FRAMES, total - pressAt + 1)) jumpDown(ctx, false);
          const r = await step();
          holdDirection(ctx, dir, r);
        }
        jumpDown(ctx, false);
        holdDirection(ctx, null, null);
        results.push({ id: spot.id, kind: "buffer", landing_after: total, press_at: pressAt, press_n: pressN });
      }
    } finally {
      ctx.input.releaseAll();
      if (ctx.rt.clock === clock) ctx.rt.clock = new RealClock();
      try {
        ctx.hook.resume();
      } catch {
      }
    }
    ctx.summary.jumps = results;
  }
  async function seqG12(ctx, kind) {
    await doSetup(ctx, "at-roost-help");
    if (kind === "ladder") {
      await playPlan(ctx, "help-all", ctx.ctl);
      return;
    }
    const from = ctx.rt.eventCount;
    const offer = await untilEvent(ctx, (e) => e.type === "help-offer", from, HELP_OFFER_WAIT_MS);
    if (!offer) {
      ctx.summary.g12 = { offer: false };
      return;
    }
    if (kind === "merge") {
      await ctx.input.press("tap_tassel", { detail: { g12: "merge", tap: 1 } });
      await sleep(ctx, need(ctx.kit, "g12_merge_ms"));
      await ctx.input.press("tap_tassel", { detail: { g12: "merge", tap: 2 } });
      await sleep(ctx, G12_MERGE_WAIT_MS);
    } else {
      await sleep(ctx, need(ctx.kit, "offer_open_ms") + need(ctx.kit, "declined_quiet_ms") + G12_DECLINE_EXTRA_MS);
    }
    ctx.summary.g12 = { offer: true, kind };
  }
  async function seqSweep(ctx) {
    const g14 = ctx.files.g14;
    if (!g14) failRun("g14-file-missing");
    const hz = need(ctx.kit, "sweep_hz");
    const speed = need(ctx.kit, "sweep_m_per_s");
    await waitReady(ctx);
    await callHook(ctx, "pause()", () => ctx.hook.pause());
    const clock = new StepClock(ctx.rt, hz);
    ctx.rt.clock = clock;
    const results = [];
    const step = async () => {
      const r = await clock.stepOnce();
      if (clock.failure) failRun("step-failed", clock.failure);
      return r;
    };
    const still = async (name) => {
      await step();
      if (ctx.driver) {
        try {
          await ctx.driver({ type: "frame", n: ctx.rt.n, piece_ms: round3(clock.now()), still: { name, crops: [] } });
        } catch (err) {
          ctx.log("probe", { kind: "driver-frame", error: errText(err) });
        }
      }
    };
    try {
      for (const solid of g14.solids ?? []) {
        for (let wi = 0; wi < (solid.walks ?? []).length; wi++) {
          const walk = solid.walks[wi];
          ctx.input.releaseAll();
          await callHook(ctx, `setup(${walk.setup})`, () => ctx.hook.setup(walk.setup));
          clock.restart();
          await step();
          ctx.hook.camera.auto();
          const pts = [...walk.points];
          const last = pts[pts.length - 1];
          if (isV3(walk.beyond) && (!last || walk.beyond.some((v, i) => v !== last[i]))) pts.push(walk.beyond);
          let length = 0;
          let prev = playerPos(ctx.rt.read);
          for (const p of pts) {
            if (prev) length += Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
            prev = p;
          }
          let settled = null;
          void Promise.resolve(ctx.hook.puppet.walk(pts, speed)).then(
            (v) => settled = typeof v === "string" ? v : "settled",
            (err) => settled = `threw: ${errText(err)}`
          );
          const limit = Math.ceil((length / speed * 2 + 15) * hz);
          for (let k = 0; k < limit && settled === null; k++) await step();
          await still(`${solid.id}-${wi + 1}-auto`);
          if (Array.isArray(walk.side_camera) && walk.side_camera.length) {
            ctx.hook.camera.play(walk.side_camera);
            await step();
            await still(`${solid.id}-${wi + 1}-side`);
            ctx.hook.camera.auto();
          }
          results.push({ solid: solid.id, walk: wi + 1, settled: settled ?? "not settled", at: playerPos(ctx.rt.read)?.map(round3) ?? null });
        }
      }
    } finally {
      ctx.input.releaseAll();
      if (ctx.rt.clock === clock) ctx.rt.clock = new RealClock();
      try {
        ctx.hook.resume();
      } catch {
      }
    }
    ctx.summary.sweep = results;
  }
  async function arrives(ctx, bot, at, height) {
    const near = (p2) => !!p2 && groundDist(p2, at) <= BOT_REACH_M && (!height || Math.abs(p2[1] - at[1]) < 1);
    if (near(bot.arrivedAt)) return true;
    let p = playerPos(ctx.rt.read);
    if (near(p)) return true;
    let best = p ? groundDist(p, at) : Infinity;
    let flat = 0;
    const t0 = nowMs();
    while (flat < 3 && nowMs() - t0 < BOT_ARRIVE_MS) {
      p = playerPos(await bot.tick());
      if (near(p)) return true;
      const d = p ? groundDist(p, at) : Infinity;
      if (d < best - 5e-4) {
        best = d;
        flat = 0;
      } else flat++;
    }
    return false;
  }
  async function seqSpots(ctx) {
    const g14 = ctx.files.g14;
    if (!g14) failRun("g14-file-missing");
    const device = ctx.device;
    const home = anchor(ctx.kit, "player_start");
    const results = [];
    await startPlay(ctx, device);
    for (const spot of g14.spots ?? []) {
      const verbs = spot.verbs?.[device] ?? [];
      if (!verbs.length) continue;
      const ground = verbs.filter((v) => v === "walk" || v === "run");
      const passes = ground.length ? device === "touch" ? ["walk"] : ground : [null];
      for (const pass of passes) {
        await doSetup(ctx, "start");
        const bot = new Bot(ctx, ctx.ctl, `spots:${spot.id}:${pass ?? verbs.join("+")}`, device);
        const there = spot.there ?? [];
        for (let i = 0; i < there.length; i++) {
          const name = `there ${spot.id} ${i + 1}`;
          const last = i === there.length - 1;
          if (last && verbs.includes("push")) await bot.pushAlong(name, { ...there[i], speed: pass ?? there[i].speed });
          else await bot.walk(name, there[i], { stop: last, speed: pass ?? there[i].speed });
        }
        const reached = await arrives(ctx, bot, spot.at, true);
        const back = spot.back ?? [];
        for (let i = 0; i < back.length; i++) await bot.walk(`back ${spot.id} ${i + 1}`, back[i], { stop: i === back.length - 1, speed: pass ?? back[i].speed });
        const backArrived = await arrives(ctx, bot, home, false);
        results.push({ spot: spot.id, pass: pass ?? "verbs", verbs, reached, back_arrived: backArrived });
      }
    }
    ctx.summary.spots = results;
  }
  async function seqG15(ctx) {
    const ids = Object.keys(ctx.kit.route_files ?? {}).filter((k) => k.startsWith("g15-"));
    if (!ids.length) failRun("g15-files-missing");
    for (const id of ids) {
      const file = ctx.files.routes.get(id) ?? await fetchRoute(id);
      await ctx.phase(id, "start");
      await playRoute(ctx, file, { stepped: true, everyFrame: false });
      await ctx.phase(id, "end");
    }
    ctx.summary.g15 = { moments: ids };
  }
  async function seqK14(ctx) {
    const bot = ctx.files.bot;
    if (!bot) failRun("bot-file-missing");
    const results = [];
    for (const spot of bot.k14_spots ?? []) {
      await doSetup(ctx, "at-roost");
      const walked = await callHook(ctx, `puppet.walk(${spot.id})`, () => ctx.hook.puppet.walk(spot.path, K14_WALK_SPEED));
      const from = ctx.rt.eventCount;
      await ctx.rt.afterFrame(true, (n, moving, read) => {
        void ctx.input.press("call_tassel", { device: "keys", after_frame: n, detail: { k14: spot.id, goal: spot.goal, frame: typeof read?.s?.frame === "number" ? read.s.frame : null, ...moving ? { moving: true } : {} } });
      });
      await sleep(ctx, K14_READ_MS);
      const ask = ctx.rt.eventsSince(from, (e) => e.type === "ask-way")[0];
      results.push({ spot: spot.id, goal: spot.goal, walk: typeof walked === "string" ? walked : null, ask_way: ask ? ask.e.goal ?? null : null });
    }
    ctx.summary.k14 = results;
  }
  function pct(sorted, p) {
    if (!sorted.length) return null;
    const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
    return round3(sorted[i]);
  }
  async function seqBuilderCheck(ctx) {
    const kit = ctx.kit;
    const hook = ctx.hook;
    const functions = kit.ids.functions ?? [];
    const missing = [];
    const wrong = [];
    for (const name of functions) {
      const parts = name.split(".");
      let v = hook;
      for (const p of parts) v = isObj(v) || typeof v === "function" ? v[p] : void 0;
      const want = name === "version" ? "string" : name === "events" ? "array" : "function";
      const got = v === void 0 ? "undefined" : Array.isArray(v) ? "array" : v === null ? "null" : typeof v;
      if (got === "undefined") missing.push(name);
      else if (got !== want) wrong.push({ path: name, expected: want, got });
    }
    let stateReport = null;
    try {
      stateReport = checkState(hook.state(), kit.hook?.state ?? {});
    } catch (err) {
      stateReport = { error: errText(err) };
    }
    const evs = ctx.rt.events.map((e) => e.e);
    const eventsReport = checkEvents(evs, kit.hook?.events ?? {});
    const marks = {};
    const fif = await waitMark(ctx, "m1:first-interactive-frame", BUILDER_MARK_WAIT_MS);
    marks.first_interactive_frame_ms = fif === null ? null : round3(fif);
    const started = await pressStart(ctx);
    marks.start_pressed = true;
    marks.started = started;
    const fp = await waitMark(ctx, "m1:first-play", BUILDER_MARK_WAIT_MS);
    marks.first_play_ms = fp === null ? null : round3(fp);
    marks.ok = fif !== null && fp !== null && started;
    const times = [];
    const t0 = nowMs();
    let lastN = ctx.rt.n;
    let last = null;
    while (nowMs() - t0 < BUILDER_FRAMES_MS) {
      await ctx.rt.nextDrawn(1e3);
      if (ctx.rt.n !== lastN) {
        lastN = ctx.rt.n;
        const t = ctx.rt.lastDrawnAt;
        if (last !== null) times.push(t - last);
        last = t;
      }
    }
    const sorted = [...times].sort((a, b) => a - b);
    const frames = { n: times.length, p50: pct(sorted, 0.5), p95: pct(sorted, 0.95), p99: pct(sorted, 0.99) };
    const st = stateReport;
    const hookOk = !missing.length && !wrong.length && !!st && Array.isArray(st.missing) && !st.missing.length && Array.isArray(st.wrong_type) && !st.wrong_type.length && !eventsReport.missing.length && !eventsReport.wrong_type.length;
    const report = {
      hook: { ok: hookOk && hook.version === kit.hook_version, version: typeof hook.version === "string" ? hook.version.slice(0, 64) : null, missing, wrong_type: wrong, state: stateReport, events: eventsReport },
      marks,
      frames,
      setup: ctx.sw.setup ? { name: ctx.sw.setup, ok: false, why: "the setup did not finish" } : null,
      wall: wallNow2()
    };
    ctx.summary.builder_check = report;
    if (ctx.sw.setup) {
      try {
        await doSetup(ctx, ctx.sw.setup);
        await ctx.phase("builder-setup", "start");
        await sleep(ctx, BUILDER_SETUP_SHOT_MS);
        await ctx.phase("builder-setup", "end");
        report.setup = { name: ctx.sw.setup, ok: true };
      } catch (err) {
        report.setup = { name: ctx.sw.setup, ok: false, why: `setup('${ctx.sw.setup}') failed: ${errText(err)}` };
        throw err;
      } finally {
        report.wall = wallNow2();
      }
    }
  }
  var measure = ["measure"];
  var check = ["check"];
  var TABLE = {
    "warm-measure": { modes: measure, needs: ["route", "bot"], run: seqWarm },
    "gpu-r9": { modes: measure, needs: ["route", "bot"], run: seqGpu },
    "gpu-r9-lowest": { modes: measure, needs: ["route", "bot"], run: seqGpuLowest },
    download: { modes: measure, firstPlayFlow: true, window: "load", needs: [], run: seqFirstPlay },
    "load-check": { modes: check, firstPlayFlow: true, needs: [], run: seqFirstPlay },
    golden: { modes: measure, window: "none", needs: [], run: seqGolden },
    // mode "none" in §5.7: measure's light reads, no window check
    "g2-keys": { modes: check, device: "keys", needs: ["bot"], run: seqG2Device },
    "g2-pad": { modes: check, device: "pad", needs: ["bot"], run: seqG2Device },
    "g2-touch": { modes: check, device: "touch", needs: ["bot"], run: seqG2Device },
    "g2-targets": { modes: check, device: "touch", needs: ["bot"], run: seqG2Targets },
    "g3-skip": { modes: check, device: "keys", needs: ["bot"], run: seqG3 },
    "g6-loss-load": { modes: check, needs: [], run: seqLoss },
    "g6-loss-follow": { modes: check, needs: [], run: seqLoss },
    "g6-loss-chimes": { modes: check, needs: ["bot"], run: seqLoss },
    "g10-response": { modes: check, device: "keys", needs: [], run: (c) => seqG10(c, false) },
    "g10-baseline": { modes: check, device: "keys", needs: [], run: (c) => seqG10(c, true) },
    "g10-falls": { modes: check, needs: [], run: seqFalls },
    "g10-jump": { modes: check, stepped: true, needs: ["bot"], run: seqJump },
    "g12-ladder": { modes: check, needs: ["bot"], run: (c) => seqG12(c, "ladder") },
    "g12-merge": { modes: check, needs: [], run: (c) => seqG12(c, "merge") },
    "g12-decline": { modes: check, needs: [], run: (c) => seqG12(c, "decline") },
    "g14-sweep": { modes: check, stepped: true, needs: ["g14"], run: seqSweep },
    "g14-spots-keys": { modes: check, device: "keys", needs: ["g14", "bot"], run: seqSpots },
    // the bot steers, so it needs bot.json too
    "g14-spots-pad": { modes: check, device: "pad", needs: ["g14", "bot"], run: seqSpots },
    // the bot steers, so it needs bot.json too
    "g14-spots-touch": { modes: check, device: "touch", needs: ["g14", "bot"], run: seqSpots },
    // the bot steers, so it needs bot.json too
    "g15-close": { modes: check, stepped: true, needs: ["g15"], run: seqG15 },
    "k14-pointing": { modes: check, device: "keys", needs: ["bot"], run: seqK14 },
    "builder-check": { modes: check, needs: [], run: seqBuilderCheck }
  };
  for (const id of G1_IDS) TABLE[id] = { modes: check, needs: ["bot"], run: seqG1 };
  function routeDef(id) {
    const n = routeNumber(id);
    if (n === null) return null;
    const modes = n <= 6 ? ["capture"] : n === 8 ? ["capture", "check"] : ["capture", "check", "measure"];
    return { modes, needs: n === 7 || n === 8 ? ["route", "bot"] : ["route"], run: seqRoute };
  }
  function findSequence(id) {
    const def = TABLE[id] ?? routeDef(id);
    return def ? { id, ...def } : null;
  }

  // ../probe/src/switches.ts
  var MODES = ["measure", "check", "capture"];
  var DEVICES = ["pad", "keys", "touch"];
  function parseSwitches(search) {
    const q = new URLSearchParams(search);
    const str = (k) => {
      const v = q.get(k);
      return v === null || v === "" ? null : v.slice(0, 200);
    };
    const fallRaw = str("m1-fall");
    const fall = fallRaw !== null && /^[0-9]{1,3}$/.test(fallRaw) && Number(fallRaw) >= 1 && Number(fallRaw) <= 100 ? Number(fallRaw) : null;
    const hzRaw = str("m1-hz");
    const hz = hzRaw !== null && /^[0-9]{1,4}(\.[0-9]+)?$/.test(hzRaw) && Number(hzRaw) > 0 ? Number(hzRaw) : null;
    return {
      route: str("route"),
      tier: str("tier"),
      run: str("m1-run"),
      mode: str("m1-mode"),
      input: str("m1-input"),
      fall,
      hz,
      setup: str("m1-setup"),
      path: str("m1-path")
    };
  }
  function resolveRun(sw, def) {
    const notes = [];
    const asMode = MODES.find((m) => m === sw.mode) ?? null;
    const asInput = DEVICES.find((d) => d === sw.input) ?? null;
    if (sw.mode !== null && !asMode) notes.push(`m1-mode ${sw.mode} is not a mode`);
    if (sw.input !== null && !asInput) notes.push(`m1-input ${sw.input} is not an input`);
    const tier = sw.tier === "lowest" ? "lowest" : "top";
    if (sw.tier !== null && sw.tier !== "top" && sw.tier !== "lowest") notes.push(`tier ${sw.tier} is not a tier`);
    if (!def) {
      return {
        mode: asMode ?? "check",
        device: asInput ?? "pad",
        tier,
        firstPlayFlow: false,
        windowCheck: "none",
        problem: { code: "unknown-sequence", detail: sw.route },
        notes
      };
    }
    let problem = null;
    let mode = def.modes[0];
    if (sw.mode !== null) {
      if (asMode && def.modes.includes(asMode)) mode = asMode;
      else problem = { code: "mode-not-allowed", detail: { mode: sw.mode, modes: def.modes } };
    }
    const device = def.device ?? asInput ?? "pad";
    if (def.device && asInput && asInput !== def.device) notes.push(`${def.id} plays with ${def.device} alone; m1-input ${asInput} is left unused`);
    const windowCheck = def.window ?? (mode === "measure" ? "start" : "none");
    return { mode, device, tier, firstPlayFlow: !!def.firstPlayFlow, windowCheck, problem, notes };
  }

  // ../probe/src/window.ts
  function windowFacts() {
    return { inner: [window.innerWidth, window.innerHeight], dpr: window.devicePixelRatio };
  }
  function rafRate(raf, ms = WINDOW_RAF_MS) {
    return new Promise((resolve) => {
      let first = null;
      let last = 0;
      let count = 0;
      const guard = setTimeout(() => finish(), ms * 3 + 1e3);
      const finish = () => {
        clearTimeout(guard);
        const span = first === null ? 0 : last - first;
        resolve({ hz: span > 0 && count > 1 ? round3((count - 1) * 1e3 / span) : null, frames: count, ms: round3(span) });
      };
      const tick = (ts) => {
        if (first === null) first = ts;
        last = ts;
        count++;
        if (ts - first >= ms) finish();
        else raf(tick);
      };
      raf(tick);
    });
  }
  function windowVoid(kit, facts, hz, expectHz) {
    const want = kit.window;
    if (facts.inner[0] !== want.w || facts.inner[1] !== want.h) return { code: "window-size", detail: { inner: facts.inner, want: [want.w, want.h] } };
    if (facts.dpr !== want.dpr) return { code: "window-dpr", detail: { dpr: facts.dpr, want: want.dpr } };
    if (hz === null || Math.abs(hz - expectHz) > expectHz * WINDOW_RAF_TOLERANCE) {
      return { code: "window-raf", detail: { raf_hz: hz, want: expectHz, tolerance: WINDOW_RAF_TOLERANCE } };
    }
    return null;
  }

  // ../probe/src/index.ts
  var w = window;
  var wallNow3 = () => round3(performance.timeOrigin + nowMs());
  function notGolden() {
    return Promise.reject(new Error("__m1probe.golden() is for ?route=golden only"));
  }
  function driverCall(msg) {
    const f = w.__m1driver;
    if (typeof f !== "function") return Promise.resolve(void 0);
    let out;
    try {
      out = f(msg);
    } catch (err) {
      return Promise.reject(err);
    }
    return within(Promise.resolve(out), DRIVER_WAIT_MS, void 0);
  }
  function start() {
    const sw = parseSwitches(location.search);
    if (!sw.route) {
      let drawnCount = 0;
      w.__m1probe = Object.freeze({
        version: PROBE_VERSION,
        drawn() {
          drawnCount++;
        },
        golden: notGolden,
        goldenDone() {
        },
        get count() {
          return drawnCount;
        }
      });
      return;
    }
    void run(sw);
  }
  async function run(sw) {
    const route = sw.route;
    const def = findSequence(route);
    const plan = resolveRun(sw, def);
    const { load } = countLoad(sw.run);
    const position = readPosition(sw.run);
    const nav = navType();
    const hasDriver = typeof w.__m1driver === "function";
    const ua = navigator.userAgent;
    const chrome = /\bChrome\/\d/.test(ua) && !/\bEdg\//.test(ua);
    const driver = hasDriver ? driverCall : null;
    const poster = new Poster({ run: sw.run, load });
    const logLine = (level, msg) => poster.line("log", { t: round3(nowMs()), level, msg });
    let pagehideAt = null;
    let voided = null;
    const ctl = new Ctl();
    const watchHidden = plan.windowCheck !== "none";
    const page = installPage({
      graphics: (kind, detail) => poster.line("graphics", { t: round3(nowMs()), wall: wallNow3(), kind, detail }),
      log: logLine,
      visibility: (state) => {
        logLine("visibility", { state, t: round3(nowMs()) });
        if (state !== "hidden" || !watchHidden) return;
        setTimeout(() => {
          if (pagehideAt !== null || document.visibilityState !== "hidden" || voided) return;
          voided = { code: "hidden", detail: { t: round3(nowMs()) } };
          ctl.abort();
        }, 0);
      },
      pagehide: (persisted) => {
        pagehideAt = nowMs();
        logLine("pagehide", { persisted, t: round3(nowMs()) });
        try {
          rt.drain();
        } catch {
        }
        poster.pagehide();
      },
      pageshow: () => {
        pagehideAt = null;
        poster.pageshow();
      }
    });
    if (plan.firstPlayFlow) poster.hold();
    const rt = new Runtime({ mode: plan.mode, page, poster, log: logLine });
    const clock = { now: () => rt.clock.now(), sleep: (ms) => rt.clock.sleep(ms) };
    const placeholderKit = { inputs: { keys: {}, pad: {}, touch: [] }, n: {}, anchors: {}, ids: {} };
    const input = new Input(clock, placeholderKit, plan.device, (entry) => poster.line("inputs", entry), () => {
      const list = rt.read?.s?.touch_targets;
      return Array.isArray(list) ? list : [];
    });
    if (plan.device === "pad" && !input.pad.install()) logLine("probe", { kind: "pad-not-installed" });
    const goldenJob = new Latch();
    const goldenDone = new Latch();
    w.__m1probe = Object.freeze({
      version: PROBE_VERSION,
      drawn: () => rt.drawn(),
      golden: route === "golden" ? () => goldenJob.wait() : notGolden,
      goldenDone: (result) => {
        if (route !== "golden") return;
        const copy = plainCopy(result);
        goldenDone.open(copy ?? { format: "m1-golden-result/1", job: null, unserializable: true });
      }
    });
    let envQueued = false;
    let kitRef = null;
    let kitSha = null;
    let earlyHz = null;
    const facts0 = windowFacts();
    const ensureEnv = () => {
      if (envQueued) return;
      envQueued = true;
      const hook = rt.hook;
      let version = null;
      try {
        version = hook ? hook.version : null;
      } catch {
        version = null;
      }
      poster.line("env", {
        ua: cut(ua, 500),
        url: cut(location.href, 2048),
        inner: [window.innerWidth, window.innerHeight],
        dpr: window.devicePixelRatio,
        raf_hz: earlyHz,
        load,
        nav_type: nav,
        visibility: document.visibilityState,
        probe: PROBE_VERSION,
        hook_version: typeof version === "string" ? cut(version, 64) : version === null ? null : cut(String(version), 64),
        kit_sha256: kitSha
      });
    };
    const early = rafRate(page.origRaf).then((r) => {
      earlyHz = r.hz;
      return r;
    });
    const lossKit = {
      run: sw.run,
      route,
      load,
      poster,
      rt,
      page,
      kit: () => kitRef,
      driver,
      chrome,
      ensureEnv,
      log: logLine
    };
    const loadLoss = route === "g6-loss-load" && load === 1 && !position ? armLoadLoss(lossKit, sw.path) : null;
    const hookFound = new Promise((resolve) => {
      const look = () => {
        let h;
        try {
          h = w.__m1;
        } catch {
          h = void 0;
        }
        if (h && typeof h === "object") {
          rt.hook = h;
          resolve({ hook: h, at: round3(nowMs()) });
        } else if (nowMs() >= HOOK_WAIT_MS) resolve({ hook: null, at: null });
        else setTimeout(look, HOOK_POLL_MS);
      };
      look();
    });
    const summary = {
      sequence: route,
      mode: plan.mode,
      device: plan.device,
      tier: plan.tier,
      tier_switch: sw.tier,
      load,
      driver: hasDriver
    };
    const firstPlay = plan.firstPlayFlow ? { ready: null, at: null, fif_at: null } : null;
    let errorCode = null;
    let pausedForWindow = false;
    let hookRef = null;
    try {
      if (plan.problem) failRun(plan.problem.code, plan.problem.detail);
      const sequence = def;
      if (firstPlay) {
        const fif = await waitMark(ctxless(page), "m1:first-interactive-frame", FIRST_FRAME_WAIT_MS);
        firstPlay.fif_at = fif;
        if (fif === null) failRun("no-first-interactive-frame", { waited_ms: FIRST_FRAME_WAIT_MS });
        input.clickAt(window.innerWidth / 2, window.innerHeight / 2, "start", { first_play_flow: true });
        const fp = await waitMark(ctxless(page), "m1:first-play", FIRST_PLAY_WAIT_MS);
        firstPlay.at = fp;
        try {
          firstPlay.ready = plainCopy(rt.hook?.state()?.ready ?? null);
        } catch (err) {
          firstPlay.ready = { error: errText(err) };
        }
        if (fp === null) failRun("no-first-play", { waited_ms: FIRST_PLAY_WAIT_MS });
      }
      const loaded = await fetchKit();
      kitRef = loaded.kit;
      kitSha = loaded.sha256;
      const kit = loaded.kit;
      input.setKit(kit);
      rt.rest = { move_m: need(kit, "g10_move_m"), turn_deg: need(kit, "g10_turn_deg") };
      const files = { bot: null, g14: null, routes: /* @__PURE__ */ new Map() };
      if (routeNumber(route) !== null && !kit.ids.routes.includes(route)) failRun("unknown-sequence", route);
      if (sequence.needs.includes("route")) {
        const ids = routeNumber(route) !== null ? [route] : ["R7-playthrough", "R9-busiest"];
        for (const id of ids) files.routes.set(id, await fetchRoute(id));
      }
      if (sequence.needs.includes("g15")) {
        for (const id of Object.keys(kit.route_files ?? {}).filter((k) => k.startsWith("g15-"))) files.routes.set(id, await fetchRoute(id));
      }
      if (sequence.needs.includes("bot")) files.bot = await fetchBot();
      if (sequence.needs.includes("g14")) files.g14 = await fetchG14();
      const found = await hookFound;
      summary.hook_at_ms = found.at;
      ensureEnv();
      if (!found.hook) failRun("hook", { why: "missing", waited_ms: HOOK_WAIT_MS });
      hookRef = found.hook;
      let version;
      try {
        version = found.hook.version;
      } catch (err) {
        failRun("hook", { why: "version-threw", error: errText(err) });
      }
      if (version !== kit.hook_version) {
        failRun("hook", { why: "version", got: typeof version === "string" ? cut(version, 64) : typeof version, want: kit.hook_version });
      }
      if (plan.mode === "check") rt.captions = makeCaptionSearch(kit, page);
      const ctx = {
        sw,
        route,
        mode: plan.mode,
        device: plan.device,
        tier: plan.tier,
        load,
        navType: nav,
        kit,
        hook: found.hook,
        rt,
        input,
        poster,
        page,
        ctl,
        summary,
        driver,
        log: logLine,
        phase: async (name, edge) => {
          poster.line("phases", { t: round3(nowMs()), name, edge });
          if (driver) {
            try {
              await driver({ type: "phase", name, edge });
            } catch (err) {
              logLine("probe", { kind: "driver-phase", error: errText(err) });
            }
          }
        },
        files,
        position,
        chrome
      };
      const expectHz = sw.hz ?? DEFAULT_HZ;
      if (plan.windowCheck === "load") {
        const e = await early;
        summary.window = { inner: facts0.inner, dpr: facts0.dpr, raf_hz: e.hz, raf_frames: e.frames, expect_hz: expectHz, at: "load" };
        const v2 = windowVoid(kit, facts0, e.hz, expectHz);
        if (v2) voidRun(v2.code, v2.detail);
      } else if (plan.windowCheck === "start") {
        await waitMark(ctx, "m1:first-interactive-frame", READY_WAIT_MS);
        if (document.visibilityState !== "visible") voidRun("hidden", { visibility: document.visibilityState });
        await callHook(ctx, "pause()", () => found.hook?.pause());
        pausedForWindow = true;
        const facts = windowFacts();
        const r = await rafRate(page.origRaf);
        pausedForWindow = false;
        await callHook(ctx, "resume()", () => found.hook?.resume());
        summary.window = { inner: facts.inner, dpr: facts.dpr, raf_hz: r.hz, raf_frames: r.frames, expect_hz: expectHz, at: "start, piece paused" };
        const v2 = windowVoid(kit, facts, r.hz, expectHz);
        if (v2) voidRun(v2.code, v2.detail);
      }
      const extra = { loadLoss, golden: { job: goldenJob, done: goldenDone }, firstPlay };
      if (load > 1) {
        if (position && position.phase === "awaiting-recovery" && position.route === route) {
          await resumeLoss(ctx, position);
          writePosition(sw.run, { ...position, phase: "recovered", recovered_load: load });
        } else failRun("page-reloaded", { load, position: position ? position.phase ?? null : null });
      } else {
        await sequence.run(ctx, extra);
        if (loadLoss || route.startsWith("g6-loss-")) {
          const pos = readPosition(sw.run);
          if (pos && pos.phase === "awaiting-recovery") writePosition(sw.run, { ...pos, phase: "recovered", recovered_load: load });
        }
      }
    } catch (err) {
      if (voided) {
      } else if (err instanceof SeqError) {
        if (err.kind === "void") voided = { code: err.code, detail: err.detail };
        else {
          errorCode = err.code;
          summary.error_detail = err.detail ?? null;
        }
      } else if (err instanceof Aborted) {
        errorCode = "aborted";
      } else {
        errorCode = "probe-threw";
        summary.error_detail = errText(err);
      }
    }
    ctl.abort();
    try {
      input.releaseAll();
    } catch {
    }
    rt.clock = new RealClock();
    if (pausedForWindow && hookRef) {
      try {
        hookRef.resume();
      } catch {
      }
    }
    ensureEnv();
    if (voided) summary.void_detail = voided.detail;
    summary.counts = { drawn: rt.n, reads: rt.reads, events: rt.eventCount, raf_frames: page.rafFrames, errors: page.errors, csp_violations: page.cspViolations, dialogs: page.dialogs };
    summary.marks = Object.fromEntries([...page.marks.entries()].map(([k, v2]) => [k, round3(v2)]));
    rt.stop();
    poster.line("graphics", { t: round3(nowMs()), wall: wallNow3(), kind: "path", path: page.path() });
    const v = voided;
    const endLine = { ok: !v && !errorCode, void: v ? v.code : null, error: v ? null : errorCode, summary };
    const posted = await poster.end(endLine);
    if (!posted) logLine("probe", { kind: "end-not-posted", dead: poster.dead });
    if (driver) {
      try {
        await driver({ type: "end", ok: endLine.ok, void: endLine.void, error: endLine.error });
      } catch {
      }
    }
  }
  function ctxless(page) {
    return { page };
  }
  start();
})();
