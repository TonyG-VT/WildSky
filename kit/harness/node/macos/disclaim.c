// disclaim COMMAND [ARG...]: runs COMMAND in place of itself (same pid) as its own responsible process.
//
// kit/harness/DESIGN.md §7.10 (Changes during build, driver-and-measure unit). macOS names a "responsible
// process" for every process: a child inherits its parent's, and a helper launchd starts for a process (such
// as WebKit's WebContent, GPU and Networking services) gets that process's. So everything a run's agent
// starts, and every helper launchd starts for it, names the app at the top of the lead's chain as responsible
// (the terminal or Claude), and the pause's walk by responsibility can't tell the run's helpers from anyone
// else's. Started through this, the agent is its own responsible process, so the helpers launchd starts for
// its browsers name the agent, which is in the run's tree (checked 2026-11-02 with Playwright's WebKit).
//
// It uses posix_spawn with POSIX_SPAWN_SETEXEC and responsibility_spawnattrs_setdisclaim, the attribute
// macOS's own tools use for this; it needs no permission or entitlement. driver/pause.mjs (ownResponsible)
// compiles it with /usr/bin/cc into H/bin/ on first use. Exit codes: COMMAND's own once it runs; 2 wrong
// usage; 3 the attribute isn't available or can't be set; 127 COMMAND can't run.
#include <errno.h>
#include <spawn.h>
#include <stdio.h>
#include <string.h>

extern char **environ;
extern int responsibility_spawnattrs_setdisclaim(posix_spawnattr_t *attrs, int disclaim) __attribute__((weak_import));

int main(int argc, char **argv) {
  if (argc < 2) {
    fprintf(stderr, "usage: disclaim COMMAND [ARG...]\n");
    return 2;
  }
  if (!responsibility_spawnattrs_setdisclaim) {
    fprintf(stderr, "disclaim: responsibility_spawnattrs_setdisclaim isn't available on this macOS\n");
    return 3;
  }
  posix_spawnattr_t attr;
  int e = posix_spawnattr_init(&attr);
  if (!e) e = posix_spawnattr_setflags(&attr, POSIX_SPAWN_SETEXEC);
  if (e) {
    fprintf(stderr, "disclaim: spawn attributes: %s\n", strerror(e));
    return 3;
  }
  e = responsibility_spawnattrs_setdisclaim(&attr, 1);
  if (e) {
    fprintf(stderr, "disclaim: setting the attribute failed: %s\n", strerror(e));
    return 3;
  }
  pid_t pid;
  e = posix_spawnp(&pid, argv[1], NULL, &attr, argv + 1, environ);
  // with POSIX_SPAWN_SETEXEC, posix_spawnp returns only when COMMAND couldn't run
  fprintf(stderr, "disclaim: %s: %s\n", argv[1], strerror(e ? e : errno));
  return 127;
}
