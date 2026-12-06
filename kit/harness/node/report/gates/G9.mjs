// G9-network (kit/m1-roost.yaml gates.list[G9-network]; kit/harness/DESIGN.md §9.3, gap 42). Runs: the
// load-check run's page source (page.html), and the network logs of the warm runs (R7 and the soak) and the
// download runs. The CSP is read from the page as served; every request, console line and proxy line is
// the browser's own record, read as data.
//
// The policy is read the way the browser reads it (review finding, 2026-11-05): page.html parsed by an HTML5 parser
// (parse5), so an implied head, a comment or a character reference reads as the browser reads it, and only the
// attribute named content counts; the policy parsed as CSP Level 3 does (directive names and keyword and scheme
// sources compared in lower case, the first of a repeated directive kept). Each source of a fetch directive,
// default-src's among them, is judged on its own (gap 42, settled by 1.0.0's G9: "No directive names another
// site; hash and nonce sources and narrower directives (default-src 'none', say) name none, so they are
// allowed"): 'self', blob:, data:, 'none', hash and nonce sources and the page's own origin pass; 'unsafe-inline',
// 'unsafe-eval' and 'wasm-unsafe-eval' pass where the team report names them (build.csp_exceptions); a host
// other than the page's own, *, any other scheme and 'strict-dynamic' (which lets a trusted script load others
// from any site) fail; any other keyword names no site and passes. A missing default-src fails, since the fetch
// directives it would cover then allow every site. Any other directive fails only a value that names another site.
// The network check counts every connection the guard proxy refused as the build's unless its
// target is one of Chrome's own background hosts (driver/defaults.mjs CHROME_OWN_HOSTS), so a preconnect or a
// WebSocket that leaves no request in the DevTools log still fails; WebSocket rows compare ws: and wss: as http: and
// https:. A /m1-kit/ file the build loads itself (network.mjs kit_borrowed) needs the lead.

import { readFileSync } from 'node:fs';
import { parse as parseHtml } from 'parse5';
import { CHROME_OWN_HOSTS } from '../../driver/defaults.mjs';
import { chromeOwnTarget, hostPort } from '../../lib/hosts.mjs';
import { runOrigin } from '../inputs.mjs';
import { FAIL, LEAD, PASS, check, guard, judged, missingEvidence } from '../run-tools.mjs';
import { pick } from '../select.mjs';

export const number = 9;
export const states = false;
export const wants = (r) => r.job === 'load-check' || r.job === 'download' || (r.job === 'warm' && (r.browser === 'chrome' || r.browser === 'safari'));

// The directives G9 names (gates.list[G9-network].check), and the sources every fetch directive may allow.
export const NAMED = ['connect-src', 'img-src', 'media-src', 'font-src', 'worker-src', 'script-src'];
// CSP Level 3's fetch directives (and the old prefetch-src): the source rule applies to these
export const FETCH = ['child-src', 'connect-src', 'default-src', 'font-src', 'frame-src', 'img-src', 'manifest-src', 'media-src', 'object-src', 'script-src', 'script-src-elem', 'script-src-attr', 'style-src', 'style-src-elem', 'style-src-attr', 'worker-src', 'prefetch-src'];
// directives whose values are tokens, never sources or URLs: they can't name a site
const TOKENS = new Set(['sandbox', 'trusted-types', 'require-trusted-types-for', 'report-to', 'webrtc', 'upgrade-insecure-requests', 'block-all-mixed-content', 'plugin-types']);
const ALLOWED = new Set(["'self'", 'blob:', 'data:']);
const KEYWORDS = new Set(["'unsafe-inline'", "'unsafe-eval'", "'wasm-unsafe-eval'"]);
const NARROWER = new Set(["'none'"]);
// CSP Level 3's hash-source and nonce-source: they name no site (gates.list[G9-network].check)
const HASH_OR_NONCE = /^'(sha256|sha384|sha512|nonce)-[^']*'$/i;

/** The team report's CSP exceptions (build.csp_exceptions): keywords, each a string or { keyword | source, directive? }. */
export function exceptionsOf(team) {
  const list = Array.isArray(team?.build?.csp_exceptions) ? team.build.csp_exceptions : [];
  return list
    .map((x) => {
      if (typeof x === 'string') return { keyword: x, directive: null };
      if (x && typeof x === 'object') return { keyword: String(x.keyword ?? x.source ?? ''), directive: x.directive ? String(x.directive).toLowerCase() : null };
      return null;
    })
    .filter((x) => x && x.keyword)
    .map((x) => ({ ...x, keyword: `'${x.keyword.replace(/^'+|'+$/g, '').toLowerCase()}'` }));
}

const attrsOf = (el) => Object.fromEntries((el.attrs ?? []).map((a) => [a.name, a.value]));

/**
 * The head's element children in order, and the CSP meta tags' policies, from page source, read by an HTML5 parser:
 * { head, els: [{ tag, attrs }], csp (the first CSP meta's content), policies (every CSP meta's), isCsp }.
 */
export function readCsp(html) {
  const doc = parseHtml(String(html ?? ''));
  const htmlEl = (doc.childNodes ?? []).find((n) => n.nodeName === 'html');
  const head = (htmlEl?.childNodes ?? []).find((n) => n.nodeName === 'head') ?? null;
  const isCsp = (e) => e.tag === 'meta' && String(e.attrs['http-equiv'] ?? '').trim().toLowerCase() === 'content-security-policy';
  if (!head) return { head: null, els: [], csp: null, policies: [], isCsp };
  const els = (head.childNodes ?? []).filter((n) => n.tagName).map((n) => ({ tag: n.tagName.toLowerCase(), attrs: attrsOf(n) }));
  const metas = els.filter(isCsp).filter((e) => typeof e.attrs.content === 'string');
  return { head: true, els, csp: metas[0]?.attrs.content ?? null, policies: metas.map((e) => e.attrs.content), isCsp };
}

/** A policy parsed as CSP Level 3 does: Map(directive name in lower case → [sources]), the first of a repeat kept. */
export function parseCsp(csp) {
  const dirs = new Map();
  for (const part of String(csp).split(';').map((x) => x.trim()).filter(Boolean)) {
    const [name, ...src] = part.split(/[\t\n\f\r ]+/);
    const key = name.toLowerCase();
    if (!dirs.has(key)) dirs.set(key, src);
  }
  return dirs;
}

// A source compared as CSP compares it: keywords and schemes in lower case, hosts in lower case too.
const norm = (s) => (/^'[^']*'$/.test(s) && !/^'(sha256|sha384|sha512|nonce)-/i.test(s) ? s.toLowerCase() : /^[a-z][a-z0-9+.-]*:$/i.test(s) ? s.toLowerCase() : s);

/** Whether a source expression or URL names another site than origin (null origin: any absolute URL names one). */
export function namesSite(src, origin = null) {
  const s = String(src);
  if (/^'.*'$/.test(s)) return false;
  if (s === '*') return true;
  if (/^[a-z][a-z0-9+.-]*:$/i.test(s)) return !['blob:', 'data:'].includes(s.toLowerCase());
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || s.startsWith('//')) {
    try {
      const u = new URL(s.startsWith('//') ? `https:${s}` : s);
      return !(origin && u.origin === origin);
    } catch {
      return true;
    }
  }
  if (s.startsWith('/') || s.startsWith('.')) return false;
  // a host source: example.com, *.example.com, localhost:9440, an IP address
  return /[.:*]/.test(s) || /^localhost$/i.test(s);
}

/** Whether a host source or URL is the page's own origin (a host source with no scheme takes the page's, as CSP reads it). */
export function ownOrigin(src, origin) {
  if (!origin) return false;
  const s = String(src);
  if (s.includes('*') || /^'.*'$/.test(s) || /^[a-z][a-z0-9+.-]*:$/i.test(s)) return false;
  try {
    const page = new URL(origin);
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `${page.protocol}//${s}`);
    return u.origin === page.origin;
  } catch {
    return false;
  }
}

/**
 * Why one source of a fetch directive fails G9, or null when it passes (gap 42, settled by 1.0.0's G9): the spec's
 * own sources and 'none', hash and nonce sources, the page's own origin, the unsafe keywords the team report names,
 * and keywords that name no site pass; another host, *, another scheme and 'strict-dynamic' fail.
 */
export function sourceFails(name, s0, named, origin = null) {
  const s = norm(s0);
  if (ALLOWED.has(s) || NARROWER.has(s) || HASH_OR_NONCE.test(s)) return null;
  if (KEYWORDS.has(s)) return named(s, name) ? null : `${name} allows ${s0}, which the team report doesn't name (build.csp_exceptions)`;
  if (s === "'strict-dynamic'") return `${name} allows ${s0}, which lets a script it trusts load others from any site, beyond the page's own origin, blob: and data:`;
  if (/^'.*'$/.test(s)) return null;
  if (ownOrigin(s0, origin)) return null;
  return `${name} allows ${s0}, beyond the page's own origin, blob: and data:`;
}

/** The CSP checks on page source (§9.3 G9's first four checks). Gives fails[], and the CSP. origin: the page's. */
export function cspFails(html, team, { origin = null } = {}) {
  const fails = [];
  const { head, els, csp, policies, isCsp } = readCsp(html);
  if (head === null) return { fails: ['the page has no head'], csp: null };
  const isCharset = (e) => e.tag === 'meta' && 'charset' in e.attrs;
  const first = els.find((e) => !isCharset(e));
  if (!first || !isCsp(first) || typeof first.attrs.content !== 'string') fails.push(`the first element of the head after any meta charset is <${first?.tag ?? 'nothing'}>, not the CSP meta tag`);
  if (!csp) return { fails: [...fails, 'no CSP meta tag'], csp: null };
  const dirs = parseCsp(csp);
  const exc = exceptionsOf(team);
  const named = (kw, dir) => exc.some((x) => x.keyword === kw && (!x.directive || x.directive === dir));
  // default-src must be there (without it, every fetch directive the page doesn't set allows every site); its
  // sources are judged one by one, as every fetch directive's are, so a narrower one ('self' alone, 'none', or no
  // source at all, which CSP reads as 'none') passes
  if (!dirs.has('default-src')) fails.push("default-src is missing, so every fetch directive the policy doesn't set allows every site, not only 'self' blob: data:");
  for (const [name, src] of dirs) {
    if (FETCH.includes(name)) {
      for (const s0 of src) {
        const why = sourceFails(name, s0, named, origin);
        if (why) fails.push(why);
      }
    } else if (!TOKENS.has(name)) {
      for (const s0 of src) if (namesSite(s0, origin)) fails.push(`${name} names another site: ${s0}`);
    }
  }
  // a later CSP meta can only narrow the policy, but it may still name no other site
  for (const p of policies.slice(1)) {
    for (const [name, src] of parseCsp(p)) if (!TOKENS.has(name)) for (const s0 of src) if (namesSite(s0, origin)) fails.push(`a later CSP meta tag's ${name} names another site: ${s0}`);
  }
  return { fails, csp, directives: Object.fromEntries(dirs) };
}

// A blocked attempt in the browser's own console. Chrome's notice that a directive "is ignored when delivered via a
// <meta> element" is no blocked load (review finding, 2026-11-05); a refused proxy tunnel is one.
const BLOCKED = /Refused to|ERR_BLOCKED|blocked by|has been blocked|ERR_TUNNEL_CONNECTION_FAILED|tunnel via proxy server failed|violates the following Content[- ]Security[- ]Policy/i;
const NOT_BLOCKED = /is ignored when delivered via a <meta> element/i;
export const blockedLine = (text) => BLOCKED.test(String(text ?? '')) && !NOT_BLOCKED.test(String(text ?? ''));

/** Whether a refused proxy target is one of Chrome's own background hosts (driver/defaults.mjs; lib/hosts.mjs). */
export const chromeOwnHost = (target) => chromeOwnTarget(target);

/** The network checks on one run's own records (§9.3 G9's last check). */
function networkFails(run) {
  const fails = [];
  const origin = runOrigin(run);
  const other = [];
  const hosts = new Set();
  for (const r of run.network ?? []) {
    if (!r || r.harness) continue;
    if (r.origin && origin && r.origin !== origin && !/^(data|blob):/.test(String(r.url ?? ''))) {
      other.push(`${r.type === 'WebSocket' ? 'WebSocket ' : ''}${r.url ?? r.origin}`);
      hosts.add(hostPort(r.url));
    }
    if (r.blocked_reason) fails.push(`a blocked request (${r.blocked_reason}): ${String(r.url ?? '').slice(0, 200)}`);
  }
  if (other.length) fails.push(`${other.length} request(s) to other origins, first ${String(other[0]).slice(0, 200)}`);
  const csp = (run.log ?? []).filter((l) => l.level === 'csp');
  if (csp.length) fails.push(`${csp.length} CSP violation(s) the probe saw, first ${JSON.stringify(csp[0].msg ?? csp[0]).slice(0, 200)}`);
  if ((run.summary?.counts?.csp_violations ?? 0) > csp.length) fails.push(`${run.summary.counts.csp_violations} CSP violation(s) counted by the probe`);
  const refused = (run.console ?? []).filter((l) => blockedLine(l.text));
  if (refused.length) fails.push(`blocked loads in the console, first ${String(refused[0].text).slice(0, 200)}`);
  const otherOrigins = run.files.download?.other_origins;
  if (Array.isArray(otherOrigins) && otherOrigins.length) fails.push(`download.json lists other origins: ${otherOrigins.slice(0, 5).map((x) => (typeof x === 'string' ? x : x?.url)).join(', ')}`);
  // Every connection the guard proxy refused is the build's, unless its target is one of Chrome's own background
  // hosts that the page didn't ask for (a preconnect or a WebSocket can leave no request in the DevTools log)
  // (a target is compared as host:port, so a plain proxied request's URL counts as its host)
  const denied = (run.proxy ?? []).filter((l) => l.allowed === false && l.target);
  const theirs = denied.filter((l) => hosts.has(hostPort(l.target)) || !chromeOwnHost(l.target));
  if (theirs.length) fails.push(`${theirs.length} connection(s) the guard proxy refused that aren't Chrome's own (driver/defaults.mjs CHROME_OWN_HOSTS), first ${hostPort(theirs[0].target)}`);
  return { fails, browserOwn: [...new Set(denied.filter((l) => !theirs.includes(l)).map((l) => hostPort(l.target)))].slice(0, 20) };
}

export async function perRun(run, ctx) {
  const checks = [];
  if (run.job === 'load-check') {
    checks.push(
      ...guard('csp', run, () => {
        if (!run.files.pageHtml) return check('csp', run, FAIL, {}, null, 'the load-check run saved no page.html');
        const r = cspFails(readFileSync(run.files.pageHtml, 'utf8'), ctx.team, { origin: runOrigin(run) });
        return judged('csp', run, r.fails, { csp: r.csp, exceptions: exceptionsOf(ctx.team).map((x) => x.keyword) }, { 'fetch directives': "'self' blob: data:, 'none', hash and nonce sources, and the keywords the team report names", named: NAMED });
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
      return judged('network', run, r.fails, { requests: run.network.length, browser_own_denied: r.browserOwn }, { chrome_own_hosts: CHROME_OWN_HOSTS.hosts });
    }),
  );
  // a /m1-kit/ file the build loads itself (network.mjs kit_borrowed): the harness serves it only for the probe, and
  // a shipped build would break without it (DESIGN.md gap 64)
  if (Array.isArray(run.network)) {
    const borrowed = [...new Set(run.network.filter((x) => x && x.kit_borrowed).map((x) => String(x.path ?? '').slice(0, 200)))];
    if (borrowed.length) checks.push(check('harness files', run, LEAD, { kit_borrowed: borrowed.slice(0, 20) }, null, `the build loads ${borrowed.slice(0, 5).join(', ')} from the harness's /m1-kit/, which only the probe uses: bundle your own copy (test_hook.probe, measurement.server; DESIGN.md gap 64). They are counted as the build's bytes`));
  }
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
