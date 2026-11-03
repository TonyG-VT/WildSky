// G9-network (kit/m1-roost.yaml gates.list[G9-network]; kit/harness/DESIGN.md §9.3, gap 42). Runs: the
// load-check run's page source (page.html), and the network logs of the warm runs (R7 and the soak) and the
// download runs. The CSP is read from the page as served; every request, console line and proxy line is
// the browser's own record, read as data.

import { readFileSync } from 'node:fs';
import { runOrigin } from '../inputs.mjs';
import { FAIL, LEAD, PASS, check, guard, judged, missingEvidence } from '../run-tools.mjs';
import { pick } from '../select.mjs';

export const number = 9;
export const states = false;
export const wants = (r) => r.job === 'load-check' || r.job === 'download' || (r.job === 'warm' && (r.browser === 'chrome' || r.browser === 'safari'));

// The directives G9 names (gates.list[G9-network].check), and the sources every fetch directive may allow.
export const NAMED = ['connect-src', 'img-src', 'media-src', 'font-src', 'worker-src', 'script-src'];
const ALLOWED = new Set(["'self'", 'blob:', 'data:']);
const KEYWORDS = new Set(["'unsafe-inline'", "'unsafe-eval'", "'wasm-unsafe-eval'"]);
const NARROWER = new Set(["'none'"]);

/** The team report's CSP exceptions (build.csp_exceptions): keywords, each a string or { keyword | source, directive? }. */
export function exceptionsOf(team) {
  const list = Array.isArray(team?.build?.csp_exceptions) ? team.build.csp_exceptions : [];
  return list
    .map((x) => {
      if (typeof x === 'string') return { keyword: x, directive: null };
      if (x && typeof x === 'object') return { keyword: String(x.keyword ?? x.source ?? ''), directive: x.directive ? String(x.directive) : null };
      return null;
    })
    .filter((x) => x && x.keyword)
    .map((x) => ({ ...x, keyword: `'${x.keyword.replace(/^'+|'+$/g, '')}'` }));
}

/** The head's elements in order, and the CSP meta tag's content (entities decoded), from page source. */
export function readCsp(html) {
  const head = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? null;
  if (head === null) return { head: null, els: [], csp: null };
  const els = [...head.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g)].map((m) => ({ tag: m[1].toLowerCase(), attrs: m[2] }));
  const isCsp = (e) => e.tag === 'meta' && /http-equiv\s*=\s*["']?content-security-policy["'\s/>]/i.test(`${e.attrs} `);
  const meta = els.find(isCsp) ?? null;
  const m = meta ? /content\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(meta.attrs) : null;
  const csp = m ? (m[1] ?? m[2] ?? m[3]).replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&') : null;
  return { head, els, csp, isCsp };
}

export function parseCsp(csp) {
  const dirs = new Map();
  for (const part of String(csp).split(';').map((x) => x.trim()).filter(Boolean)) {
    const [name, ...src] = part.split(/\s+/);
    const key = name.toLowerCase();
    if (!dirs.has(key)) dirs.set(key, src);
  }
  return dirs;
}

/** The CSP checks on page source (§9.3 G9's first four checks). Gives fails[], and the CSP. */
export function cspFails(html, team) {
  const fails = [];
  const { head, els, csp, isCsp } = readCsp(html);
  if (head === null) return { fails: ['the page has no head'], csp: null };
  const isCharset = (e) => e.tag === 'meta' && /\bcharset\s*=/i.test(e.attrs);
  const first = els.find((e) => !isCharset(e));
  if (!first || !isCsp(first)) fails.push(`the first element of the head after any meta charset is <${first?.tag ?? 'nothing'}>, not the CSP meta tag`);
  if (!csp) return { fails: [...fails, 'no CSP meta tag'], csp: null };
  const dirs = parseCsp(csp);
  const def = dirs.get('default-src');
  if (!def || def.join(' ') !== "'self' blob: data:") fails.push(`default-src is ${def ? def.join(' ') : 'missing'}, not 'self' blob: data:`);
  const exc = exceptionsOf(team);
  for (const [name, src] of dirs) {
    for (const s of src) {
      if (ALLOWED.has(s) || NARROWER.has(s)) continue;
      if (KEYWORDS.has(s)) {
        if (!exc.some((x) => x.keyword === s && (!x.directive || x.directive === name))) fails.push(`${name} allows ${s}, which the team report doesn't name (build.csp_exceptions)`);
        continue;
      }
      fails.push(`${name} allows ${s}, beyond the page's own origin, blob: and data:`);
    }
  }
  return { fails, csp, directives: Object.fromEntries(dirs) };
}

const BLOCKED = /Content[- ]Security[- ]Policy|Refused to|ERR_BLOCKED|net::ERR_BLOCKED|blocked by/i;

/** The network checks on one run's own records (§9.3 G9's last check). */
function networkFails(run) {
  const fails = [];
  const origin = runOrigin(run);
  const other = [];
  const hosts = new Set();
  for (const r of run.network ?? []) {
    if (!r || r.harness) continue;
    if (r.origin && origin && r.origin !== origin && !/^(data|blob):/.test(String(r.url ?? ''))) {
      other.push(r.url ?? r.origin);
      try {
        hosts.add(new URL(r.url).host);
      } catch {
        /* not a URL */
      }
    }
    if (r.blocked_reason) fails.push(`a blocked request (${r.blocked_reason}): ${String(r.url ?? '').slice(0, 200)}`);
  }
  if (other.length) fails.push(`${other.length} request(s) to other origins, first ${String(other[0]).slice(0, 200)}`);
  const csp = (run.log ?? []).filter((l) => l.level === 'csp');
  if (csp.length) fails.push(`${csp.length} CSP violation(s) the probe saw, first ${JSON.stringify(csp[0].msg ?? csp[0]).slice(0, 200)}`);
  if ((run.summary?.counts?.csp_violations ?? 0) > csp.length) fails.push(`${run.summary.counts.csp_violations} CSP violation(s) counted by the probe`);
  const refused = (run.console ?? []).filter((l) => BLOCKED.test(String(l.text ?? '')));
  if (refused.length) fails.push(`blocked loads in the console, first ${String(refused[0].text).slice(0, 200)}`);
  const otherOrigins = run.files.download?.other_origins;
  if (Array.isArray(otherOrigins) && otherOrigins.length) fails.push(`download.json lists other origins: ${otherOrigins.slice(0, 5).join(', ')}`);
  // The browser makes requests of its own through the guard proxy (Server unit, Found while testing); only
  // a denied line for a host the page itself asked for counts as the build's.
  const denied = (run.proxy ?? []).filter((l) => l.allowed === false && l.target);
  const theirs = denied.filter((l) => hosts.has(String(l.target)) || hosts.has(String(l.target).replace(/:443$/, '')));
  if (theirs.length) fails.push(`${theirs.length} request(s) the guard proxy refused for hosts the page asked for, first ${theirs[0].target}`);
  return { fails, browserOwn: [...new Set(denied.filter((l) => !theirs.includes(l)).map((l) => String(l.target)))].slice(0, 20) };
}

export async function perRun(run, ctx) {
  const checks = [];
  if (run.job === 'load-check') {
    checks.push(
      ...guard('csp', run, () => {
        if (!run.files.pageHtml) return check('csp', run, FAIL, {}, null, 'the load-check run saved no page.html');
        const r = cspFails(readFileSync(run.files.pageHtml, 'utf8'), ctx.team);
        return judged('csp', run, r.fails, { csp: r.csp, exceptions: exceptionsOf(ctx.team).map((x) => x.keyword) }, { 'default-src': "'self' blob: data:", named: NAMED });
      }),
    );
  }
  checks.push(
    ...guard('network', run, () => {
      if (!run.network && run.browser === 'safari') {
        // Safari has no DevTools connection here: the probe's CSP listener is the record (gap 42)
        const n = (run.log ?? []).filter((l) => l.level === 'csp').length + 0;
        return judged('network', run, n ? [`${n} CSP violation(s) the probe saw`] : [], { source: 'the probe\'s CSP listener (Safari)' });
      }
      if (!run.network) return check('network', run, LEAD, {}, null, 'the run has no network.ndjson, so its requests can\'t be read');
      const r = networkFails(run);
      return judged('network', run, r.fails, { requests: run.network.length, browser_own_denied: r.browserOwn });
    }),
  );
  return { checks };
}

export function judge(ctx, per) {
  const checks = [];
  const lc = pick(ctx.chosen, { job: 'load-check' });
  if (!lc.length) checks.push(missingEvidence('load-check: CSP', 'no load-check run, whose page.html holds the page source (m1 run load-check)'));
  const need = [
    { job: 'load-check', label: 'load-check' },
    { job: 'warm', browser: 'chrome', label: 'warm in Chrome' },
    { job: 'download', label: 'download' },
  ];
  for (const n of need) {
    const runs = pick(ctx.chosen, { job: n.job, browser: n.browser });
    if (!runs.length && n.job !== 'load-check') checks.push(missingEvidence(`${n.label}: network`, `no ${n.label} run, whose network log G9 reads`));
  }
  for (const r of ctx.chosen.filter((x) => wants(x))) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${r.job} ${r.browser}${r.speed ? ` ${r.speed}` : ''}${r.rep ? ` #${r.rep}` : ''}: ${c.id}` });
  return { checks };
}

export { PASS };
