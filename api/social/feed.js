/* The family feed: a summary of what everyone trained, and nothing else. It is built from each
 * profile's own document but only ever reads the workout's name, date, clock, exercise ids, set
 * count and PR ids. Body weight, measurements, notes, photos, check-ins, journal entries and
 * every other part of a profile stay where they are.
 *
 * The feed is visible to every active account by default. A profile can switch itself out with
 * S.socialFeed === false; it then disappears from everyone's feed (its own included) until it
 * switches back on. */
const DAY = 86400000;
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);

export const feedTime = w => Number(w?.end) || Number(w?.start) || (typeof w?.d === 'string' ? Date.parse(w.d + 'T12:00:00Z') : 0) || 0;

function summary(uid, user, w) {
  const entries = (Array.isArray(w.entries) ? w.entries : []).filter(isMap);
  let sets = 0;
  const ex = [];
  for (const e of entries) {
    if (e.id == null) continue;
    const id = String(e.id);
    if (!ex.includes(id)) ex.push(id);
    for (const s of Array.isArray(e.sets) ? e.sets : []) if (isMap(s) && s.done !== false) sets++;
  }
  // Only a shared copy credits a person. A trainer-assigned workout's `_by` names the trainer
  // and the relationship; that stays out of the family feed.
  const by = isMap(w._by) && w._by.kind === 'social' && typeof w._by.name === 'string' && w._by.name ? { id: w._by.id || null, name: w._by.name } : null;
  return {
    user: { id: uid, name: user.name },
    workoutId: w.id != null ? String(w.id) : `${w.d}|${w.start || ''}`,
    d: w.d,
    name: typeof w.name === 'string' ? w.name.slice(0, 80) : 'Workout',
    start: Number(w.start) || null,
    end: Number(w.end) || null,
    sets,
    exercises: ex.slice(0, 20),
    prs: (Array.isArray(w.prs) ? w.prs : []).filter(x => typeof x === 'string').slice(0, 20),
    ...(typeof w.routineId === 'string' && !w.routineId.startsWith('tr_') ? { routineId: w.routineId } : {}),
    ...(by ? { by } : {}),
  };
}

/** Newest first, across every active profile that has not switched itself out. */
export function collectFeed({ users, readState, before = 0, limit = 30, now = Date.now(), days = 90 }) {
  const cap = Math.max(1, Math.min(50, Number(limit) || 30));
  const cut = now - Math.max(1, Number(days) || 90) * DAY;
  const items = [];
  for (const u of users) {
    if (!u || u.disabled) continue;
    const S = readState(u.id);
    if (!S || S.socialFeed === false) continue;
    for (const w of Array.isArray(S.workouts) ? S.workouts : []) {
      if (!isMap(w) || typeof w.d !== 'string') continue;
      const t = feedTime(w);
      if (!t || t < cut) continue;
      if (before && t >= before) continue;
      items.push({ t, item: summary(u.id, u, w) });
    }
  }
  items.sort((a, b) => b.t - a.t);
  const page = items.slice(0, cap);
  const next = items.length > cap ? page[page.length - 1]?.t || null : null;
  return { items: page.map(x => x.item), next };
}
