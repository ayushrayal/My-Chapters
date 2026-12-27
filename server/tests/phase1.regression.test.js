import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, mock, test } from 'node:test';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { calculateWorkoutScore } from '../src/services/gym-scoring.service.js';
import { resolveUserToday } from '../src/utils/calendar-date.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

const BLOCK_ID = '67431234567890abcdef1001';
let cookie;

const call = (method, url, body) => {
  const req = request(app)[method](url).set('Cookie', cookie);
  return body === undefined ? req : req.send(body);
};

async function signIn(username) {
  await request(app).post('/api/auth/signup').set('x-bypass-test-ratelimit', 'true').send({
    username,
    email: `${username}@example.com`,
    password: 'SecurePass123',
    spaceName: `${username} space`,
    accessCode: env.ACCESS_CODE
  });
  const res = await request(app)
    .post('/api/auth/signin')
    .set('x-bypass-test-ratelimit', 'true')
    .send({ identifier: username, password: 'SecurePass123' });
  return res.headers['set-cookie'][0].split(';')[0];
}

describe('Phase 1 - Functional regressions', () => {
  before(setupTestDatabase);
  after(teardownTestDatabase);
  beforeEach(async () => {
    await clearTestDatabase();
    cookie = await signIn('phaseone');
  });

  describe('Dayflow: move schedule', () => {
    const day = (date, title) =>
      call('post', '/api/dayflow/schedule', {
        date,
        blocks: [{ id: BLOCK_ID, name: 'Work', startTime: '09:00', endTime: '11:00' }],
        tasks: [{ blockId: BLOCK_ID, title }]
      });
    const read = async (date) => (await call('get', `/api/dayflow/schedule?date=${date}`)).body.data;

    test('asks before replacing the target day, then moves on confirmation', async () => {
      await day('2026-03-01', 'from source');
      await day('2026-03-02', 'already there');

      const refused = await call('post', '/api/dayflow/schedule/move', { sourceDate: '2026-03-01', targetDate: '2026-03-02' });
      assert.equal(refused.status, 409);
      assert.equal((await read('2026-03-01')).tasks[0].title, 'from source');
      assert.equal((await read('2026-03-02')).tasks[0].title, 'already there');

      const moved = await call('post', '/api/dayflow/schedule/move', { sourceDate: '2026-03-01', targetDate: '2026-03-02', overwrite: true });
      assert.equal(moved.status, 200);
      const target = await read('2026-03-02');
      assert.deepEqual(target.tasks.map((t) => t.title), ['from source']);
      assert.equal(target.tasks[0].blockId, target.blocks[0].id);
      assert.equal((await read('2026-03-01')).status, 'NOT_SCHEDULED');
    });

    test('never replaces a finished target day', async () => {
      await day('2026-03-03', 'from source');
      const saved = (await day('2026-03-04', 'history')).body.data;
      await call('patch', `/api/dayflow/schedule/tasks/${saved.tasks[0].id}`, { date: '2026-03-04', status: 'COMPLETED' });
      await call('post', '/api/dayflow/schedule/finish', { date: '2026-03-04' });
      const res = await call('post', '/api/dayflow/schedule/move', { sourceDate: '2026-03-03', targetDate: '2026-03-04', overwrite: true });
      assert.equal(res.status, 400);
      assert.equal((await read('2026-03-04')).tasks[0].title, 'history');
      assert.equal((await read('2026-03-03')).tasks[0].title, 'from source');
    });
  });

  describe('GymFlow', () => {
    const date = '2026-04-01';
    const url = `/api/gymflow/workout/${date}`;
    const session = async (d = date) => (await call('get', `/api/gymflow/workout/${d}`)).body.data.session;
    const log = async (exercise, d = date) => {
      await call('post', '/api/gymflow/workout/start', { date: d });
      const res = await call('put', `/api/gymflow/workout/${d}`, { bodyParts: [{ name: 'Back', exercises: [exercise] }] });
      assert.equal(res.status, 200);
    };
    const bench = { name: 'Row', plannedSets: 1, sets: [{ setNumber: 1, weightKg: 80, reps: 10, status: 'COMPLETED' }] };

    test('a finished workout cannot be replaced by a rest day', async () => {
      await log(bench);
      await call('post', `${url}/finish`, { isFinished: true });
      const before = await session();

      const res = await call('post', `${url}/rest-day`, { reason: 'mistake' });
      assert.equal(res.status, 409);
      assert.deepEqual(await session(), before);
      // Removing a rest day that does not exist must not re-open the workout either
      assert.equal((await call('delete', `${url}/rest-day`)).status, 400);
      assert.equal((await session()).isFinished, true);
    });

    test('an active workout keeps its sets through rest day and resume', async () => {
      await log(bench);
      assert.equal((await call('post', `${url}/rest-day`, { reason: 'sore' })).status, 200);
      const resting = await session();
      assert.equal(resting.isRestDay, true);
      const analytics = await call('get', '/api/gymflow/analytics');
      assert.equal(analytics.body.data.analytics.overall.totalVolume, 0);

      assert.equal((await call('delete', `${url}/rest-day`)).status, 200);
      const resumed = await session();
      assert.equal(resumed.isRestDay, false);
      assert.equal(resumed.isFinished, false);
      assert.equal(resumed.bodyParts[0].exercises[0].sets[0].weightKg, 80);
    });

    test('Bodyweight + Load is saved, compared, scored and reported everywhere', async () => {
      const dips = (reps, extraWeightKg) => ({
        name: 'Dips',
        measurementType: 'BODYWEIGHT_LOAD',
        plannedSets: 1,
        sets: [{ setNumber: 1, reps, extraWeightKg, status: 'COMPLETED' }]
      });
      await log(dips(50, 12.5));
      const finished = await call('post', `${url}/finish`, { isFinished: true });
      assert.equal(finished.body.data.session.scoreBreakdown.repsPoints, 10);

      const saved = (await session()).bodyParts[0].exercises[0];
      assert.equal(saved.measurementType, 'BODYWEIGHT_LOAD');
      assert.equal(saved.sets[0].reps, 50);
      assert.equal(saved.sets[0].extraWeightKg, 12.5);

      const overview = await call('get', `/api/dashboard/overview?startDate=${date}&endDate=${date}`);
      assert.equal(overview.body.data.gymflow.totalReps, 50);
      const analytics = (await call('get', '/api/gymflow/analytics')).body.data.analytics;
      assert.equal(analytics.overall.totalReps, 50);
      assert.equal(analytics.exercisesBreakdown[0].maxExtraWeight, 12.5);

      const next = await call('post', '/api/gymflow/workout/2026-04-02/comparisons', { exercises: [{ name: 'Dips' }] });
      assert.equal(next.body.data.comparisons.Dips.previousBestSet, '50 reps (+12.5 kg)');
      assert.equal(next.body.data.comparisons.Dips.previousDate, date);
    });

    test('older bodyweight records score exactly as before', () => {
      const score = (measurementType) =>
        calculateWorkoutScore({
          isFinished: true,
          bodyParts: [{ exercises: [{ name: 'Pull-up', measurementType, plannedSets: 1, sets: [{ status: 'COMPLETED', reps: 50 }] }] }]
        }).totalScore;
      assert.equal(score('BODYWEIGHT_REPS'), 90);
      assert.equal(score('BODYWEIGHT_LOAD'), 90);
    });

    test('a skipped treadmill saves with or without a reason', async () => {
      await call('post', '/api/gymflow/workout/start', { date });
      for (const skippedReason of ['', 'Machine busy']) {
        const res = await call('put', url, {
          bodyParts: [{ name: 'Back', exercises: [bench] }],
          treadmill: { status: 'SKIPPED', skippedReason }
        });
        assert.equal(res.status, 200);
        const saved = await session();
        assert.equal(saved.treadmill.status, 'SKIPPED');
        assert.equal(saved.treadmill.skippedReason, skippedReason);
        assert.equal(saved.bodyParts[0].exercises[0].sets[0].reps, 10);
      }
      assert.equal((await call('post', `${url}/finish`, { isFinished: true })).status, 200);
    });
  });

  describe('Request size limits', () => {
    test('saves a 30 exercise x 10 set workout', async () => {
      const date = '2026-05-01';
      await call('post', '/api/gymflow/workout/start', { date });
      const bodyParts = [0, 1, 2].map((b) => ({
        name: `Part ${b}`,
        exercises: Array.from({ length: 10 }, (_, e) => ({
          name: `Exercise ${b}-${e}`,
          plannedSets: 10,
          notes: 'Keep elbows tucked',
          sets: Array.from({ length: 10 }, (_, s) => ({ setNumber: s + 1, weightKg: 60, reps: 10, extraWeightKg: 0, durationMinutes: 0, status: 'COMPLETED', notes: 'steady' }))
        }))
      }));
      await call('put', `/api/gymflow/workout/${date}`, { bodyParts });
      // Send back what the server returned, as the page does (includes ids)
      const { session } = (await call('get', `/api/gymflow/workout/${date}`)).body.data;
      const res = await call('put', `/api/gymflow/workout/${date}`, { bodyParts: session.bodyParts, treadmill: session.treadmill });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.session.bodyParts[2].exercises[9].sets.length, 10);
    });

    test('saves a Dayflow day with 60 detailed tasks', async () => {
      const tasks = Array.from({ length: 60 }, (_, i) => ({ blockId: BLOCK_ID, title: `Task ${i}`, description: 'd'.repeat(300), notes: 'n'.repeat(500) }));
      const res = await call('post', '/api/dayflow/schedule', {
        date: '2026-05-02',
        blocks: [{ id: BLOCK_ID, name: 'Work', startTime: '09:00', endTime: '11:00' }],
        tasks
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.data.tasks.length, 60);
    });

    test('saves a full-length Good Bit written in Hindi', async () => {
      const res = await call('post', '/api/goodbits', { date: '2026-05-03', description: '\u0906'.repeat(5000) });
      assert.equal(res.status, 201);
      assert.equal(res.body.data.description.length, 5000);
    });

    test('oversized and malformed bodies fail cleanly, and login stays at 10kb', async () => {
      const huge = await call('put', '/api/gymflow/workout/2026-05-01', { bodyParts: [], pad: 'x'.repeat(210 * 1024) });
      assert.equal(huge.status, 413);
      assert.match(huge.body.message, /too large/i);
      const login = await request(app).post('/api/auth/signin').set('x-bypass-test-ratelimit', 'true').send({ identifier: 'a', password: 'x'.repeat(11 * 1024) });
      assert.equal(login.status, 413);
      const broken = await call('post', '/api/dayflow/schedule').set('Content-Type', 'application/json').send('{"date": "2026-');
      assert.equal(broken.status, 400);
      assert.equal(broken.body.message, 'Request body is not valid JSON');
      assert.equal((await call('get', '/api/auth/me')).status, 200);
    });
  });

  describe('Good Bits: calendar date around midnight', () => {
    // The hosting server runs in UTC, whatever the developer's machine uses
    const originalTimeZone = process.env.TZ;
    beforeEach(() => {
      process.env.TZ = 'UTC';
    });
    afterEach(() => {
      mock.timers.reset();
      if (originalTimeZone === undefined) delete process.env.TZ;
      else process.env.TZ = originalTimeZone;
    });

    test('resolveUserToday follows the user date and ignores impossible ones', () => {
      const lateUtc = Date.parse('2026-12-27T18:35:00Z'); // 00:05 on 28 Dec in Asia/Kolkata
      assert.equal(resolveUserToday('2026-12-28', lateUtc), '2026-12-28');
      assert.equal(resolveUserToday('2026-12-27', lateUtc), '2026-12-27');
      assert.equal(resolveUserToday('2026-12-29', lateUtc), '2026-12-27');
      assert.equal(resolveUserToday('2027-05-01', lateUtc), '2026-12-27');
      assert.equal(resolveUserToday(undefined, lateUtc), '2026-12-27');
      assert.equal(resolveUserToday(['2026-12-28'], lateUtc), '2026-12-27');
    });

    test('at 02:00 in Kolkata today is accepted, tomorrow is not, and the date is kept', async () => {
      const utcDay = new Date().toISOString().slice(0, 10);
      const plus = (n) => new Date(Date.parse(`${utcDay}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
      mock.timers.enable({ apis: ['Date'], now: Date.parse(`${utcDay}T20:30:00Z`) });
      const today = plus(1);

      const created = await call('post', `/api/goodbits?clientDate=${today}`, { date: today, title: 'Late win', description: 'Still awake' });
      assert.equal(created.status, 201);
      assert.equal(created.body.data.date, today);

      const tomorrow = await call('post', `/api/goodbits?clientDate=${today}`, { date: plus(2), description: 'not yet' });
      assert.equal(tomorrow.status, 400);
      assert.match(tomorrow.body.errors[0].message, /future/i);

      const edited = await call('patch', `/api/goodbits/${created.body.data._id}`, { title: 'Late win', description: 'Edited' });
      assert.equal(edited.body.data.date, today);
      const list = await call('get', `/api/goodbits/date/${today}`);
      assert.equal(list.body.data.entries[0].description, 'Edited');
      const month = await call('get', `/api/goodbits/month?monthKey=${today.slice(0, 7)}`);
      assert.equal(month.body.data.dayCounts[today], 1);
    });
  });
});
