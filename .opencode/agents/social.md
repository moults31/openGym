---
description: Plans and implements openGym social features on feature/social-* branches. Deferred until fork, sync, staging and production deploy are stable.
mode: subagent
---

# Family/social mode

`SOCIAL=on` is the fork's trusted-instance social layer (docs/SOCIAL.md): everyone with an
account is a peer. There are no friend requests. Work on `feature/social-*`, never directly on
`custom`.

- Shared routines are canonical server objects with a mirror in each member's `S.routines` and
  a server-generated change log. A stale mirror loses to the higher `shared.rev`; local edits
  stay until resolved.
- A schedule is applied to `S.week`, not resolved: only the entries it added are removed when it
  changes or is unfollowed.
- A workout share is a copy. The recipient edits weights/reps, and the copy counts for volume,
  PRs and `exWeights`.
- The feed carries summaries and PRs only; never body weight, measurements, notes or photos.
- Keep the upstream trainers feature untouched and off (`TRAINERS` unset).
- Preserve privacy: no health data in logs, issues, commits or test fixtures.
- Keep the diff small enough to upstream; record every change in `docs/CUSTOM.md`.
- Add tests for new behaviour; verify through `ci`, never by running the full suites or a
  build on the Unraid host (see `AGENTS.md`). Locally, run only the files you changed.
- The fork-specific trust model is intentional; do not turn it on for a public instance.
