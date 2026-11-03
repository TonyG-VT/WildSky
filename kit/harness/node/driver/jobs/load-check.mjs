// m1 run load-check (kit/harness/DESIGN.md §5.7, §9.3 G9, G11 and the first-play check): headed Chrome,
// unthrottled, the same flow as download (start at the first interactive frame, first play, the post walk).
// The driver keeps what the gates read from it:
//   page.html            the page source as the browser received it (G9: the CSP meta tag first in the head)
//   page.json            the title, the page's visible text and the words in its attributes, at the end (G11)
//   screens/<nnnnn>.png  a screencast of the whole run (Page.startScreencast, PNG, at the window's CSS size)
//   screens/index.ndjson { file, wall_ms, page_ms } per frame, page_ms from the document's timeOrigin (G11:
//                        every frame before the first interactive frame is start_background; the 30 m rule
//                        needs the lead, from these frames and the network log)
// and network.ndjson, as every Chrome run.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { win } from '../kit.mjs';
import { withRetries } from './session.mjs';
import { ndjsonSink, cut } from '../../lib/util.mjs';

export async function startScreencast(r) {
  const dir = join(r.dir, 'screens');
  mkdirSync(dir, { recursive: true });
  const cdp = await r.handle.context.newCDPSession(r.page);
  const w = win(r.kit);
  const rows = [];
  let k = 0;
  cdp.on('Page.screencastFrame', (f) => {
    const n = ++k;
    const file = `${String(n).padStart(5, '0')}.png`;
    try { writeFileSync(join(dir, file), Buffer.from(f.data, 'base64')); } catch { /* disk */ }
    rows.push({ file: `screens/${file}`, wall_ms: f.metadata && typeof f.metadata.timestamp === 'number' ? Math.round(f.metadata.timestamp * 1e6) / 1e3 : null, size: [f.metadata?.deviceWidth ?? null, f.metadata?.deviceHeight ?? null] });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.enable');
  await cdp.send('Page.startScreencast', { format: 'png', maxWidth: w.w, maxHeight: w.h, everyNthFrame: 1 });
  return {
    async stop(timeOrigin) {
      try { await cdp.send('Page.stopScreencast'); } catch { /* the page is gone */ }
      await cdp.detach().catch(() => {});
      const sink = ndjsonSink(join(dir, 'index.ndjson'));
      for (const row of rows) sink({ ...row, page_ms: row.wall_ms != null && timeOrigin != null ? Math.round((row.wall_ms - timeOrigin) * 1000) / 1000 : null });
      await sink.close();
      return { frames: rows.length };
    },
  };
}

export async function pageFacts(page) {
  return page.evaluate(() => ({
    url: location.href,
    title: document.title,
    text: document.body ? document.body.innerText : '',
    attrs: [...document.querySelectorAll('[title],[alt],[aria-label],[placeholder]')].flatMap((el) => ['title', 'alt', 'aria-label', 'placeholder'].map((a) => el.getAttribute(a)).filter(Boolean)).slice(0, 200),
    time_origin: performance.timeOrigin,
    now_ms: performance.now(),
  }));
}

export async function loadCheckJob(env, o) {
  const res = await withRetries(env, {
    job: 'load-check', seq: 'load-check', tier: o.tier ?? 'top', browser: o.browser ?? 'chrome', noMemory: true, round: o.round ?? null, rerun_of: o.rerun_of ?? null,
    hooks: {
      async beforeGoto(r) { r.cast = await startScreencast(r); },
      async afterEnd(r) {
        let facts = null;
        try { facts = await pageFacts(r.page); } catch (err) { r.notes.push(`page facts: ${cut(String(err.message || err), 200)}`); }
        if (facts) {
          writeFileSync(join(r.dir, 'page.json'), JSON.stringify({ format: 'm1-page/1', run: r.id, at: 'end', ...facts, text: cut(facts.text, 65536), attrs: facts.attrs.map((a) => cut(a, 500)) }, null, 2) + '\n');
          r.files.page = 'page.json';
        }
        r.castInfo = await r.cast.stop(facts ? facts.time_origin : r.timeOrigin);
        r.files.screens = 'screens/index.ndjson';
        if (r.gotoResponse) {
          try {
            writeFileSync(join(r.dir, 'page.html'), await r.gotoResponse.body());
            r.files.page_source = 'page.html';
          } catch (err) { r.notes.push(`page source: ${cut(String(err.message || err), 200)}`); }
        }
      },
      async files(r) {
        if (r.cast && !r.castInfo) r.castInfo = await r.cast.stop(r.timeOrigin);
        r.run.json.screencast = r.castInfo ?? null;
      },
    },
  });
  return { runs: res.runs, void: res.void };
}
