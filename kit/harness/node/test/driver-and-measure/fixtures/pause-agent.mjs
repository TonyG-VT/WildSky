// A stub agent for the pause proof (kit/harness/DESIGN.md §7.10; kit/m1-roost.yaml proofs_before_1_0_0), run
// by pause.browser.test.mjs as a process of its own:
//   node pause-agent.mjs OUT ENGINE SOCKET HEARTBEAT [APP]
// It starts a browser through Playwright (ENGINE chrome or webkit) with a page that keeps working, a server in
// a process group of its own (on the Unix socket SOCKET, so it takes no port), and, with APP, an app's program
// directly (Blender in the background with factory settings, busy in Python, which writes OUT.app when its
// loop starts). It writes HEARTBEAT ten times a second, then OUT ({ agent, server, app }) once everything runs,
// Blender's loop included. SIGTERM closes it all.
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';

const [out, engine, sock, heartbeat, app] = process.argv.slice(2);
const server = spawn(process.execPath, ['-e', `
  require('node:net').createServer((c) => c.end('ok')).listen(${JSON.stringify(sock)});
  setInterval(() => { let x = 0; for (let i = 0; i < 2e6; i++) x += i; }, 50);
`], { detached: true, stdio: 'ignore' });
// about a third of a core: 100 000 additions (a millisecond or two), then 2 ms asleep
const appMark = `${out}.app`;
const appCode = `import time\nopen(${JSON.stringify(appMark)}, 'w').write('busy')\nwhile True:\n    sum(range(100000))\n    time.sleep(0.002)\n`;
const appChild = app ? spawn(app, ['-b', '--factory-startup', '--python-expr', appCode], { stdio: 'ignore' }) : null;
let browser = null;
const stop = async (code = 0) => {
  try { if (browser) await browser.close(); } catch { /* gone */ }
  try { process.kill(-server.pid, 'SIGKILL'); } catch { /* gone */ }
  try { if (appChild) appChild.kill('SIGKILL'); } catch { /* gone */ }
  process.exit(code);
};
process.on('SIGTERM', () => stop(0));
process.on('SIGINT', () => stop(0));
browser = await (engine === 'webkit' ? webkit : chromium).launch({ headless: true, ...(engine === 'chrome' ? { channel: 'chrome' } : {}) });
const page = await browser.newPage();
await page.setContent('<title>busy</title><script>setInterval(() => { let x = 0; for (let i = 0; i < 1e6; i++) x += i; document.title = String(x); }, 20);</script>');
let beats = 0;
setInterval(() => writeFileSync(heartbeat, String(++beats)), 100);
// Blender takes a while to start on a busy Mac: OUT waits for its loop
if (appChild) {
  const until = Date.now() + 180_000;
  while (!existsSync(appMark)) {
    if (appChild.exitCode !== null || Date.now() > until) { process.stderr.write(`Blender ${appChild.exitCode !== null ? `exited (${appChild.exitCode})` : 'never started its loop'}\n`); await stop(1); }
    await new Promise((r) => setTimeout(r, 200));
  }
}
writeFileSync(out, JSON.stringify({ agent: process.pid, server: server.pid, app: appChild ? appChild.pid : null }));
