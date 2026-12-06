// The hosts a guard-proxy line names, and which of them are Chrome's own (kit/harness/DESIGN.md §6.5, §9.3 G9;
// review finding, 2026-11-05). Shared by G9-network and the builder check, so both count a refused connection the
// same way: the build's, unless its target is one of Chrome's own background hosts (driver/defaults.mjs
// CHROME_OWN_HOSTS) that no page request or socket asked for.
import { CHROME_OWN_HOSTS } from '../driver/defaults.mjs';
import { cut } from './util.mjs';

const DEFAULT_PORT = { 'http:': 80, 'ws:': 80, 'https:': 443, 'wss:': 443 };

/**
 * host:port of a proxy line's target or of a URL: a CONNECT target already is one; a plain proxied request's
 * absolute URL (Chromium's component updater asks for http://update.googleapis.com/... that way) and a page's
 * URL are cut to their host and port, so no path or query is kept. Anything else is cut to 200 characters.
 */
export function hostPort(target) {
  const t = String(target ?? '');
  if (/^[A-Za-z0-9.[\]:-]+:\d{1,5}$/.test(t)) return t;
  try {
    const u = new URL(t);
    const port = u.port || DEFAULT_PORT[u.protocol];
    return port ? `${u.hostname}:${port}` : cut(t, 200);
  } catch {
    return cut(t, 200);
  }
}

/** Whether a refused target is one of Chrome's own background hosts. */
export const chromeOwnTarget = (target) => CHROME_OWN_HOSTS.hosts.includes(hostPort(target));
