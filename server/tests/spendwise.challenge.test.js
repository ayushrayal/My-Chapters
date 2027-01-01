import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, mock, test } from 'node:test';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { SpendwiseChallengeBox } from '../src/models/spendwise-challenge-box.model.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

describe('SpendWise - 365-Day Savings Challenge', () => {
  let cookie;

  const setNow = (iso) => mock.timers.setTime(new Date(iso).getTime());
  async function signIn(name) {
    const account = { username: name, email: `${name}@example.com`, password: 'Password123!' };
    await request(app).post('/api/auth/signup').set('x-bypass-test-ratelimit', 'true').send({ ...account, spaceName: `${name} space`, accessCode: env.ACCESS_CODE });
    const res = await request(app).post('/api/auth/signin').set('x-bypass-test-ratelimit', 'true').send({ identifier: account.email, password: account.password });
    return res.headers['set-cookie'][0];
  }
  async function call(method, path, body, { status, query, as = cookie } = {}) {
    const res = await request(app)[method](`/api/spendwise${path}`).query({ clientDate: new Date().toISOString().slice(0, 10), ...query }).set('Cookie', as).send(body);
    if (status) assert.equal(res.status, status, `${method} ${path}: ${JSON.stringify(res.body)}`);
    return res.body;
  }
  const complete = async (number, options = {}) => (await call('post', '/challenge/boxes', { year: 2027, number }, { status: 201, ...options })).data;
  const getYear = async (year, options = {}) => (await call('get', '/challenge', undefined, { query: year && { year }, status: 200, ...options })).data;

  before(async () => {
    await setupTestDatabase();
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  });
  after(teardownTestDatabase);
  beforeEach(async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-08T12:00:00Z') });
    await clearTestDatabase();
    cookie = await signIn('saver');
  });
  afterEach(() => mock.timers.reset());

  test('a year starts empty, with ₹66,795 to save', async () => {
    assert.deepEqual(await getYear(), {
      year: 2027,
      currentYear: 2027,
      firstYear: 2027,
      canComplete: true,
      boxes: [],
      summary: { totalSaved: 0, completedCount: 0, remainingCount: 365, remainingAmount: 66795, percentage: 0 }
    });
    assert.equal((await request(app).get('/api/spendwise/challenge')).status, 401);
    assert.equal((await request(app).post('/api/spendwise/challenge/boxes').send({ year: 2027, number: 1 })).status, 401);
  });

  test('boxes are completed in any order, and each adds its own number', async () => {
    assert.equal((await complete(50)).summary.totalSaved, 50);
    assert.equal((await complete(1)).summary.totalSaved, 51);
    const { boxes, summary } = await complete(365);
    assert.deepEqual(boxes.map((box) => [box.number, box.amount, box.completedAt]), [1, 50, 365].map((number) => [number, number, '2027-01-08T12:00:00.000Z']));
    assert.deepEqual(summary, { totalSaved: 416, completedCount: 3, remainingCount: 362, remainingAmount: 66379, percentage: (3 / 365) * 100 });
    assert.deepEqual((await getYear()).summary, summary);
  });

  test('a box is completed once, also when clicked several times at the same moment', async () => {
    await complete(50);
    assert.match((await call('post', '/challenge/boxes', { year: 2027, number: 50 }, { status: 409 })).message, /already completed/);
    const answers = await Promise.all(Array.from({ length: 8 }, () => call('post', '/challenge/boxes', { year: 2027, number: 200 })));
    assert.equal(answers.filter((answer) => answer.success).length, 1);
    assert.equal((await getYear()).summary.totalSaved, 250);
    for (const method of ['put', 'patch', 'delete']) await call(method, '/challenge/boxes/50', {}, { status: 404 });
    await SpendwiseChallengeBox.updateOne({ number: 50 }, { $set: { amount: 9, number: 9, year: 2026 } });
    assert.deepEqual((await getYear()).boxes.map((box) => [box.number, box.amount]), [[50, 50], [200, 200]], 'the model refuses changes too');
  });

  test('checks what it is given', async () => {
    for (const number of [0, 366, -1, 1.5, '5', null, undefined]) await call('post', '/challenge/boxes', { year: 2027, number }, { status: 400 });
    await call('post', '/challenge/boxes', { number: 5 }, { status: 400 });
    await call('get', '/challenge', undefined, { query: { year: 2028 }, status: 400 });
    await assert.rejects(SpendwiseChallengeBox.create({ spaceId: new mongoose.Types.ObjectId(), userId: new mongoose.Types.ObjectId(), year: 2027, number: 5, amount: 6 }));
    assert.equal(await SpendwiseChallengeBox.countDocuments(), 0);
  });

  test('all 365 boxes make ₹66,795', async () => {
    const box = await complete(1).then(() => SpendwiseChallengeBox.findOne().lean());
    await SpendwiseChallengeBox.insertMany(Array.from({ length: 363 }, (_, index) => ({ spaceId: box.spaceId, userId: box.userId, year: 2027, number: index + 2, amount: index + 2 })));
    assert.deepEqual((await complete(365)).summary, { totalSaved: 66795, completedCount: 365, remainingCount: 0, remainingAmount: 0, percentage: 100 });
  });

  test('a new year starts fresh, also a leap year, and the old one stays readable', async () => {
    await complete(50);
    setNow('2028-01-01T12:00:00Z');
    cookie = await signIn('saver');
    const fresh = await getYear();
    assert.deepEqual([fresh.year, fresh.firstYear, fresh.canComplete, fresh.boxes.length], [2028, 2027, true, 0]);
    assert.deepEqual([fresh.summary.remainingCount, fresh.summary.remainingAmount], [365, 66795]);

    await call('post', '/challenge/boxes', { year: 2027, number: 51 }, { status: 403 });
    await call('post', '/challenge/boxes', { year: 2028, number: 366 }, { status: 400 });
    assert.equal((await call('post', '/challenge/boxes', { year: 2028, number: 50 }, { status: 201 })).data.summary.totalSaved, 50, 'the same box again, in the new year');
    const old = await getYear(2027);
    assert.deepEqual([old.canComplete, old.currentYear, old.boxes.length, old.summary.totalSaved], [false, 2028, 1, 50]);
  });

  test('it is separate from the balance, the savings and other users', async () => {
    const figures = async () => [(await call('get', '/dashboard')).data, (await call('get', '/savings')).data, (await call('get', '/savings/monthly')).data];
    const before = await figures();
    await complete(365);
    assert.deepEqual(await figures(), before);
    const other = await signIn('someone');
    assert.equal((await getYear(2027, { as: other })).boxes.length, 0);
    assert.equal((await complete(365, { as: other })).summary.totalSaved, 365);
  });
});
