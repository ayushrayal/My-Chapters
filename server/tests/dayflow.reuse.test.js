import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, mock, test } from 'node:test';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { DayflowSchedule } from '../src/models/dayflow-schedule.model.js';
import { DayflowTemplate } from '../src/models/dayflow-template.model.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

const JAN_1 = '2027-01-01';
const JAN_2 = '2027-01-02';

describe('Dayflow - Reusing a day', () => {
  let cookie;
  let templateId;

  async function signUp(name) {
    const account = { username: name, email: `${name}@example.com`, password: 'Password123!' };
    await request(app).post('/api/auth/signup').set('x-bypass-test-ratelimit', 'true').send({ ...account, spaceName: `${name} space`, accessCode: env.ACCESS_CODE });
    const res = await request(app).post('/api/auth/signin').set('x-bypass-test-ratelimit', 'true').send({ identifier: account.email, password: account.password });
    return res.headers['set-cookie'][0];
  }
  async function call(method, path, body, { status, query, as = cookie } = {}) {
    const res = await request(app)[method](`/api/dayflow${path}`).query({ clientDate: JAN_1, clientTime: '12:00', ...query }).set('Cookie', as).send(body);
    if (status) assert.equal(res.status, status, `${method} ${path}: ${JSON.stringify(res.body)}`);
    return res.body;
  }
  const ok = async (...args) => {
    const res = await call(...args);
    assert.equal(res.success, true, JSON.stringify(res));
    return res.data;
  };
  const dayOn = (date) => ok('get', '/schedule', undefined, { query: { date } });
  const stored = (date) => DayflowSchedule.findOne({ date }).lean();
  const setStatus = (date, task, status, skippedReason) => ok('patch', `/schedule/tasks/${task.id}`, { date, status, skippedReason });
  const reuse = (targetDates, options = {}) => call('post', '/schedule/reuse', { sourceDate: JAN_1, targetDates, overwrite: options.overwrite }, options);
  const titles = (day) => day.tasks.map((task) => task.title);

  before(async () => {
    await setupTestDatabase();
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  });
  after(teardownTestDatabase);
  afterEach(() => mock.timers.reset());

  // January 1 has a template with 10 tasks: 5 are completed, 1 is skipped, 4 are open
  beforeEach(async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date(`${JAN_1}T12:00:00Z`) });
    await clearTestDatabase();
    cookie = await signUp('ayush');
    const template = await ok('post', '/templates', {
      name: 'Routine',
      blocks: [
        { name: 'Morning', startTime: '06:00', endTime: '09:00', notes: 'Slowly', tasksRequired: true },
        { name: 'Work', startTime: '09:00', endTime: '17:00' }
      ]
    });
    templateId = template.id;
    const day = await ok('post', '/schedule/apply-template', {
      templateId,
      targetDate: JAN_1,
      tasks: Array.from({ length: 10 }, (_, index) => ({ blockId: template.blocks[index % 2].id, title: `Task ${index + 1}`, description: `About ${index + 1}`, notes: 'Note' }))
    });
    for (const task of day.tasks.slice(0, 5)) await setStatus(JAN_1, task, 'COMPLETED');
    await setStatus(JAN_1, day.tasks[5], 'SKIPPED', 'No time');
  });

  test('another day gets the same blocks and tasks, all incomplete, and the source stays as it was', async () => {
    const before = await stored(JAN_1);
    const result = (await reuse([JAN_2], { status: 201 })).data;
    assert.deepEqual(result, { sourceDate: JAN_1, dates: [JAN_2] });
    assert.deepEqual(await stored(JAN_1), before, 'not one field of the source changed');

    const [source, copy] = [await dayOn(JAN_1), await dayOn(JAN_2)];
    assert.deepEqual([source.stats.completed, source.stats.skipped], [5, 1]);
    assert.deepEqual([copy.status, copy.templateId, copy.templateName, copy.stats.total, copy.stats.completed, copy.stats.skipped], ['SCHEDULED', templateId, 'Routine', 10, 0, 0]);
    assert.deepEqual(titles(copy), titles(source));

    const saved = await stored(JAN_2);
    const blockName = (day, task) => day.blocks.find((block) => block._id.equals(task.blockId)).name;
    saved.tasks.forEach((task, index) => {
      assert.deepEqual([task.status, task.completedAt, task.skippedAt, task.skippedReason], ['UPCOMING', null, null, null]);
      assert.deepEqual([task.description, task.notes, blockName(saved, task)], [`About ${index + 1}`, 'Note', blockName(before, before.tasks[index])]);
    });
    assert.deepEqual(saved.blocks.map(({ _id, ...block }) => block), before.blocks.map(({ _id, ...block }) => block));
    const ids = (day) => [...day.blocks, ...day.tasks].map(({ _id }) => _id.toString());
    assert.equal(new Set([...ids(saved), ...ids(before)]).size, 24, 'nothing is shared between the two days');
    assert.equal(await DayflowTemplate.countDocuments(), 1, 'the template is not duplicated');
  });

  test('any number of dates at once, each with its own progress', async () => {
    const dates = Array.from({ length: 400 }, (_, index) => new Date(Date.UTC(2027, 0, 2 + index)).toISOString().slice(0, 10));
    const result = (await reuse([...dates, JAN_2], { status: 201 })).data;
    assert.deepEqual(result.dates, dates, 'a date chosen twice counts once');
    assert.equal(await DayflowSchedule.countDocuments(), 401);
    assert.equal(await DayflowSchedule.countDocuments({ 'tasks.status': { $in: ['COMPLETED', 'SKIPPED'] } }), 1, 'only the source has progress');

    const day = await dayOn('2027-01-03');
    await setStatus('2027-01-03', day.tasks[9], 'COMPLETED');
    const completed = async (date) => (await dayOn(date)).stats.completed;
    assert.deepEqual([await completed(JAN_1), await completed(JAN_2), await completed('2027-01-03'), await completed('2027-01-04')], [5, 0, 1, 0]);
    const overview = await ok('get', '/schedule/calendar', undefined, { query: { startDate: JAN_1, endDate: '2027-01-03' } });
    assert.deepEqual(overview.map((item) => [item.totalTasks, item.completedTasks]), [[10, 5], [10, 0], [10, 1]]);
  });

  test('days that already have a schedule are replaced only when asked, and nothing is written before', async () => {
    await ok('post', '/schedule/rest-day', { date: '2027-01-04' });
    await ok('post', '/schedule/apply-template', { templateId, targetDate: '2027-01-05', tasks: [{ blockId: (await ok('get', '/templates'))[0].blocks[0].id, title: 'Own task' }] });
    const before = await stored('2027-01-05');
    const res = await reuse([JAN_2, '2027-01-04', '2027-01-05'], { status: 409 });
    assert.match(res.message, /2027-01-04, 2027-01-05/);
    assert.equal(await stored(JAN_2), null);
    assert.deepEqual(await stored('2027-01-05'), before);

    await reuse([JAN_2, '2027-01-04', '2027-01-05'], { overwrite: true, status: 201 });
    for (const date of [JAN_2, '2027-01-04', '2027-01-05']) assert.deepEqual([(await dayOn(date)).status, (await dayOn(date)).stats.total], ['SCHEDULED', 10]);
  });

  test('a finished day can be reused, but is never replaced', async () => {
    const source = await dayOn(JAN_1);
    for (const task of source.tasks.slice(6)) await setStatus(JAN_1, task, 'COMPLETED');
    await ok('post', '/schedule/finish', { date: JAN_1 });
    await reuse([JAN_2], { status: 201 });
    const copy = await dayOn(JAN_2);
    assert.deepEqual([copy.isFinished, copy.finishedAt, copy.stats.completed], [false, null, 0]);

    const before = await stored(JAN_1);
    const res = await call('post', '/schedule/reuse', { sourceDate: JAN_2, targetDates: [JAN_1, '2027-01-03'], overwrite: true }, { status: 400 });
    assert.match(res.message, /locked.*2027-01-01/);
    assert.deepEqual(await stored(JAN_1), before);
    assert.equal(await stored('2027-01-03'), null);
  });

  test('only real days from today on, and never the day itself', async () => {
    await reuse([], { status: 400 });
    await reuse([JAN_1], { overwrite: true, status: 400 });
    await reuse(['2026-12-31'], { status: 400 });
    await reuse(['2027-02-30'], { status: 400 });
    await call('post', '/schedule/reuse', { sourceDate: '2027-01-09', targetDates: [JAN_2] }, { status: 404 });
    await ok('post', '/schedule/rest-day', { date: '2027-01-09' });
    await call('post', '/schedule/reuse', { sourceDate: '2027-01-09', targetDates: [JAN_2] }, { status: 400 });
    assert.equal(await stored(JAN_2), null);
  });

  test('the last use of a template is found, and other Spaces see nothing', async () => {
    const lastUse = (as = cookie) => ok('get', '/schedule/last-use', undefined, { query: { templateId }, as });
    assert.deepEqual(await lastUse(), { date: JAN_1, taskCount: 10 });
    await call('get', '/schedule/last-use', undefined, { query: { templateId: 'x' }, status: 400 });
    const other = await signUp('someone');
    assert.equal(await lastUse(other), null);
    await reuse([JAN_2], { as: other, status: 404 });
  });
});
