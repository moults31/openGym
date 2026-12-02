/* The social routes (docs/SOCIAL.md). Fixed paths, one RPC call per action, so server.js needs no
 * new path-template matching. Every route is inert unless SOCIAL=on; every route requires a
 * session. The store is the canonical object; profiles hold mirrors and followed weeks. */
import {
  SocialError, cleanRoutinePayload, cleanWeek, weekIds, cleanName, cleanMembers, cleanTargets,
  cleanSharedWorkout, customForWorkout, workoutById, socialIdOk,
} from './clean.js';
import { diffRoutine, diffSchedule, pushHistory } from './history.js';
import { collectFeed } from './feed.js';
import { newSocialId } from './store.js';

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
const clone = v => JSON.parse(JSON.stringify(v));

const person = (uid, userById) => ({ id: uid, name: userById(uid)?.name || '' });

export function socialRoutes(deps) {
  const {
    json, readBody, readSession, userById, budgets, audit, store, cfg, readState,
    now = Date.now,
  } = deps;
  const t = () => now();

  const wrap = fn => async (req, res) => {
    try { await fn(req, res); }
    catch (e) {
      if (e instanceof SocialError) return json(res, e.status, { error: e.message, code: e.code });
      throw e;
    }
  };
  const session = (req, res) => {
    const user = readSession(req);
    if (!user) { json(res, 401, { error: 'not signed in' }); return null; }
    return user;
  };
  const budget = (res, user, name) => {
    const wait = budgets.take(name, user.id);
    if (!wait) return true;
    res.setHeader('Retry-After', String(wait));
    json(res, 429, { error: 'rate limited', code: 'rate-limited' });
    return false;
  };
  const live = uid => {
    const u = userById(uid);
    return !!u && !u.disabled;
  };
  const decorateRoutine = r => ({
    id: r.id, rev: r.rev, sourceId: r.sourceId || null,
    payload: r.payload,
    members: (r.members || []).map(uid => person(uid, userById)),
    createdBy: person(r.createdBy, userById),
    createdAt: r.createdAt, updatedAt: r.updatedAt,
  });
  const decorateSchedule = s => ({
    id: s.id, rev: s.rev, name: s.name, week: s.week || {},
    members: (s.members || []).map(uid => person(uid, userById)),
    createdBy: person(s.createdBy, userById),
    createdAt: s.createdAt, updatedAt: s.updatedAt,
  });
  const routineOr404 = (id, user) => {
    if (!socialIdOk(id)) throw new SocialError(404, 'not-found', 'no such shared routine');
    const r = store.get().routines.find(x => x.id === id);
    if (!r || !(r.members || []).includes(user.id)) throw new SocialError(404, 'not-found', 'no such shared routine');
    return r;
  };
  const scheduleOr404 = (id, user) => {
    if (!socialIdOk(id)) throw new SocialError(404, 'not-found', 'no such shared schedule');
    const s = store.get().schedules.find(x => x.id === id);
    if (!s || !(s.members || []).includes(user.id)) throw new SocialError(404, 'not-found', 'no such shared schedule');
    return s;
  };
  const creatorOnly = (obj, user) => {
    if (obj.createdBy !== user.id) throw new SocialError(403, 'not-creator', 'only the person who shared it can do that');
  };
  const actor = user => ({ id: user.id, name: String(user.name || '').slice(0, 60) });
  const history = (obj, list) => pushHistory(obj.history, list, cfg.historyEntries || 100);

  /** Every routine a schedule names must exist and be shared with every schedule member. */
  const checkWeek = (week, members) => {
    const ids = weekIds(week);
    for (const id of ids) {
      const r = store.get().routines.find(x => x.id === id);
      if (!r) throw new SocialError(400, 'not-shared', 'a scheduled routine does not exist');
      if (!members.every(uid => (r.members || []).includes(uid))) {
        throw new SocialError(400, 'not-shared', 'a scheduled routine is not shared with everyone in the schedule');
      }
    }
    return ids;
  };
  const dropFromSchedules = (rid, by) => {
    for (const s of store.get().schedules) {
      let touched = false;
      for (const [d, v] of Object.entries(isMap(s.week) ? s.week : {})) {
        const list = [].concat(v || []);
        if (!list.includes(rid)) continue;
        touched = true;
        const next = list.filter(x => x !== rid);
        if (next.length) s.week[d] = next; else delete s.week[d];
      }
      if (touched) {
        s.rev = (Number(s.rev) || 0) + 1;
        s.updatedAt = t();
        s.history = history(s, { rev: s.rev, by, at: t(), changes: [{ k: 'routine-removed' }] });
      }
    }
  };

  return {
    routes: {
      'GET /api/social/state': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.read')) return;
        store.tidy();
        const url = new URL(req.url, 'http://x');
        const since = Number(url.searchParams.get('since') || 0);
        const rev = store.get().rev;
        if (since > 0 && since === rev) return json(res, 200, { rev, unchanged: true });
        const d = store.get();
        json(res, 200, {
          rev,
          routines: d.routines.filter(r => (r.members || []).includes(user.id)).map(decorateRoutine),
          schedules: d.schedules.filter(s => (s.members || []).includes(user.id)).map(decorateSchedule),
          shares: d.shares.filter(s => s.to === user.id).map(s => ({
            id: s.id, from: { id: s.from?.id, name: s.from?.name || '' }, workout: s.workout,
            unit: s.unit || s.workout?.unit || 'kg', createdAt: s.createdAt,
          })),
        });
      }),

      'GET /api/social/people': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.people')) return;
        const people = (deps.users ? deps.users() : [])
          .filter(u => u && !u.disabled)
          .map(u => ({ id: u.id, name: u.name }))
          .sort((a, b) => String(a.name).localeCompare(String(b.name)));
        json(res, 200, { people });
      }),

      'GET /api/social/feed': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.read')) return;
        const url = new URL(req.url, 'http://x');
        const before = Number(url.searchParams.get('before') || 0);
        const limit = Number(url.searchParams.get('limit') || 30);
        const users = deps.users ? deps.users() : [];
        json(res, 200, collectFeed({ users, readState, before, limit, now: t(), days: cfg.feedDays || 90 }));
      }),

      /* ---------------- shared routines ---------------- */
      'POST /api/social/routine/create': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.write')) return;
        const body = await readBody(req);
        const payload = cleanRoutinePayload(body.payload);
        const members = cleanMembers(body.members, user.id, userById, cfg);
        const sourceId = typeof body.sourceId === 'string' ? body.sourceId.slice(0, 80) : null;
        // A retry after a lost answer must not make a second shared copy of the same routine.
        if (sourceId) {
          const had = store.get().routines.find(r => r.createdBy === user.id && r.sourceId === sourceId);
          if (had) return json(res, 200, { routine: decorateRoutine(had) });
        }
        if (store.get().routines.length >= (cfg.maxRoutines || 50)) throw new SocialError(400, 'too-many', 'too many shared routines');
        const out = store.mutate(d => {
          const r = {
            id: newSocialId('sr_'),
            rev: 1, createdBy: user.id, createdAt: t(), updatedAt: t(),
            members, payload, ...(sourceId ? { sourceId } : {}),
            history: [{ rev: 1, by: actor(user), at: t(), changes: [{ k: 'create' }] }],
          };
          d.routines.push(r);
          return decorateRoutine(r);
        });
        audit(req, 'social.routine.create', { user, msg: out.id });
        json(res, 200, { routine: out });
      }),

      'POST /api/social/routine/save': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.write')) return;
        const body = await readBody(req);
        if (!socialIdOk(body.id)) throw new SocialError(400, 'bad-id', 'bad shared routine id');
        const r = routineOr404(body.id, user);
        if (Number(body.rev) !== Number(r.rev)) {
          throw new SocialError(409, 'rev-mismatch', 'someone changed it in the meantime');
        }
        const payload = cleanRoutinePayload(body.payload);
        const changes = diffRoutine(r.payload, payload);
        if (!changes.length) return json(res, 200, { routine: decorateRoutine(r), changes: [] });
        const out = store.mutate(() => {
          r.payload = payload;
          r.rev = (Number(r.rev) || 0) + 1;
          r.updatedAt = t();
          r.history = history(r, { rev: r.rev, by: actor(user), at: t(), changes });
          return decorateRoutine(r);
        });
        audit(req, 'social.routine.save', { user, msg: r.id + ' v' + r.rev });
        json(res, 200, { routine: out, changes });
      }),

      'POST /api/social/routine/members': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.write')) return;
        const body = await readBody(req);
        const r = routineOr404(body.id, user);
        creatorOnly(r, user);
        const add = Array.isArray(body.add) ? body.add : [];
        const remove = new Set(Array.isArray(body.remove) ? body.remove : []);
        if (remove.has(r.createdBy)) throw new SocialError(400, 'creator', 'the creator must leave, not be removed');
        // A schedule that names this routine for a person being removed would be left with a
        // routine they cannot see. Make the creator take it out of the schedule first.
        for (const uid of remove) {
          for (const s of store.get().schedules) {
            if (!(s.members || []).includes(uid)) continue;
            if (weekIds(s.week).includes(r.id)) throw new SocialError(400, 'scheduled', 'remove the routine from that schedule first');
          }
        }
        const before = new Set(r.members);
        const members = cleanMembers([...r.members.filter(x => !remove.has(x)), ...add], r.createdBy, userById, cfg);
        if (members.length === r.members.length && members.every(x => r.members.includes(x))) {
          return json(res, 200, { routine: decorateRoutine(r) });
        }
        const added = members.filter(x => !before.has(x));
        const out = store.mutate(() => {
          r.members = members;
          r.rev = (Number(r.rev) || 0) + 1;
          r.updatedAt = t();
          r.history = history(r, { rev: r.rev, by: actor(user), at: t(), changes: [{ k: 'members', add: added, remove: [...remove] }] });
          return decorateRoutine(r);
        });
        audit(req, 'social.routine.members', { user, msg: r.id });
        json(res, 200, { routine: out });
      }),

      'POST /api/social/routine/leave': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.write')) return;
        const body = await readBody(req);
        const r = routineOr404(body.id, user);
        const out = store.mutate(d => {
          const members = r.members.filter(x => x !== user.id);
          let archived = false;
          if (!members.length) {
            d.routines = d.routines.filter(x => x.id !== r.id);
            dropFromSchedules(r.id, actor(user));
            archived = true;
          } else {
            r.members = members;
            if (r.createdBy === user.id) r.createdBy = members[0];
            r.rev = (Number(r.rev) || 0) + 1;
            r.updatedAt = t();
            r.history = history(r, { rev: r.rev, by: actor(user), at: t(), changes: [{ k: 'leave' }] });
          }
          return { archived };
        });
        audit(req, 'social.routine.leave', { user, msg: r.id });
        json(res, 200, { ok: true, archived: out.archived });
      }),

      'POST /api/social/routine/archive': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.write')) return;
        const body = await readBody(req);
        const r = routineOr404(body.id, user);
        creatorOnly(r, user);
        store.mutate(d => {
          d.routines = d.routines.filter(x => x.id !== r.id);
          dropFromSchedules(r.id, actor(user));
        });
        audit(req, 'social.routine.archive', { user, msg: r.id });
        json(res, 200, { ok: true });
      }),

      'GET /api/social/routine/history': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.read')) return;
        const url = new URL(req.url, 'http://x');
        const r = routineOr404(url.searchParams.get('id'), user);
        json(res, 200, {
          name: r.payload?.name || 'Routine',
          members: (r.members || []).map(uid => person(uid, userById)),
          history: Array.isArray(r.history) ? r.history : [],
        });
      }),

      /* ---------------- shared schedules ---------------- */
      'POST /api/social/schedule/create': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.write')) return;
        const body = await readBody(req);
        const name = cleanName(body.name) || 'Family schedule';
        const members = cleanMembers(body.members, user.id, userById, cfg);
        const week = cleanWeek(body.week);
        checkWeek(week, members);
        if (store.get().schedules.length >= (cfg.maxSchedules || 10)) throw new SocialError(400, 'too-many', 'too many shared schedules');
        const out = store.mutate(d => {
          const s = {
            id: newSocialId('sc_'),
            rev: 1, name, createdBy: user.id, createdAt: t(), updatedAt: t(), members, week,
            history: [{ rev: 1, by: actor(user), at: t(), changes: [{ k: 'create' }] }],
          };
          d.schedules.push(s);
          return decorateSchedule(s);
        });
        audit(req, 'social.schedule.create', { user, msg: out.id });
        json(res, 200, { schedule: out });
      }),

      'POST /api/social/schedule/save': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.write')) return;
        const body = await readBody(req);
        const s = scheduleOr404(body.id, user);
        if (Number(body.rev) !== Number(s.rev)) throw new SocialError(409, 'rev-mismatch', 'someone changed it in the meantime');
        const name = cleanName(body.name) || s.name;
        const week = cleanWeek(body.week);
        checkWeek(week, s.members);
        const next = { ...s, name, week };
        const changes = diffSchedule(s, next);
        if (!changes.length) return json(res, 200, { schedule: decorateSchedule(s), changes: [] });
        const out = store.mutate(() => {
          s.name = name; s.week = week;
          s.rev = (Number(s.rev) || 0) + 1;
          s.updatedAt = t();
          s.history = history(s, { rev: s.rev, by: actor(user), at: t(), changes });
          return decorateSchedule(s);
        });
        audit(req, 'social.schedule.save', { user, msg: s.id + ' v' + s.rev });
        json(res, 200, { schedule: out, changes });
      }),

      'POST /api/social/schedule/members': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.write')) return;
        const body = await readBody(req);
        const s = scheduleOr404(body.id, user);
        creatorOnly(s, user);
        const add = Array.isArray(body.add) ? body.add : [];
        const remove = new Set(Array.isArray(body.remove) ? body.remove : []);
        if (remove.has(s.createdBy)) throw new SocialError(400, 'creator', 'the creator must leave, not be removed');
        const members = cleanMembers([...s.members.filter(x => !remove.has(x)), ...add], s.createdBy, userById, cfg);
        checkWeek(s.week, members);
        const out = store.mutate(() => {
          s.members = members;
          s.rev = (Number(s.rev) || 0) + 1;
          s.updatedAt = t();
          s.history = history(s, { rev: s.rev, by: actor(user), at: t(), changes: [{ k: 'members' }] });
          return decorateSchedule(s);
        });
        audit(req, 'social.schedule.members', { user, msg: s.id });
        json(res, 200, { schedule: out });
      }),

      'POST /api/social/schedule/leave': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.write')) return;
        const body = await readBody(req);
        const s = scheduleOr404(body.id, user);
        const out = store.mutate(d => {
          const members = s.members.filter(x => x !== user.id);
          if (!members.length) { d.schedules = d.schedules.filter(x => x.id !== s.id); return { archived: true }; }
          s.members = members;
          if (s.createdBy === user.id) s.createdBy = members[0];
          s.rev = (Number(s.rev) || 0) + 1;
          s.updatedAt = t();
          s.history = history(s, { rev: s.rev, by: actor(user), at: t(), changes: [{ k: 'leave' }] });
          return { archived: false };
        });
        audit(req, 'social.schedule.leave', { user, msg: s.id });
        json(res, 200, { ok: true, archived: out.archived });
      }),

      'POST /api/social/schedule/archive': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.write')) return;
        const body = await readBody(req);
        const s = scheduleOr404(body.id, user);
        creatorOnly(s, user);
        store.mutate(d => { d.schedules = d.schedules.filter(x => x.id !== s.id); });
        audit(req, 'social.schedule.archive', { user, msg: s.id });
        json(res, 200, { ok: true });
      }),

      'GET /api/social/schedule/history': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.read')) return;
        const url = new URL(req.url, 'http://x');
        const s = scheduleOr404(url.searchParams.get('id'), user);
        json(res, 200, {
          name: s.name,
          members: (s.members || []).map(uid => person(uid, userById)),
          history: Array.isArray(s.history) ? s.history : [],
        });
      }),

      /* ---------------- workout shares ---------------- */
      'POST /api/social/workout/share': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.share')) return;
        const body = await readBody(req);
        const S = readState(user.id);
        if (!S) throw new SocialError(409, 'not-synced', 'sync this profile first');
        const w = workoutById(S, body.id);
        if (!w) throw new SocialError(404, 'not-found', 'no such workout');
        const workout = cleanSharedWorkout(w, S.unit);
        const customEx = customForWorkout(S, workout);
        if (customEx.length) workout.customEx = customEx;
        // A missing `to` is an empty target list, never everyone: the UI defaults to all, but a
        // partial or buggy client must not broadcast a private workout.
        if (!Array.isArray(body.to) || !body.to.length) throw new SocialError(400, 'no-targets', 'pick at least one person');
        const targets = cleanTargets(body.to, user.id, userById, cfg);
        if (!targets.length) throw new SocialError(400, 'no-targets', 'pick at least one person');
        if (JSON.stringify(workout).length > 120000) throw new SocialError(400, 'workout-too-big', 'that workout is too big');
        const created = store.mutate(d => {
          const ids = [];
          for (const to of targets) {
            const share = {
              id: newSocialId('sw_'),
              from: actor(user), to, workout: clone(workout), unit: workout.unit, createdAt: t(),
            };
            d.shares.push(share);
            ids.push(share.id);
          }
          if (d.shares.length > (cfg.maxShares || 200)) d.shares = d.shares.slice(-(cfg.maxShares || 200));
          return ids;
        });
        audit(req, 'social.share', { user, msg: targets.length + ' people' });
        json(res, 200, { shared: created.length });
      }),

      'POST /api/social/share/answer': wrap(async (req, res) => {
        const user = session(req, res); if (!user) return;
        if (!budget(res, user, 'social.write')) return;
        const body = await readBody(req);
        if (!socialIdOk(body.id)) throw new SocialError(400, 'bad-id', 'bad share id');
        const found = store.get().shares.find(s => s.id === body.id && s.to === user.id);
        if (!found) throw new SocialError(404, 'not-found', 'no such share');
        store.mutate(d => { d.shares = d.shares.filter(s => s.id !== body.id); });
        audit(req, 'social.share.answer', { user, msg: body.accept ? 'accepted' : 'declined' });
        json(res, 200, { ok: true });
      }),
    },
  };
}
