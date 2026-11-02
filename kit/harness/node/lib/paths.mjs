// Where things are. Every path here is only a default: each command takes a flag for it
// (kit/harness/DESIGN.md §2, "Every path is a flag; these are the defaults").
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, sep } from 'node:path';
import os from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));

export const NODE_DIR = resolve(here, '..');          // kit/harness/node
export const HARNESS_DIR = resolve(NODE_DIR, '..');   // kit/harness
export const KIT_DIR = resolve(HARNESS_DIR, '..');    // kit
export const REPO_DIR = resolve(KIT_DIR, '..');       // the repo

// H = ~/ai-runs/harness/ (DESIGN.md §2). M1_HOME moves it, for a team's sandboxed copy.
export function harnessHome() {
  return process.env.M1_HOME ? resolve(process.env.M1_HOME) : join(os.homedir(), 'ai-runs', 'harness');
}

export function defaults(home = harnessHome()) {
  return {
    home,
    certDir: join(home, 'certs'),
    kitData: join(home, 'kit-data.json'),
    builds: join(home, 'builds'),
    runs: join(home, 'runs'),
    profiles: join(home, 'profiles'),
    yaml: join(KIT_DIR, 'm1-roost.yaml'),
    assets: join(KIT_DIR, 'assets'),
    routes: join(KIT_DIR, 'routes'),
    roostCore: join(KIT_DIR, 'roost-core'),
    pages: join(HARNESS_DIR, 'pages'),
    probe: join(HARNESS_DIR, 'probe.js'),
    placeholder: join(HARNESS_DIR, 'fixtures', 'placeholder'),
    safeio: join(HARNESS_DIR, 'builder-check', 'safeio.py'),
    python: '/opt/homebrew/bin/python3',
    mkcert: join(os.homedir(), '.local', 'bin', 'mkcert'),
  };
}

// Paths written into kit-data.json are relative to the repo, with forward slashes, so a team's copy of
// the repo resolves them the same way.
export function repoRel(abs) {
  return relative(REPO_DIR, abs).split(sep).join('/');
}

export function fromRepo(rel) {
  return resolve(REPO_DIR, ...rel.split('/'));
}
