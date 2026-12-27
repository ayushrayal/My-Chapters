import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { GymWorkoutSession } from '../src/models/gym-workout-session.model.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

async function signUp(username) {
  const bypass = (req) => req.set('x-bypass-test-ratelimit', 'true');
  const signup = await bypass(request(app).post('/api/auth/signup')).send({
    username,
    email: `${username}@example.com`,
    password: 'SecurePass123',
    spaceName: `${username} space`,
    accessCode: env.ACCESS_CODE
  });
  const signin = await bypass(request(app).post('/api/auth/signin')).send({ identifier: username, password: 'SecurePass123' });
  return { spaceId: signup.body.data.space.id, cookie: signin.headers['set-cookie'][0].split(';')[0] };
}

const sets = (...list) =>
  list.map(({ status = 'COMPLETED', ...values }, i) => ({ setNumber: i + 1, status, ...values }));
const exercise = (name, measurementType, list) => ({ name, measurementType, order: 0, plannedSets: 3, sets: list });
const bodyPart = (name, ...exercises) => ({ name, order: 0, exercises });

let owner;
const analytics = async (query = 'startDate=2026-01-01&endDate=2026-12-31', cookie = owner.cookie) => {
  const res = await request(app).get(`/api/gymflow/analytics?${query}`).set('Cookie', cookie);
  assert.equal(res.status, 200);
  return res.body.data.analytics;
};
const datesOf = (data, name) => [
  ...new Set(data.detailedSessionTable.filter((r) => !name || r.exerciseName === name).map((r) => r.date))
];

describe('GymFlow - Analytics metrics and drill-down data', () => {
  before(setupTestDatabase);
  after(teardownTestDatabase);

  beforeEach(async () => {
    await clearTestDatabase();
    owner = await signUp('analytics_owner');
    const base = { spaceId: owner.spaceId };
    await GymWorkoutSession.create([
      {
        ...base,
        date: '2026-03-01',
        templateName: 'Push A (heavy)',
        parentWorkoutName: 'Push',
        isFinished: true,
        scoreBreakdown: { totalScore: 80 },
        treadmill: { targetMinutes: 15, actualMinutes: 10, caloriesBurned: 100, status: 'COMPLETED' },
        bodyParts: [
          bodyPart(
            'Chest',
            exercise('Bench', 'WEIGHT_REPS', sets({ weightKg: 50, reps: 10 }, { weightKg: 60, reps: 8 }, { weightKg: 70, reps: 6, status: 'INCOMPLETE' })),
            exercise('Dips', 'BODYWEIGHT_LOAD', sets({ reps: 12, extraWeightKg: 5 }, { reps: 9, extraWeightKg: 10 }))
          )
        ]
      },
      {
        ...base,
        date: '2026-03-03',
        templateName: 'Push B',
        parentWorkoutName: 'Push',
        isFinished: true,
        scoreBreakdown: { totalScore: 91 },
        treadmill: { targetMinutes: 10, status: 'PARTIAL' },
        bodyParts: [bodyPart('Chest', exercise('Bench', 'WEIGHT_REPS', sets({ weightKg: 55, reps: 10 })))]
      },
      {
        ...base,
        date: '2026-03-05',
        templateName: 'Core',
        parentWorkoutName: 'Core',
        isFinished: true,
        scoreBreakdown: { totalScore: 60 },
        treadmill: { targetMinutes: 10, actualMinutes: 4, status: 'SKIPPED', skippedReason: 'Machine busy' },
        bodyParts: [
          bodyPart(
            'Core',
            exercise('Plank', 'DURATION', sets({ durationMinutes: 1.5 }, { durationMinutes: 2 })),
            exercise('Leg raise', 'BODYWEIGHT', sets({ reps: 21 }))
          )
        ]
      },
      // Not finished: its completed set counts as training, its score does not
      {
        ...base,
        date: '2026-03-07',
        templateName: 'Push A (heavy)',
        parentWorkoutName: 'Push',
        isFinished: false,
        scoreBreakdown: { totalScore: 0 },
        treadmill: { targetMinutes: 10, actualMinutes: 20, caloriesBurned: 0, status: 'PARTIAL' },
        bodyParts: [bodyPart('Chest', exercise('Bench', 'WEIGHT_REPS', sets({ weightKg: 65, reps: 5 }, { reps: 5 })))]
      },
      { ...base, date: '2026-03-08', isRestDay: true }
    ]);
  });

  test('summary metrics use completed work only and the right sets for each modality', async () => {
    const { overall } = await analytics();
    assert.equal(overall.totalWorkouts, 3);
    assert.equal(overall.averageScore, 77); // (80 + 91 + 60) / 3
    assert.equal(overall.totalVolume, 50 * 10 + 60 * 8 + 55 * 10 + 65 * 5);
    // Bench 4 sets with a weight; the set without one, dips, leg raise and plank are not averaged in as 0 kg
    assert.equal(overall.weightedSetsCount, 4);
    assert.equal(overall.averageWeightPerSet, 57.5); // (50 + 60 + 55 + 65) / 4
    // 80 reps over 8 rep-based sets; the two plank sets are left out
    assert.equal(overall.totalReps, 80);
    assert.equal(overall.repSetsCount, 8);
    assert.equal(overall.averageRepsPerSet, 10);
    assert.equal(overall.totalCompletedSets, 10);
    assert.equal(overall.totalCompletedExercises, 6);
    assert.equal(overall.distinctExercises, 4);
  });

  test('exercise records are per set, not per session', async () => {
    const { exercisesBreakdown, bodyPartsBreakdown, templatesBreakdown } = await analytics();
    const find = (name) => exercisesBreakdown.find((e) => e.name === name);
    assert.equal(find('Dips').maxReps, 12);
    assert.equal(find('Dips').maxExtraWeight, 10);
    assert.equal(find('Plank').maxDurationMinutes, 2);
    assert.equal(find('Plank').totalDurationMinutes, 3.5);
    assert.equal(find('Bench').maxWeight, 65);
    assert.equal(bodyPartsBreakdown.find((b) => b.name === 'Chest').distinctExercises, 2);
    assert.equal(templatesBreakdown.find((t) => t.name === 'Push A (heavy)').averageScore, 80);
  });

  test('drill-down rows keep set numbers, order, routine and modality values', async () => {
    const { detailedSessionTable } = await analytics();
    const bench = detailedSessionTable.filter((r) => r.exerciseName === 'Bench' && r.date === '2026-03-01');
    assert.deepEqual(bench.map((r) => [r.setNumber, r.reps, r.weightKg]), [[1, 10, 50], [2, 8, 60]]);
    assert.equal(bench[0].templateName, 'Push A (heavy)');
    assert.equal(bench[0].bodyPart, 'Chest');
    assert.equal(bench[0].isFinished, true);
    assert.equal(detailedSessionTable.find((r) => r.date === '2026-03-07').isFinished, false);
  });

  test('cardio averages ignore missing values and skipped sessions, and every session is listed', async () => {
    const { treadmill } = await analytics();
    assert.equal(treadmill.totalSessions, 4);
    assert.deepEqual([treadmill.completedCount, treadmill.partialCount, treadmill.skippedCount], [1, 2, 1]);
    assert.equal(treadmill.averageMinutes, 15); // (10 + 20) / 2
    assert.equal(treadmill.averageCalories, 100);
    assert.deepEqual(treadmill.trend.map((t) => t.date), ['2026-03-01', '2026-03-03', '2026-03-05', '2026-03-07']);
    assert.equal(treadmill.trend[2].skippedReason, 'Machine busy');
    assert.equal(treadmill.trend[0].templateName, 'Push A (heavy)');
  });

  test('parent and routine filters combine, and names with symbols work', async () => {
    const routine = encodeURIComponent('Push A (heavy)');
    const range = 'startDate=2026-01-01&endDate=2026-12-31';
    assert.deepEqual(datesOf(await analytics(`${range}&templateId=${routine}`)), ['2026-03-01', '2026-03-07']);
    assert.deepEqual(datesOf(await analytics(`${range}&parentWorkoutName=Push&templateId=${routine}`)), ['2026-03-01', '2026-03-07']);
    assert.deepEqual(datesOf(await analytics(`${range}&parentWorkoutName=Core&templateId=${routine}`)), []);
    assert.deepEqual(datesOf(await analytics(`${range}&parentWorkoutName=${encodeURIComponent('.*')}`)), []);
  });

  test('last N completed sessions are counted inside the selected workout', async () => {
    const two = await analytics('startDate=2026-03-05&endDate=2026-03-31&sessionCount=2');
    assert.deepEqual(datesOf(two), ['2026-03-03', '2026-03-05']);
    assert.equal(two.scope.sessionCount, 2);
    assert.equal(two.scope.startDate, null);

    const push = await analytics('sessionCount=2&parentWorkoutName=Push');
    assert.deepEqual(datesOf(push, 'Bench'), ['2026-03-01', '2026-03-03']);
    const pushA = await analytics(`sessionCount=2&templateId=${encodeURIComponent('Push A (heavy)')}`);
    assert.deepEqual(datesOf(pushA), ['2026-03-01']);
  });

  test('body part and exercise filters narrow every metric and the drill-down rows', async () => {
    const data = await analytics('startDate=2026-01-01&endDate=2026-12-31&bodyPart=Core&exerciseName=Plank');
    assert.deepEqual([...new Set(data.detailedSessionTable.map((r) => r.exerciseName))], ['Plank']);
    assert.equal(data.overall.averageRepsPerSet, null);
    assert.equal(data.overall.averageWeightPerSet, null);
    assert.equal(data.overall.averageScore, 60);
    assert.deepEqual([data.scope.bodyPart, data.scope.exerciseName], ['Core', 'Plank']);
  });

  test('an empty selection has no averages, and another Space sees nothing', async () => {
    const empty = await analytics('startDate=2020-01-01&endDate=2020-01-31');
    assert.equal(empty.overall.totalWorkouts, 0);
    assert.equal(empty.overall.averageWeightPerSet, null);
    assert.equal(empty.treadmill.averageMinutes, null);

    const stranger = await signUp('analytics_stranger');
    const other = await analytics(undefined, stranger.cookie);
    assert.equal(other.detailedSessionTable.length, 0);
    assert.equal(other.treadmill.trend.length, 0);
    assert.equal(other.overall.totalVolume, 0);
  });
});
