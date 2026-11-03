# Studio skills (backup copy)

A copy of the Claude skills written for the Nerdy Games studio, kept here because Git and GitHub are the backup. The live copies are in `~/.claude/skills/` on the user's Mac, where every Claude thread loads them, and `~/Code/nerdy-games/docs/skills.md` lists them with the planned ones. Skills hold tools, procedures and quality checks, never what a game is or how it works.

When a skill changes, refresh its copy and commit it: `rsync -a --exclude '__pycache__/' ~/.claude/skills/NAME/ studio-skills/NAME/`.
