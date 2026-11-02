// Where builder-check finds its npm packages: the harness's npm project, kit/harness/node/ (DESIGN.md §1),
// whose package.json pins playwright 1.64.1 and yaml 2.9.1. Resolution starts there and walks up, so the
// repo root's copies (the same versions) serve until kit/harness/node/ is installed.
import { createRequire } from 'node:module';

const require = createRequire(new URL('../node/package.json', import.meta.url));

export function loadYaml() {
  return require('yaml');
}

export function loadPlaywright() {
  return require('playwright');
}

export function packageVersion(name) {
  try {
    return require(`${name}/package.json`).version;
  } catch {
    return null;
  }
}
