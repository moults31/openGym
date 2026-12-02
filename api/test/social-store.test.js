import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSocialStore } from '../social/store.js';
import { diffRoutine, diffSchedule } from '../social/history.js';
import { cleanRoutinePayload, cleanWeek, cleanSharedWorkout } from '../social/clean.js';

const cfg = { shareDays: 30, maxShares: 200, maxRoutines: 50, maxSchedules: 10, historyEntries: 100 };

function store(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-social-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return createSocialStore({ file: path.join(dir, 'social', 'state.json'), cfg, log: { error() {} } });
}

test('the store keeps a revision per mutation and survives a reload', t => {
  const s = store(t);
  s.mutate(d => { d.routines.push({ id: 'sr_aaaaaaaaaaaaaaaa', rev: 1, members: ['u_a'], payload: { name: 'Push', ex: [{ id: 'bench', sets: 3, reps: 8 }] }, history: [] }); });
  assert.equal(s.get().rev, 1);
  s.mutate(d => { d.routines[0].payload.name = 'Push B'; });
  assert.equal(s.get().rev, 2);
  const again = createSocialStore({ file: s.file, cfg, log: { error() {} } });
  assert.equal(again.get().routines[0].payload.name, 'Push B');
});

test('a routine diff names the change and the exercise', () => {
  const a = { name: 'Push', emoji: '💪', ex: [{ id: 'bench', sets: 3, reps: 8, weight: 60 }, { id: 'row', sets: 3, reps: 10 }] };
  const b = { name: 'Push B', emoji: '💪', ex: [{ id: 'bench', sets: 3, reps: 10, weight: 60 }, { id: 'pull', sets: 3, reps: 10 }] };
  const c = diffRoutine(a, b);
  assert.equal(c.some(x => x.k === 'name' && x.to === 'Push B'), true);
  assert.equal(c.some(x => x.k === 'field' && x.ex === 'bench' && x.field === 'reps' && x.to === 10), true);
  assert.equal(c.some(x => x.k === 'replace' && x.from === 'row' && x.to === 'pull'), true);
});

test('a schedule diff names the day', () => {
  const c = diffSchedule({ name: 'Week', week: { 1: ['sr_aaaaaaaaaaaaaaaa'] } }, { name: 'Week', week: { 2: ['sr_aaaaaaaaaaaaaaaa'] } });
  assert.equal(c.some(x => x.k === 'day' && x.day === 2), true);
  assert.equal(c.some(x => x.k === 'day' && x.day === 1 && x.to.length === 0), true);
});

test('validators reject empty routines, foreign ids and a fifth routine on a day', () => {
  assert.throws(() => cleanRoutinePayload({ name: 'Empty', ex: [] }), /at least one/);
  assert.throws(() => cleanWeek({ 1: ['not-a-routine'] }), /shared routine id/);
  assert.throws(() => cleanWeek({ 1: ['sr_aaaaaaaaaaaaaaaa', 'sr_bbbbbbbbbbbbbbbb', 'sr_cccccccccccccccc', 'sr_dddddddddddddddd', 'sr_eeeeeeeeeeeeeeee'] }), /four/);
});

test('a deleted account leaves no display name in a history it left earlier', t => {
  const s = store(t);
  s.mutate(d => {
    d.routines.push({
      id: 'sr_bbbbbbbbbbbbbbbb', rev: 2, createdBy: 'u_a', members: ['u_a'],
      payload: { name: 'Push', ex: [{ id: 'bench' }] },
      history: [
        { rev: 1, by: { id: 'u_c', name: 'Chris' }, at: 1, changes: [] },
        { rev: 2, by: { id: 'u_a', name: 'Anna' }, at: 2, changes: [] },
      ],
    });
    d.schedules.push({
      id: 'sc_bbbbbbbbbbbbbbbb', rev: 2, name: 'Week', createdBy: 'u_a', members: ['u_a'],
      week: {}, history: [{ rev: 1, by: { id: 'u_c', name: 'Chris' }, at: 1, changes: [] }],
    });
  });
  s.removeUser('u_c');
  assert.equal(s.get().routines[0].history[0].by.name, '');
  assert.equal(s.get().schedules[0].history[0].by.name, '');
  assert.equal(s.get().routines[0].history[1].by.name, 'Anna');
});

test('removing a person transfers a routine and cleans schedules and shares', t => {
  const s = store(t);
  s.mutate(d => {
    d.routines.push({
      id: 'sr_aaaaaaaaaaaaaaaa', rev: 1, createdBy: 'u_a', members: ['u_a', 'u_b'],
      payload: { name: 'Push', ex: [{ id: 'bench' }] }, history: [{ rev: 1, by: { id: 'u_a', name: 'Anna' }, at: 1, changes: [] }],
    });
    d.schedules.push({
      id: 'sc_aaaaaaaaaaaaaaaa', rev: 1, name: 'Week', createdBy: 'u_a', members: ['u_a', 'u_b'],
      week: { 1: ['sr_aaaaaaaaaaaaaaaa'] }, history: [],
    });
    d.shares.push({ id: 'sw_aaaaaaaaaaaaaaaa', from: { id: 'u_b', name: 'Ben' }, to: 'u_a', workout: {} });
  });
  s.removeUser('u_a');
  const d = s.get();
  assert.equal(d.routines[0].createdBy, 'u_b');
  assert.deepEqual(d.routines[0].members, ['u_b']);
  assert.deepEqual(d.schedules[0].members, ['u_b']);
  assert.equal(d.shares.length, 0);
  assert.equal(d.routines[0].history[0].by.name, '');
});


test('a shared workout keeps the set shape that decides PRs and volume', () => {
  const out = cleanSharedWorkout({
    d: '2026-12-01', name: 'Push', start: 1, end: 2,
    entries: [{
      id: 'bench', target: { mode: 'reps', sets: 3, reps: 8, weight: 60, dbLoad: 'each', note: 'secret' },
      sets: [
        { w: 40, r: 8, done: true, phase: 'warmup', warmup: true },
        { w: 60, r: 8, done: true, type: 'dropset', drops: [{ w: 50, r: 8 }] },
        { m: 400, done: true, type: 'restpause', clusters: [{ r: 2, restSec: 15 }] },
      ],
    }],
  }, 'kg');
  const sets = out.entries[0].sets;
  assert.equal(sets[0].phase, 'warmup');
  assert.equal(sets[0].warmup, true);
  assert.equal(sets[1].type, 'dropset');
  assert.deepEqual(sets[1].drops, [{ w: 50, r: 8 }]);
  assert.equal(sets[2].m, 400);
  assert.deepEqual(sets[2].clusters, [{ r: 2, restSec: 15 }]);
  assert.equal(out.entries[0].target.note, undefined);
  assert.equal(out.entries[0].target.dbLoad, 'each');
});
