# Builds

No playable build yet. The first ones are the M1 builds (one per engine, in `engine-tests/`): every engine team builds the same real piece of the opening, Rafi's roost with its Gearlings, Tassel, grass and sky. The winner's build becomes the start of the game; then come the chosen engine's builds of the opening (M2) and the vertical slice (M3).

Builds are served from this Mac on the local network; nothing is published to an outside host ("Don't worry about a website its not needed, Nerdy has that covered when that day comes"). This Mac trusts the local server: mkcert's root certificate is in its System keychain. Any other machine that opens a build over the network needs that root certificate installed once first. No test devices are bought, so there's no device-setup runbook.

## Latest build

**Copy A, "the lesson"** (lane/copy-A, frozen as `copy-a-<commit>` in `~/ai-runs/aetherwild-demo/copy-A/frozen/`):
Rafi's roost alone, on the built pieces as stand-ins, with the whole first math lesson, Tassel's help, the moves, the
long grass, saves, the menu, captions and the roost's stand-in voices and sounds. Its build report:
`docs/copy-a/build-report.md`. To open the frozen copy: `/opt/homebrew/bin/python3 -m http.server 5417 --bind
127.0.0.1 --directory <frozen>/site`, then `http://127.0.0.1:5417/` in Chrome.

## History

| Date | Build (commit) | What it is | How to play it |
|---|---|---|---|
| 2026-12-07 | Copy A (lane/copy-A; see the build report for the frozen commit) | Rafi's roost alone, the first math lesson, on stand-ins (design part 5) | the frozen site on 127.0.0.1, in Chrome |
