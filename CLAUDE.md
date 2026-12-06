# CLAUDE.md

@AGENTS.md

## Claude-specific notes

- Read `AGENTS.md` above first; it is the source of truth for commands, invariants and UI rules.
- When you change money logic, run `npm test` and say which tests prove the change.
- When you describe a UI problem, name its location as **menu → card → row** (for example "Today → Upcoming bills → Rent row").
- Explain findings in plain language first; name files and functions after their role is clear.
- Use the `webapp-testing` skill (Playwright) to screenshot pages after UI changes.
- Never read `seed.local.json` aloud into chat, PRs or commits; treat it as private.
