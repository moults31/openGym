/* The family/social mode end to end: the directory, a shared routine with a history and a
 * revision conflict, a schedule, a workout share and the feed's privacy boundary. The store's
 * own deletion and diff rules are in social-store.test.js. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = crypto.randomBytes(32).toString('hex');
const mint = uid => {
  const payload = `${uid}:${Date.now() + 86400000}:0`;
  return payload + '.' + crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
};
const USERS = [
  { id: 'u_anna', name: 'Anna' },
  { id: 'u_ben', name: 'Ben' },
  { id: 'u_chris', name: 'Chris' },
];
const today = new Date().toISOString().slice(0, 10);

const routine = (name = 'Push') => ({
  name,
  emoji: '💪',
  ex: [{ id: 'bench', sets: 3, reps: 8, weight: 60 }, { id: 'row', sets: 3, reps: 10, weight: 40 }],
});

async function start(t, env = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-social-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({ users: USERS.map(u => ({ ...u, created: new Date().toISOString() })), creds: [], subs: [], invites: [] }));
  fs.writeFileSync(path.join(dataDir, 'state-u_anna.json'), JSON.stringify({
    unit: 'kg', _rev: 1, socialFeed: true,
    workouts: [{ id: 'w1', name: 'Push A', d: today, start: Date.now() - 3600000, end: Date.now(), prs: ['bench'], note: 'secret note', _by: { kind: 'trainer', id: 'u_trainer', name: 'Trainer' },
      entries: [{ id: 'bench', sets: [{ w: 60, r: 8, done: true }], note: 'elbow' }] }],
    bodyweight: [{ d: today, w: 70 }], measurements: [{ d: today, waist: 80 }], dayNotes: { [today]: { text: 'sore' } },
    routines: [], week: {},
  }));
  fs.writeFileSync(path.join(dataDir, 'state-u_ben.json'), JSON.stringify({ unit: 'lb', _rev: 1, routines: [], week: {}, workouts: [] }));
  fs.writeFileSync(path.join(dataDir, 'state-u_chris.json'), JSON.stringify({ unit: 'kg', _rev: 1, routines: [], week: {}, workouts: [] }));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN: 'http://localhost:8080', RP_ID: 'localhost', SOCIAL: 'on', ...env },
  });
  const h = { log: '', dataDir };
  child.stdout.on('data', d => h.log += d);
  child.stderr.on('data', d => h.log += d);
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const port = await boundPort(child, () => h.log);
  h.call = async (who, method, p, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${p}`, {
      method, headers: { 'Content-Type': 'application/json', ...(who ? { Cookie: `gymsid=${mint(who)}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return h;
}

test('off by default: no config block and no routes', async t => {
  const h = await start(t, { SOCIAL: '' });
  assert.equal((await h.call('u_anna', 'GET', '/api/config')).body.social, undefined);
  assert.equal((await h.call('u_anna', 'GET', '/api/social/people')).status, 404);
  assert.equal((await h.call('u_anna', 'GET', '/api/social/state')).status, 404);
});

test('directory, shared routine, history, conflict, membership and schedule', async t => {
  const h = await start(t);
  assert.equal((await h.call('u_anna', 'GET', '/api/config')).body.social.on, true);
  const people = (await h.call('u_anna', 'GET', '/api/social/people')).body.people;
  assert.deepEqual(people.map(p => p.name), ['Anna', 'Ben', 'Chris']);

  const made = await h.call('u_anna', 'POST', '/api/social/routine/create', { members: ['u_anna', 'u_ben'], payload: routine() });
  assert.equal(made.status, 200, JSON.stringify(h.log));
  const sr = made.body.routine;
  assert.match(sr.id, /^sr_[a-z2-7]{16}$/);
  assert.equal(sr.rev, 1);
  assert.equal(sr.members.length, 2);

  // Ben sees it, Chris does not.
  assert.equal((await h.call('u_ben', 'GET', '/api/social/state')).body.routines.length, 1);
  assert.equal((await h.call('u_chris', 'GET', '/api/social/state')).body.routines.length, 0);

  // Ben edits; Anna sees the history.
  const edited = await h.call('u_ben', 'POST', '/api/social/routine/save', { id: sr.id, rev: 1, payload: { ...routine('Push B'), ex: [{ ...routine().ex[0], reps: 10 }] } });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.equal(edited.body.routine.rev, 2);
  assert.equal(edited.body.changes.some(c => c.k === 'name'), true);
  const history = (await h.call('u_anna', 'GET', `/api/social/routine/history?id=${sr.id}`)).body.history;
  assert.equal(history.some(x => x.by.id === 'u_ben' && x.changes.some(c => c.k === 'name')), true);

  // A stale save is refused with 409.
  assert.equal((await h.call('u_anna', 'POST', '/api/social/routine/save', { id: sr.id, rev: 1, payload: routine('Old') })).status, 409);

  // The creator adds Chris, then removes Ben; Ben's state no longer has it.
  assert.equal((await h.call('u_anna', 'POST', '/api/social/routine/members', { id: sr.id, add: ['u_chris'] })).status, 200);
  assert.equal((await h.call('u_anna', 'POST', '/api/social/routine/members', { id: sr.id, remove: ['u_ben'] })).status, 200);
  assert.equal((await h.call('u_ben', 'GET', '/api/social/state')).body.routines.length, 0);
  assert.equal((await h.call('u_chris', 'GET', '/api/social/state')).body.routines.length, 1);

  // A schedule with that routine can be created and saved; Chris is a member and a follower later.
  const sched = await h.call('u_anna', 'POST', '/api/social/schedule/create', { name: 'Family week', members: ['u_anna', 'u_chris'], week: { 1: [sr.id] } });
  assert.equal(sched.status, 200, JSON.stringify(sched.body));
  const sc = sched.body.schedule;
  assert.match(sc.id, /^sc_[a-z2-7]{16}$/);
  assert.equal((await h.call('u_chris', 'GET', '/api/social/state')).body.schedules.length, 1);
  const moved = await h.call('u_anna', 'POST', '/api/social/schedule/save', { id: sc.id, rev: 1, name: 'Family week', week: { 2: [sr.id] } });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal(moved.body.changes.some(c => c.k === 'day' && c.day === 2), true);

  // Archiving the routine takes it out of the schedule.
  assert.equal((await h.call('u_anna', 'POST', '/api/social/routine/archive', { id: sr.id })).status, 200);
  const after = (await h.call('u_chris', 'GET', '/api/social/state')).body;
  assert.equal(after.routines.length, 0);
  assert.equal((after.schedules[0].week || {})[2], undefined);
});

test('workout share and feed privacy', async t => {
  const h = await start(t);
  const feed = (await h.call('u_ben', 'GET', '/api/social/feed')).body;
  assert.equal(feed.items.length, 1);
  const item = feed.items[0];
  assert.equal(item.user.name, 'Anna');
  assert.equal(item.sets, 1);
  assert.deepEqual(item.prs, ['bench']);
  assert.equal(item.by, undefined); // a trainer credit is not a family byline
  const raw = JSON.stringify(feed);
  assert.equal(/secret note|elbow|bodyweight|measurements|sore/.test(raw), false);

  // Anna shares her workout to Ben.
  const shared = await h.call('u_anna', 'POST', '/api/social/workout/share', { id: 'w1', to: ['u_ben'] });
  assert.equal(shared.status, 200, JSON.stringify(shared.body));
  assert.equal(shared.body.shared, 1);
  const benState = (await h.call('u_ben', 'GET', '/api/social/state')).body;
  assert.equal(benState.shares.length, 1);
  assert.equal(benState.shares[0].workout.unit, 'kg');
  assert.equal(benState.shares[0].workout.entries[0].sets[0].w, 60);
  const answer = await h.call('u_ben', 'POST', '/api/social/share/answer', { id: benState.shares[0].id, accept: true });
  assert.equal(answer.status, 200);
  assert.equal((await h.call('u_ben', 'GET', '/api/social/state')).body.shares.length, 0);

  // Chris cannot share Anna's workout.
  assert.equal((await h.call('u_chris', 'POST', '/api/social/workout/share', { id: 'w1', to: ['u_ben'] })).status, 404);
  // A missing target list never broadcasts.
  const noTargets = await h.call('u_anna', 'POST', '/api/social/workout/share', { id: 'w1' });
  assert.equal(noTargets.status, 400);
  assert.equal(noTargets.body.code, 'no-targets');

  // Switching the feed off takes that profile's workouts out of everyone's page.
  fs.writeFileSync(path.join(h.dataDir, 'state-u_anna.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(h.dataDir, 'state-u_anna.json'), 'utf8')), socialFeed: false }));
  assert.equal((await h.call('u_ben', 'GET', '/api/social/feed')).body.items.length, 0);
});
