// The headed window of the measured jobs (kit/harness/DESIGN.md §7.1; measurement.window): Google Chrome with
// a fresh profile, headed on the main display, the three other tabs opened first in the same window, then the
// window sized until the build tab's page is the kit's CSS size at the display's pixel ratio.
//
// It opens a visible window (a new Chrome with an empty profile of its own, never the user's), so it runs only
// with M1_TEST_HEADED=1: `M1_TEST_HEADED=1 node --test test/driver-and-measure/window.browser.test.mjs`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { launch, fitWindow, openOtherTabs, windowsOf, pageWindow } from '../../driver/launch.mjs';
import { startTabs } from '../../driver/servers.mjs';
import { scratch, kitFiles, ensureCerts, PORT } from './helpers.mjs';

const headed = process.env.M1_TEST_HEADED === '1';

test('headed Chrome: one window, three other tabs and the build tab, the page at the kit\'s size and pixel ratio', { skip: headed ? false : 'set M1_TEST_HEADED=1 to open a visible window' }, async () => {
  const s = scratch('window');
  const certDir = await ensureCerts();
  const { kit } = await kitFiles(s.dir);
  const tabs = await startTabs({ port: PORT.tabs, certDir, logDir: s.dir });
  let handle = null;
  try {
    handle = await launch({ browser: 'chrome', runId: 'window-test', profilesDir: join(s.dir, 'profiles'), kit, headed: true, measured: true });
    assert.equal(handle.name, 'chrome');
    const urls = tabs.urls ?? ['article.html', 'gallery.html', 'animation.html'].map((p) => `${tabs.origin}/${p}`);
    const { tabs: others, build } = await openOtherTabs(handle, urls);
    assert.equal(others.length, 3);
    await build.goto('about:blank');
    const fit = await fitWindow(handle, { page: build });
    assert.equal(fit.ok, true, fit.problems.join('; '));
    const w = await pageWindow(build);
    assert.deepEqual([...w.inner, w.dpr], [kit.window.w, kit.window.h, kit.window.dpr]);
    assert.equal(w.visibility, 'visible', 'the build tab is the front tab');
    const ids = await windowsOf(handle, [...others, build]);
    assert.equal(new Set(ids).size, 1, 'all four tabs share one window');
  } finally {
    if (handle) await handle.close();
    await tabs.close();
    s.remove();
  }
});
