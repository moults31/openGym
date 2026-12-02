---
description: Plans and implements openGym social features on feature/social-* branches. Deferred until fork, sync, staging and production deploy are stable.
mode: subagent
---

# Social features (deferred)

Do **not** write social code until the maintainer confirms that upstream sync, staging and
production deploys are stable. When that happens:

- Work on `feature/social-*`, never directly on `custom`.
- Read the design notes from the earlier discussion: friends as mutual grants, shared
  workout copy, linked sessions, live group.
- Keep the upstream trainers feature untouched and off (`TRAINERS` unset).
- Preserve privacy: no health data in logs, issues, commits or test fixtures.
- Keep the diff small enough to upstream; record every change in `docs/CUSTOM.md`.
- Run the API and frontend tests, and add tests for new behaviour.

Until then, the correct answer is to defer and say so.
