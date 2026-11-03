// The captions (kit/m1-roost.yaml audio.captions.style, BOC-51; kit/harness/DESIGN.md §9.5, gap 56): when a
// caption shows, its style and its box, from the probe's captions stream after every drawn frame of every check
// run. The style's colours, weight, family and alignment come from kit data (caption), its sizes from kit.n. It
// feeds K19 ("each caption shows while its line plays"), so it never ends as needs-lead.

import { parseHex } from '../png.mjs';
import { check, innerSize, judged, kn, guard, missingEvidence, noLead, playing } from '../run-tools.mjs';

export const name = 'captions';
export const feedsItem = true;
export const states = true;
export const wants = (r) => r.job === 'check';

const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const colourCss = (c) => {
  const rgb = parseHex(c);
  return rgb ? `rgb(${rgb.join(', ')})` : squash(c);
};

/** The computed style a caption must have (§9.5): { property: value }. */
export function captionStyle(ctx) {
  const c = ctx.kit.caption ?? {};
  const px = (k) => `${kn(ctx, k)}px`;
  return {
    color: colourCss(c.color ?? '#ffffff'),
    'font-weight': String(c.weight ?? 400),
    'font-size': px('caption_font_px'),
    'line-height': px('caption_line_px'),
    'text-align': String(c.align ?? 'center'),
    'background-color': squash(c.background ?? 'rgba(0, 0, 0, 0.6)'),
    'padding-top': px('caption_pad_y_px'),
    'padding-bottom': px('caption_pad_y_px'),
    'padding-left': px('caption_pad_x_px'),
    'padding-right': px('caption_pad_x_px'),
    'box-shadow': 'none',
    opacity: '1',
  };
}

export async function perRun(run, ctx) {
  const checks = guard('captions', run, () => {
    const want = captionStyle(ctx);
    const family = String(ctx.kit.caption?.family ?? 'system-ui');
    const padX = kn(ctx, 'caption_pad_x_px');
    const maxW = kn(ctx, 'caption_max_w_px');
    const bottom = kn(ctx, 'caption_bottom_px');
    const [iw, ih] = innerSize(run, ctx.kit);
    const plays = playing(run);
    const when = [];
    const style = new Set();
    const box = new Set();
    const count = { when: 0, shown: 0, frames: 0 };
    if (!run.captions.length && run.state.length) when.push('the run has no captions stream');
    for (const c of run.captions) {
      const x = run.byN.get(`${c.load}:${c.n}`);
      if (!x) continue;
      count.frames++;
      const f0 = x.s.frame;
      const now = plays.get(`${x.load}:${f0}`) ?? null;
      const found = (Array.isArray(c.found) ? c.found : []).filter((f) => f && f.visible);
      const text = now ? ctx.kit.lines?.[now.line]?.variants?.[now.variant - 1]?.caption ?? null : null;
      const bad = (msg) => {
        count.when++;
        if (when.length < 12) when.push(msg);
      };
      if (now && text === null) bad(`frame ${f0}: kit data has no caption for ${now.line} variant ${now.variant}`);
      else if (now && (found.length !== 1 || squash(found[0].text) !== squash(text))) bad(`frame ${f0}: ${found.length} caption(s) showing ${found.map((f) => JSON.stringify(squash(f.text).slice(0, 60))).join(', ') || 'nothing'} while ${now.line} variant ${now.variant} plays`);
      if (!now && found.length) bad(`frame ${f0}: a caption shows while no line plays (${JSON.stringify(squash(found[0].text).slice(0, 60))})`);
      if (x.s.line && typeof x.s.line.caption === 'boolean' && x.s.line.caption !== found.length > 0) bad(`frame ${f0}: state().line.caption is ${x.s.line.caption} and ${found.length} caption(s) show`);
      for (const f of found) {
        count.shown++;
        const st = f.style ?? {};
        for (const [k, v] of Object.entries(want)) if (squash(st[k]) !== v) style.add(`${k} is ${String(st[k]).slice(0, 60)}, not ${v}`);
        const first = String(st['font-family'] ?? '').split(',')[0].trim().replace(/["']/g, '');
        if (first !== family) style.add(`font-family starts with ${first || 'nothing'}, not ${family}`);
        for (const side of ['top', 'right', 'bottom', 'left']) if (st[`border-${side}-width`] !== '0px' && st[`border-${side}-style`] !== 'none') style.add(`a ${side} border (${st[`border-${side}-width`]} ${st[`border-${side}-style`]})`);
        for (const corner of ['top-left', 'top-right', 'bottom-right', 'bottom-left']) if (st[`border-${corner}-radius`] !== '0px') style.add(`a ${corner} border radius of ${st[`border-${corner}-radius`]}`);
        if (st['outline-style'] !== 'none' && st['outline-width'] !== '0px') style.add(`an outline (${st['outline-width']} ${st['outline-style']})`);
        if (!(st['animation-name'] === 'none' || st['animation-duration'] === '0s')) style.add(`an animation (${st['animation-name']})`);
        if (!(st['transition-property'] === 'none' || st['transition-duration'] === '0s')) style.add(`a transition (${st['transition-property']} ${st['transition-duration']})`);
        const [rx, ry, rw, rh] = Array.isArray(f.rect) ? f.rect : [NaN, NaN, NaN, NaN];
        if (!f.on_top) box.add('not on top of the canvas');
        const wantW = Math.min(f.text_w + 2 * padX, maxW);
        if (f.lines === 1 && !(Math.abs(rw - wantW) <= 1)) box.add(`${rw} px wide, not its text plus the padding (${wantW.toFixed(1)} px)`);
        if (f.lines > 1 && f.text_w + 2 * padX <= maxW + 1) box.add(`wraps to ${f.lines} lines though its text fits in ${maxW} px`);
        if (rw > maxW + 1) box.add(`${rw} px wide, over ${maxW} px`);
        if (!(Math.abs(rx + rw / 2 - iw / 2) <= 1)) box.add(`its middle is at ${(rx + rw / 2).toFixed(1)} px, not ${iw / 2}`);
        if (!(Math.abs(ry + rh - (ih - bottom)) <= 1)) box.add(`its bottom edge is at ${(ry + rh).toFixed(1)} px, not ${ih - bottom}`);
      }
    }
    return [
      judged('when', run, when, { frames: count.frames, wrong_frames: count.when }),
      judged('style', run, [...style], { shown: count.shown }, want),
      judged('box', run, [...box], { shown: count.shown, inner: [iw, ih] }, { caption_max_w_px: maxW, caption_bottom_px: bottom }),
    ];
  });
  return { checks: checks.map((c) => noLead(c)) };
}

export function judge(ctx, per) {
  const runs = ctx.chosen.filter((r) => wants(r));
  const checks = [];
  if (!runs.length) checks.push(noLead(missingEvidence('captions', 'no check runs, whose captions stream this check reads')));
  for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${r.sequence} ${r.browser}${r.tier !== 'top' ? ` ${r.tier}` : ''}: ${c.id}` });
  return { checks };
}

export { check };
