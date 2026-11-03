// The servers a driver command starts (kit/harness/DESIGN.md §6): the build server for each build, the tabs
// server, and, for each run, a guard proxy of its own that allows only that run's build origin and the tabs
// origin and logs into the run's folder (proxy.ndjson). The build server logs into each run's folder by
// itself (server.ndjson, §6.1). Everything is closed in finally by whoever opened it.
import { join } from 'node:path';
import { startBuildServer } from '../server/build-server.mjs';
import { startTabsServer } from '../server/tabs-server.mjs';
import { startGuardProxy } from '../server/proxy.mjs';

export async function startBuild({ name, staged, port, certDir, kitDataPath, plain = false, logDir }) {
  return startBuildServer({ name, staged, port, certDir, kitDataPath, plain, log: logDir ? join(logDir, `server-${name}-${port}.ndjson`) : null });
}

export async function startTabs({ port, certDir, logDir }) {
  return startTabsServer({ port, certDir, log: logDir ? join(logDir, `tabs-${port}.ndjson`) : null });
}

// A run's own proxy: allows the build origin and, when tabs are open, the tabs origin.
export async function startRunProxy({ port, buildPort, tabsPort = null, dir }) {
  const allow = [`localhost:${buildPort}`];
  if (tabsPort) allow.push(`127.0.0.1:${tabsPort}`);
  const proxy = await startGuardProxy({ port, allow, log: join(dir, 'proxy.ndjson') });
  return proxy;
}
