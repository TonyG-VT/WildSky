# Background: how the plan was made

These are the working papers behind `docs/plan.md`, saved as a record. They are history only. Where any of them differs from the plan the user approved on 2026-10-26, from `docs/decisions.md` (the user's own words) or from the slice contract, those win. Several ideas in here were dropped or changed on purpose; the plan's "Where the reviewers disagreed, and what I picked" table says which and why.

All were written on 2026-10-26.

## The four director sections

Each director was a Claude agent (Opus 5.5 at max effort) that wrote one part of the plan.

| File | Part of the plan |
|---|---|
| `director-experience.md` | The world and story, the slice, characters, movement and camera, art and audio direction, title ideas |
| `director-learning.md` | The learning map, the slice's curriculum, mastery, Tassel's teaching, proof that it teaches, playtesting |
| `director-technical.md` | How to pick the engine, architecture, quality tiers and budgets, the asset pipeline, testing, staffing, software and sign-ins |
| `director-studio.md` | The AI team, how each unit of work runs, continuity, updates to the user, what to ask the user for, the timeline |

## The five reviews

Each reviewer read all four sections and wrote its review on its own.

| File | Reviewer |
|---|---|
| `review-codex.md` | Codex, GPT-6 Astra at ultra, read-only |
| `review-gemini.md` | Gemini, Argon High, read-only |
| `review-grok.md` | Grok 4.7 at xhigh, read-only |
| `review-claude-owner-advocate.md` | A fresh Claude agent (Opus 5.5, max), checking the sections against the user's own words |
| `review-claude-what-could-break.md` | A fresh Claude agent (Opus 5.5, max), looking for what could break |

## What changed when they were saved

- A short header was added to each file.
- The text is otherwise as written, except that pronouns for the user were changed to they/them.
- The companion's retired name appears in `director-studio.md`, written before the user retired it. The commit check allows it only in this folder and the other records of the user's words; the game never uses it.
