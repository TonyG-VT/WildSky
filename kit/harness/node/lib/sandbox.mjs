// Chrome's sandbox in the records (kit/harness/DESIGN.md §7.1): run.json's browser.sandbox and the builder check's
// result.json browser.sandbox are { chrome, harness_sandboxed } (driver/launch.mjs). A Chrome or Chromium run counts
// only when Chrome's own OS sandbox was on, or when the harness itself ran inside a macOS sandbox, which confined
// Chrome instead (tools/sandbox/run.sh). WebKit and Firefox runs carry none and always count.

/** Whether a recorded browser ({ name, sandbox }) ran with a sandbox the report and the builder check accept. */
export function sandboxOk(browser) {
  const n = browser?.name;
  if (n !== 'chrome' && n !== 'chromium') return true;
  const sb = browser?.sandbox;
  return !!sb && typeof sb === 'object' && (sb.chrome === true || sb.harness_sandboxed === true);
}

/** Why a recorded browser's sandbox isn't accepted, for a void reason or a note. */
export function sandboxWhy(browser) {
  const sb = browser?.sandbox;
  if (!sb || typeof sb !== 'object') return `${browser?.name ?? 'the browser'} ran with no record of Chrome's sandbox (a run from before the sandbox was required, or not from the harness's launch)`;
  return `${browser?.name ?? 'the browser'} ran with Chrome's sandbox off outside any macOS sandbox`;
}
