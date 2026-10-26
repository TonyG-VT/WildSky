# If a key leaks

A key has leaked when it shows up anywhere it shouldn't: a commit (even one never pushed), a log, a chat, a screenshot, a doc, a browser build, a helper's output or a .blend file someone else received. Act at once, in this order. Replacing the key is what fixes it; deleting the file doesn't, because copies may already exist.

## 1. Stop the spread

- Don't push. If the key is in a commit that wasn't pushed, it can still be fixed locally (step 3).
- Stop any helper AI that may have read it, and don't paste the text anywhere else.
- Never print the key while investigating. Search for it by its first few characters only.

## 2. Replace the key (only the user can, for most services)

Claude can't make or revoke keys on the user's accounts. Tell the user right away, in plain words, which key leaked and where, and give them these steps:

| Service | Make a new key, then delete the old one | Where the new key goes |
|---|---|---|
| Tripo | https://developers.tripo3d.ai/en/keys → create a new key → delete the leaked one | Sign the Tripo CLI in again: Claude opens a Terminal tab with the `tripo login` command (the `tripo-blender` skill has it). For the Blender add-on: paste the new key in Blender's Tripo panel (API_KEY → Confirm) |
| ElevenLabs | Claude runs ElevenLabs' setup again (`onboard init`, in the `elevenlabs` skill), which makes a new key through the user's browser; then elevenlabs.io → API Keys → delete the leaked one | The setup saves it in `~/.config/elevenlabs/nerdy-games.env` by itself |
| OpenRouter | openrouter.ai → Keys → Create Key; then delete the leaked one there | Claude opens a Terminal tab with `/usr/bin/security add-generic-password -U -s openrouter-api-key -a "$USER" -w`; the user pastes the key twice (nothing shows while pasting) |
| BrowserStack | browserstack.com → Account → Settings → regenerate the access key | Same Terminal-tab step, with the Keychain item `browserstack-access-key` |
| GitHub (gh CLI token) | github.com → Settings → Applications → Authorized OAuth Apps → GitHub CLI → Revoke; then sign in again with `gh auth login` in a Terminal tab | The gh CLI keeps it in the Keychain |

Never accept a new key pasted in chat.

## 3. Clean up

- **Not pushed yet:** remove the key from the files, then rewrite the local commits that held it (`git reset --soft` to before them and commit again), and check with `tools/checks/precommit.py --all`.
- **Already pushed to GitHub:** the key is burned even after replacing it in history, so step 2 is what matters. Rewriting pushed history needs a force push, which the safety guard blocks and which is the user's call; ask the user before doing it.
- **In a .blend file:** clear it with the background-Blender command in the `tripo-blender` skill (Saving), then check again.
- Look at where else it went (logs, helper outputs in `~/ai-runs/`, screenshots) and delete those copies.

## 4. Record it

Add a dated line to `docs/risks.md`: what leaked, where, when it was replaced, and what changed to stop it happening again. Don't include the key or any part of it.
