// The server unit's commands (kit/harness/DESIGN.md §12):
//
//   m1 certs  [--dir DIR] [--mkcert FILE]
//   m1 intake --root DIR --rel PATH --dest DIR [--safeio FILE] [--python FILE]
//   m1 serve  --staged DIR --port N [--name A] [--tabs-port 9441] [--proxy-port 9440] [--kit-data FILE]
//             [--certs DIR] [--logs DIR] [--run ID [--runs DIR]] [--plain]
//
// m1 serve runs the build origin, the tabs origin and the guard proxy until it is stopped (Ctrl-C), then
// closes all three. With --run it registers that run, so the probe's posts are saved in
// <runs>/<name>/<run>/probe/.
import { join, resolve } from 'node:path';
import { intFlag, parseFlags, requireFlag, UsageError } from '../lib/args.mjs';
import { defaults } from '../lib/paths.mjs';
import { PORTS } from '../lib/ports.mjs';
import { startBuildServer } from './build-server.mjs';
import { intake, IntakeRefused } from './intake.mjs';
import { startGuardProxy } from './proxy.mjs';
import { startTabsServer } from './tabs-server.mjs';
import { makeCerts } from './tls.mjs';

const say = (s) => process.stdout.write(`${s}\n`);

async function certs(argv) {
  const { values } = parseFlags(argv, { dir: { type: 'string' }, mkcert: { type: 'string' } });
  const d = defaults();
  const r = await makeCerts({ dir: resolve(values.dir ?? d.certDir), mkcert: values.mkcert ?? d.mkcert });
  say(`certificate: ${r.certPath} (${r.bytes} bytes)`);
  say(`key:         ${r.keyPath} (mode 600; never copy it into the repo)`);
  return 0;
}

async function intakeCmd(argv) {
  const { values } = parseFlags(argv, {
    root: { type: 'string' },
    rel: { type: 'string' },
    dest: { type: 'string' },
    safeio: { type: 'string' },
    python: { type: 'string' },
  });
  try {
    const m = await intake({
      root: requireFlag(values, 'root'),
      rel: requireFlag(values, 'rel'),
      dest: requireFlag(values, 'dest'),
      safeio: values.safeio,
      python: values.python,
    });
    const br = m.files.filter((f) => f.br_bytes !== null).length;
    say(`took in ${m.files.length} files from ${m.src}: ${m.disk_bytes} bytes on disk, ${m.served_bytes} served (${br} with a smaller Brotli form)`);
    for (const r of m.refused) say(`refused: ${r.path} (${r.why})`);
    say(`manifest: ${join(resolve(values.dest), 'intake.json')}`);
    return 0;
  } catch (err) {
    if (err instanceof IntakeRefused) {
      process.stderr.write(`${err.message}\n`);
      return 1;
    }
    if (err instanceof TypeError) throw new UsageError(err.message);
    throw err;
  }
}

async function serve(argv) {
  const { values } = parseFlags(argv, {
    staged: { type: 'string' },
    port: { type: 'string' },
    name: { type: 'string' },
    'tabs-port': { type: 'string' },
    'proxy-port': { type: 'string' },
    'kit-data': { type: 'string' },
    certs: { type: 'string' },
    logs: { type: 'string' },
    run: { type: 'string' },
    runs: { type: 'string' },
    plain: { type: 'boolean' },
  });
  const d = defaults();
  const staged = resolve(requireFlag(values, 'staged'));
  const port = intFlag(values, 'port');
  const name = values.name ?? 'A';
  const tabsPort = intFlag(values, 'tabs-port', PORTS.tabs);
  const proxyPort = intFlag(values, 'proxy-port', PORTS.proxy);
  const certDir = resolve(values.certs ?? d.certDir);
  const logs = resolve(values.logs ?? join(d.home, 'serve', `${name}-${port}`));
  const opened = [];
  const closeAll = async () => {
    for (const s of opened.reverse()) await s.close().catch(() => {});
  };
  try {
    const build = await startBuildServer({
      name,
      staged,
      port,
      certDir,
      kitDataPath: values['kit-data'] ? resolve(values['kit-data']) : d.kitData,
      plain: values.plain === true,
      log: join(logs, 'server.ndjson'),
    });
    opened.push(build);
    const tabs = await startTabsServer({ port: tabsPort, certDir, log: join(logs, 'tabs.ndjson') });
    opened.push(tabs);
    const proxy = await startGuardProxy({
      port: proxyPort,
      allow: [`localhost:${port}`, `127.0.0.1:${tabsPort}`],
      log: join(logs, 'proxy.ndjson'),
    });
    opened.push(proxy);
    say(`build ${name}: ${build.origin}/ (${build.files} files from ${staged})`);
    for (const m of build.kitMissing) say(`  not served (missing): ${m.path}${m.source ? ` (${m.source})` : ''}`);
    say(`tabs:    ${tabs.urls.join('  ')}`);
    say(`proxy:   ${proxy.url} (allows ${proxy.allow.join(', ')})`);
    say(`logs:    ${logs}`);
    if (values.run) {
      const dir = resolve(values.runs ?? d.runs, name, values.run);
      build.registerRun({ id: values.run, dir });
      say(`run:     ${values.run}, posts saved in ${join(dir, 'probe')}`);
    }
    say('serving; Ctrl-C stops it');
    await new Promise((resolveStop) => {
      const stop = () => resolveStop();
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    });
    say('stopping');
    return 0;
  } finally {
    await closeAll();
  }
}

export const commands = {
  certs: { usage: 'certs [--dir DIR] [--mkcert FILE]', run: certs },
  intake: { usage: 'intake --root DIR --rel PATH --dest DIR [--safeio FILE] [--python FILE]', run: intakeCmd },
  serve: {
    usage: 'serve --staged DIR --port N [--name A] [--tabs-port 9441] [--proxy-port 9440] [--kit-data FILE] [--certs DIR] [--logs DIR] [--run ID [--runs DIR]] [--plain]',
    run: serve,
  },
};
