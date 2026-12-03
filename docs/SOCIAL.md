# Family (the fork's social mode)

`SOCIAL=on` turns on a small, deliberately trusted social layer for a private instance: everyone
with an account is a peer. There are no friend requests, no per-person grants and no public
profiles. It is built for a household or a group of friends who already share a server, not for a
public instance.

> **Trust boundary.** With `SOCIAL=on`, any active account can list the other active accounts by
> name and share a routine, a schedule or a workout with them. Turn it on only where the people
> with accounts already trust each other with their training summaries. Body weight,
> measurements, notes, photos, check-ins, journal entries and every other profile field are never
> part of the family feed.

The switch is read at boot. With it unset (the default), every `/api/social/*` route is a 404,
`/api/config` has no `social` block, and the app shows no Family card, route or Plan section.

## What it adds

- **People** — the active accounts on the instance, by name. No e-mail addresses, roles or
  presence.
- **Family feed** — recent workout summaries and PR counts from everyone who has not switched
  themselves out. It carries the workout's name, date, exercise ids and set count; never a
  weight, a note, a photo, a body measurement or a body-weight entry.
- **Shared routines** — a routine shared with N accounts. It lives once on the server; each
  member's `S.routines` carries a mirror. Every member can edit it; the change log says who
  changed what. The creator manages members and can archive it.
- **Workout shares** — a copy of a workout, sent to one or more people. The recipient reviews it,
  can change any weight or rep, and adds it to their own history. The copy counts for volume,
  PRs and the next-weight cache.
- **Shared weekly schedules** — a named week of shared routines. Any member can edit it, and a
  follower's `S.week` updates when it changes. Their own routines and per-date overrides stay.

Where it shows: the Family card is the second card on Home. **Plan → Schedule** has a
**My week | Shared** switch for the schedules, and **Plan → Routines** lists shared routines in
their own group above the personal ones. The Family screen itself is the feed, pending workout
shares and the people; a quiet link there opens Plan's Shared side.

## Data and storage

Server-side, one document outside the profile states:

```
DATA_DIR/social/state.json      # { v, rev, routines[], schedules[], shares[] }
```

It is written atomically with a `.bak`, mode `0600`, like `org.json`. It is included in the
ordinary `data/` backup. The profile states carry:

```js
S.socialFeed       // true by default; false keeps this person out of everyone's feed
S.socialSchedule   // null, or { id, rev, days } for the followed shared schedule
routines[].shared  // { id, rev, dirty?, conflict? } on a mirror
```

The canonical routine payload stores weights in **kilograms**; the app converts to the profile's
unit and back. A mirror is never the source of truth: the server's `shared.rev` wins.

## Shared routine lifecycle

- **Share** a routine from its page. It is sent with the people you pick (the creator is always
  included). The creator's copy becomes a mirror in place, keeping its place in the plan and
  every weekday/queue/rotation/programme pointer.
- **Edit**: every field still saves locally as the app always does, and a short debounce sends
  the whole routine to the canonical object with the revision it started from. Other members get
  it on the next 30-second social poll. The change log is generated on the server by comparing
  the old and new routine.
- **Conflict**: a save over an older revision is refused. The editor then offers **Reload
  latest** (discard the local edits) or **Save as my copy** (keep them as a personal routine).
  A save that fails because the network is gone stays on the device as `shared.dirty`; the social
  poll does not overwrite it until it is retried or resolved.
- **Leave / remove / archive**: the member's mirror becomes their own copy, with its plan
  pointers moved to it, and the shared id is tombstoned. Archiving removes the routine from the
  schedules that name it. Past workouts keep the routine name they were logged with.
- **Membership**: the creator adds and removes people; every member can edit the content and
  leave. A routine with no members is removed. Leaving the creator's seat transfers it to the
  first remaining member.
- **Custom exercises** travel with the routine as definitions in its payload. A member who does
  not have one gets it added to `S.customEx`; an existing definition with the same id is kept.

## Shared schedules

A schedule is a named map of weekday (`0` Sunday … `6` Saturday) to shared routine ids. It lives
in **Plan → Schedule → Shared**, beside the personal week.

- A member can **follow** a schedule. Following applies its shared entries to `S.week`, leaving
  personal entries on the same days in place. `S.socialSchedule` remembers exactly which entries
  were applied, so a later change can take those out again.
- When the schedule's revision moves, followers apply the difference: old shared entries are
  removed, new ones are added, personal routines stay.
- `dayPlan` overrides and `weekApart` are personal and are not touched. A day with no shared
  routine is not a forced rest day.
- **Stop following** removes only the entries the shared schedule added. **Leave** removes the
  person from the schedule as well. The creator can **archive** it.
- A schedule can only name shared routines visible to all of its members. If memberships change
  later, a follower simply skips a routine they cannot see.
- Following a schedule selects the fixed-week view (`S.scheduleMode = 'week'`); a personal
  rotation is not deleted.

## Workout shares

- From a past workout or the finish summary, **Share with family** selects people (all by
  default). The server takes a snapshot of the workout: date, name, start/end, exercise ids,
  targets, sets (weight, reps, time, distance, side data) and the custom exercise definitions
  the entries need. Notes, photos, media and everything else stay out.
- The recipient sees it in Family → **For you**, in their own unit, and can edit weights and
  reps. **Add to my history** writes a normal workout with `_by` (who shared it) and `origin`
  (the share id), recomputes PRs against their own history, updates `exWeights`, and adds any
  custom exercise definitions. The share id is the duplicate guard, so a retry after a lost
  answer does not add it twice.
- **Not mine** declines it. A share is one snapshot; later edits to the sender's workout do not
  travel.

## Feed

The feed is built on the server from each profile's own document. It is visible to every active
account by default. A person can switch **Show my workouts in the family feed** off in Family;
their workouts then disappear from everyone's feed (including their own) until they switch it
back on. The feed contains only:

```
user {id, name}, workout id, date, name, start/end, set count,
exercise ids, PR exercise ids, routineId, and the `_by` credit of a shared copy
```

No weights, notes, body weight, measurements, photos, check-ins or journal text.

## Units

Routines are stored in kilograms on the server and converted exactly (`lib/units.js`
`convertExact`) to each member's profile unit for display and editing. A workout share carries
the sender's unit and is converted to the recipient's before preview and import. The feed shows
no weights, so it has no unit.

## API

All routes require a signed-in session and spend a per-account budget. The routes are fixed-path
RPC calls so `server.js` needs no new path templates:

| Route | What |
| --- | --- |
| `GET /api/social/state?since=` | revision, routines, schedules, my pending shares |
| `GET /api/social/people` | active accounts, id and name |
| `GET /api/social/feed?before=&limit=` | the family feed |
| `POST /api/social/routine/create` | share a routine with members |
| `POST /api/social/routine/save` | save over a base revision |
| `POST /api/social/routine/members` | creator adds/removes members |
| `POST /api/social/routine/leave` | leave |
| `POST /api/social/routine/archive` | creator archives |
| `GET /api/social/routine/history?id=` | the change log |
| `POST /api/social/schedule/create` / `save` / `members` / `leave` / `archive` | the same for a schedule |
| `GET /api/social/schedule/history?id=` | the schedule's change log |
| `POST /api/social/workout/share` | snapshot a workout to people |
| `POST /api/social/share/answer` | accept or decline a share |

The OpenAPI tag is `social`; `scripts/build-api-docs.mjs` renders it under **Family**.

## Limits and intentional omissions

- Caps: 20 members per shared object, 50 shared routines, 10 shared schedules, 200 pending
  shares, 30-day share expiry, 100 history entries (50 changes each). `SOCIAL_FEED_DAYS`
  (default 90) is the only tunable.

- Shared editing is **online-only**. Viewing and starting a shared routine, and the followed
  week, work offline from the mirror. A failed save stays local and is retried from the editor.
- No linked "trained together" sessions, live group state, comments, reactions, push
  notifications or avatars in this version.
- A schedule is a fixed week. Rotation, programme and `dayPlan` sharing are not included.
- Custom exercise definitions travel with a routine, but editing a definition itself is not a
  shared operation.
- Version restore is not offered; the change log is read-only. A member can copy the current
  routine and edit it.
- The upstream Community library (`LIBRARY=on`) is untouched. Both surfaces can be on at once,
  but they are separate.

## Turning it on

Set `SOCIAL=on` in the host's environment (for the compose stack, the `.env` used by the API
container) and redeploy. `SOCIAL_FEED_DAYS` (default 90) bounds how far back the feed looks.
No other infrastructure changes are needed. Leave it unset on any instance whose accounts are
not a trusted group. The fork is AGPL-3.0-or-later: if you serve it to people over a network, keep
the corresponding source available to them under the licence.
