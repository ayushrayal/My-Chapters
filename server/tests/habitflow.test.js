import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, mock, test } from 'node:test';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { Habit } from '../src/models/habit.model.js';
import { HabitCheckIn } from '../src/models/habit-check-in.model.js';
import { addDays, buildHabitYear, changeStart, changeWeekdays, datesOfYear, weekdayOf } from '../src/utils/habit-tracking.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

// ---------------------------------------------------------------------------------------------
// Rules, with fixed dates. January 1, 2027 is a Friday.
// ---------------------------------------------------------------------------------------------

describe('HabitFlow - Tracking rules', () => {
  const habit = (change = {}) => ({
    _id: 'h',
    name: 'Daily Walking',
    type: 'BUILD',
    startDate: '2027-01-01',
    schedules: [{ from: change.startDate || '2027-01-01', weekdays: EVERY_DAY }],
    ...change
  });
  /** 'SSF.S' -> check-ins from `from` on; a dot is a day without one. */
  const record = (letters, from = '2027-01-01') =>
    [...letters].flatMap((letter, index) =>
      letter === '.' ? [] : [{ date: addDays(from, index), result: letter === 'S' ? 'SUCCESSFUL' : 'UNSUCCESSFUL', reason: '' }]
    );
  const build = (letters, today, change) => buildHabitYear(habit(change), record(letters), 2027, today);
  const streaks = ({ stats }) => [stats.currentStreak, stats.longestStreak];

  test('a year has every calendar day, and weekdays run from Monday to Sunday', () => {
    assert.equal(datesOfYear(2027).length, 365);
    assert.equal(datesOfYear(2028).length, 366);
    assert.deepEqual([datesOfYear(2028)[0], datesOfYear(2028)[59], datesOfYear(2028).at(-1)], ['2028-01-01', '2028-02-29', '2028-12-31']);
    assert.deepEqual(['2027-01-01', '2027-01-03', '2027-01-04'].map(weekdayOf), [5, 7, 1]);
  });

  test('each day is successful, unsuccessful, unrecorded, pending, upcoming, not scheduled or not tracked', () => {
    // Starts on Saturday the 2nd, on weekdays and Saturdays, so the 3rd is never scheduled
    const { days } = build('.S.F', '2027-01-06', { startDate: '2027-01-02', schedules: [{ from: '2027-01-02', weekdays: [1, 2, 3, 4, 5, 6] }] });
    assert.equal(days.length, 365);
    assert.equal(days.slice(0, 10), 'XSNFUPCCCN');
  });

  test('a day without a check-in is never a failure, and only counts once it is over', () => {
    const open = build('SS', '2027-01-03').stats;
    assert.deepEqual([open.successful, open.unsuccessful, open.unrecorded, open.successRate], [2, 0, 0, 100]);
    const over = build('SS', '2027-01-05').stats;
    assert.deepEqual([over.successful, over.unsuccessful, over.unrecorded, over.successRate], [2, 0, 2, 100]);
  });

  test('success rate uses recorded days only, and there is none without them', () => {
    assert.equal(build('SSFS..', '2027-01-06').stats.successRate, 75);
    assert.equal(build('FF', '2027-01-02').stats.successRate, 0);
    assert.equal(build('', '2027-01-20').stats.successRate, null);
  });

  test('a streak survives today being open, and ends with an unsuccessful day', () => {
    assert.deepEqual(streaks(build('SSS', '2027-01-04')), [3, 3]);
    assert.deepEqual(streaks(build('SSSF', '2027-01-04')), [0, 3]);
    assert.deepEqual(streaks(build('SSSFS', '2027-01-05')), [1, 3]);
    assert.deepEqual(streaks(build('SFSSSSFSS', '2027-01-09')), [2, 4]);
    assert.deepEqual(streaks(build('', '2027-01-09')), [0, 0]);
  });

  test('an unrecorded day ends a streak until it is filled in', () => {
    assert.deepEqual(streaks(build('SSS.SS', '2027-01-06')), [2, 3]);
    assert.deepEqual(streaks(build('SSSSSS', '2027-01-06')), [6, 6]);
  });

  test('days that are not scheduled neither break nor extend a streak', () => {
    // Monday, Wednesday, Friday: 1, 4, 6, 8 and 11 January
    const schedules = [{ from: '2027-01-01', weekdays: [1, 3, 5] }];
    const result = build('S..S.S.S..S', '2027-01-12', { schedules });
    assert.deepEqual(streaks(result), [5, 5]);
    assert.equal(result.stats.unrecorded, 0);
  });

  test('every month has its own figures, and they add up to the year', () => {
    const checkIns = [...record('SSF', '2027-01-29'), ...record('FS', '2027-02-01')];
    const { months, stats } = buildHabitYear(habit({ startDate: '2027-01-29', schedules: [{ from: '2027-01-29', weekdays: EVERY_DAY }] }), checkIns, 2027, '2027-02-04');
    assert.deepEqual([months[0].successful, months[0].unsuccessful, months[0].unrecorded], [2, 1, 0]);
    assert.ok(Math.abs(months[0].successRate - 200 / 3) < 1e-9);
    assert.deepEqual(months[1], { month: 2, successful: 1, unsuccessful: 1, unrecorded: 1, successRate: 50 });
    assert.equal(months[2].successRate, null);
    assert.deepEqual([stats.successful, stats.unsuccessful, stats.unrecorded], [3, 2, 1]);
  });

  test('changing the weekdays keeps the days before the change as they were', () => {
    const first = changeWeekdays([], [3, 1, 5], '2027-01-01');
    assert.deepEqual(first, [{ from: '2027-01-01', weekdays: [1, 3, 5] }]);
    const second = changeWeekdays(first, EVERY_DAY, '2027-02-01');
    assert.equal(second.length, 2);
    assert.deepEqual(changeWeekdays(second, [1, 3, 5], '2027-02-01'), first, 'changed back on the same day');
    const { days } = buildHabitYear(habit({ schedules: second }), [], 2027, '2027-02-03');
    assert.equal(days[1], 'N', 'Saturday, January 2 stays not scheduled');
    assert.equal(days[36], 'C', 'Saturday, February 6 is now scheduled');
  });

  test('a new start date moves the beginning of the schedule with it', () => {
    const schedules = [{ from: '2027-01-10', weekdays: [1] }, { from: '2027-02-01', weekdays: [2] }];
    assert.deepEqual(changeStart(schedules, '2027-01-03'), [{ from: '2027-01-03', weekdays: [1] }, { from: '2027-02-01', weekdays: [2] }]);
    assert.deepEqual(changeStart(schedules, '2027-02-10'), [{ from: '2027-02-10', weekdays: [2] }]);
  });
});

// ---------------------------------------------------------------------------------------------
// API. The clock is fixed, so nothing depends on the day the tests run.
// ---------------------------------------------------------------------------------------------

describe('HabitFlow - API', () => {
  let cookie;

  const setNow = (iso) => mock.timers.setTime(new Date(iso).getTime());
  const localToday = () => new Date().toISOString().slice(0, 10);

  async function signIn(name) {
    const account = { username: name, email: `${name}@example.com`, password: 'Password123!' };
    await request(app)
      .post('/api/auth/signup')
      .set('x-bypass-test-ratelimit', 'true')
      .send({ ...account, spaceName: `${name} space`, accessCode: env.ACCESS_CODE });
    const res = await request(app)
      .post('/api/auth/signin')
      .set('x-bypass-test-ratelimit', 'true')
      .send({ identifier: account.email, password: account.password });
    return res.headers['set-cookie'][0];
  }

  async function call(method, path, body, { status, query, clientDate = localToday(), as = cookie } = {}) {
    const req = request(app)[method](`/api/habitflow${path}`).query({ clientDate, ...query });
    if (as) req.set('Cookie', as);
    const res = await req.send(body);
    if (status) assert.equal(res.status, status, `${method} ${path}: ${JSON.stringify(res.body)}`);
    return res.body;
  }
  const ok = async (...args) => {
    const res = await call(...args);
    assert.equal(res.success, true, `${args[0]} ${args[1]}: ${JSON.stringify(res)}`);
    return res.data;
  };
  const addHabit = (change) => ok('post', '/habits', { name: 'Daily Walking', type: 'BUILD', startDate: '2027-01-01', ...change });
  const checkIn = (id, date, result = 'SUCCESSFUL', reason) => ok('put', `/habits/${id}/check-ins/${date}`, { result, reason });
  const getYear = (year, options) => ok('get', '', undefined, { query: { year }, ...options });
  const dayOf = (habit, date) => habit.days[datesOfYear(habit.year).indexOf(date)];

  before(async () => {
    await setupTestDatabase();
    await Promise.all([Habit.init(), HabitCheckIn.init()]);
  });
  after(teardownTestDatabase);
  beforeEach(async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-08T12:00:00Z') });
    await clearTestDatabase();
    cookie = await signIn('ayush');
  });
  afterEach(() => mock.timers.reset());

  test('needs a signed-in user', async () => {
    await call('get', '', undefined, { as: null, status: 401 });
    await call('post', '/habits', {}, { as: null, status: 401 });
  });

  test('a new account opens an empty current year', async () => {
    assert.deepEqual(await ok('get', ''), { year: 2027, currentYear: 2027, firstYear: 2027, canEdit: true, habits: [] });
  });

  test('creates Build and Quit habits, every day by default', async () => {
    const walking = await addHabit({ startDate: '2027-01-08' });
    assert.deepEqual([walking.type, walking.startDate, walking.weekdays, walking.description], ['BUILD', '2027-01-08', EVERY_DAY, '']);
    assert.deepEqual([dayOf(walking, '2027-01-07'), dayOf(walking, '2027-01-08'), dayOf(walking, '2027-01-09')], ['X', 'P', 'C']);

    const alcohol = await addHabit({ name: ' Avoid Alcohol ', type: 'QUIT', description: 'Completely stop drinking', startDate: '2027-01-02', weekdays: [5, 1, 3] });
    assert.deepEqual([alcohol.name, alcohol.type, alcohol.startDate, alcohol.weekdays], ['Avoid Alcohol', 'QUIT', '2027-01-02', [1, 3, 5]]);
    assert.equal(alcohol.days.slice(0, 10), 'XNNUNUNPNN');
    assert.deepEqual((await getYear()).habits.map((habit) => habit.name), ['Daily Walking', 'Avoid Alcohol']);
  });

  test('checks what it is given', async () => {
    const fieldOf = async (body) => {
      const res = await call('post', '/habits', { name: 'Reading', type: 'BUILD', startDate: '2027-01-08', ...body }, { status: 400 });
      return res.errors.map((error) => error.field.split('.')[0]);
    };
    assert.deepEqual(await fieldOf({ name: '  ' }), ['name']);
    assert.deepEqual(await fieldOf({ type: 'OTHER' }), ['type']);
    assert.deepEqual(await fieldOf({ weekdays: [] }), ['weekdays']);
    assert.deepEqual(await fieldOf({ weekdays: [1, 1] }), ['weekdays']);
    assert.deepEqual(await fieldOf({ weekdays: [8] }), ['weekdays']);
    assert.deepEqual(await fieldOf({ startDate: '2027-02-30' }), ['startDate']);
    assert.deepEqual(await fieldOf({ startDate: '2026-12-31' }), ['startDate'], 'a closed year');
    assert.deepEqual(await fieldOf({ startDate: '2029-01-01' }), ['startDate']);
    await call('put', `/habits/${'a'.repeat(24)}/check-ins/2027-13-01`, { result: 'SUCCESSFUL' }, { status: 400 });
    await call('put', `/habits/nope/check-ins/2027-01-01`, { result: 'SUCCESSFUL' }, { status: 400 });
  });

  test('a form sent twice creates one habit', async () => {
    const body = { name: 'Reading', type: 'BUILD', startDate: '2027-01-08', requestId: 'same-form-1' };
    const [first, second] = [await ok('post', '/habits', body), await ok('post', '/habits', body)];
    assert.equal(first.id, second.id);
    assert.equal((await getYear()).habits.length, 1);
  });

  test('forgotten days are recorded later and count on their own dates', async () => {
    const { id } = await addHabit();
    for (const day of ['01', '02', '03', '04', '08']) await checkIn(id, `2027-01-${day}`);
    let [habit] = (await getYear()).habits;
    assert.deepEqual([habit.stats.currentStreak, habit.stats.longestStreak, habit.stats.unrecorded], [1, 4, 3]);

    await checkIn(id, '2027-01-07');
    await checkIn(id, '2027-01-05');
    habit = await checkIn(id, '2027-01-06');
    assert.deepEqual([habit.stats.currentStreak, habit.stats.longestStreak, habit.stats.unrecorded], [8, 8, 0]);
    assert.equal(habit.days.slice(0, 9), 'SSSSSSSSC');
  });

  test('a reason is optional, and kept only for unsuccessful days', async () => {
    const { id } = await addHabit({ name: 'Avoid Alcohol', type: 'QUIT' });
    await checkIn(id, '2027-01-06', 'UNSUCCESSFUL');
    await checkIn(id, '2027-01-07', 'SUCCESSFUL', 'not a reason');
    const habit = await checkIn(id, '2027-01-08', 'UNSUCCESSFUL', ' Birthday occasion ');
    assert.deepEqual(habit.reasons, { '2027-01-08': 'Birthday occasion' });
    assert.equal(habit.days.slice(5, 8), 'FSF');
    assert.ok(Math.abs(habit.stats.successRate - 100 / 3) < 1e-9);
  });

  test('a saved check-in is permanent', async () => {
    const { id } = await addHabit({ name: 'Avoid Alcohol', type: 'QUIT' });
    await checkIn(id, '2027-01-05'); // a forgotten day is locked in the same way
    await checkIn(id, '2027-01-08', 'UNSUCCESSFUL', 'Friends');
    const saved = await HabitCheckIn.find().sort({ date: 1 }).lean();

    for (const [date, body] of [
      ['2027-01-08', { result: 'SUCCESSFUL' }],
      ['2027-01-08', { result: 'UNSUCCESSFUL', reason: 'Another reason' }],
      ['2027-01-08', { result: 'UNSUCCESSFUL' }],
      ['2027-01-05', { result: 'UNSUCCESSFUL', reason: 'Changed my mind' }]
    ]) {
      const res = await call('put', `/habits/${id}/check-ins/${date}`, body, { status: 409 });
      assert.match(res.message, /already saved/);
    }
    for (const method of ['delete', 'patch', 'post']) await call(method, `/habits/${id}/check-ins/2027-01-08`, { result: 'SUCCESSFUL' }, { status: 404 });
    await HabitCheckIn.updateOne({ _id: saved[1]._id }, { $set: { result: 'SUCCESSFUL', reason: '' } }); // the model refuses too

    // Nothing was touched, not even a timestamp, apart from that of the direct update
    const now = await HabitCheckIn.find().sort({ date: 1 }).lean();
    assert.deepEqual(now[0], saved[0]);
    assert.deepEqual([now[1].result, now[1].reason, now.length], ['UNSUCCESSFUL', 'Friends', 2]);
  });

  test('the description can still change after a check-in, without touching the history', async () => {
    const { id } = await addHabit({ type: 'QUIT', description: 'Old' });
    const before = await checkIn(id, '2027-01-08', 'UNSUCCESSFUL', 'Friends');
    const after = await ok('patch', `/habits/${id}`, { description: ' New words ' });
    assert.deepEqual(after, { ...before, description: 'New words' });
    assert.equal((await ok('patch', `/habits/${id}`, { description: '' })).description, '');
  });

  test('there is one check-in per habit and date, and the first of several at the same moment stays', async () => {
    const { id } = await addHabit();
    const results = Array.from({ length: 8 }, (_, index) => (index % 2 ? 'SUCCESSFUL' : 'UNSUCCESSFUL'));
    const answers = await Promise.all(results.map((result) => call('put', `/habits/${id}/check-ins/2027-01-08`, { result })));
    const winners = results.filter((_, index) => answers[index].success);
    const saved = await HabitCheckIn.find({ habitId: id }).lean();
    assert.equal(saved.length, 1);
    assert.deepEqual(winners, [saved[0].result], 'only the saved one was reported as saved');
    assert.deepEqual([saved[0].date, saved[0].year], ['2027-01-08', 2027]);
    const { _id, ...copy } = saved[0];
    await assert.rejects(HabitCheckIn.create(copy), { code: 11000 });
  });

  test('only scheduled days from the start until today can be recorded', async () => {
    const { id } = await addHabit({ startDate: '2027-01-04', weekdays: [1, 3, 5] });
    const refused = async (date) => (await call('put', `/habits/${id}/check-ins/${date}`, { result: 'SUCCESSFUL' }, { status: 400 })).errors[0].message;
    assert.match(await refused('2027-01-01'), /starts on/);
    assert.match(await refused('2027-01-05'), /not scheduled/);
    assert.match(await refused('2027-01-11'), /not come yet/);
    assert.equal(await HabitCheckIn.countDocuments(), 0);
  });

  test('"today" is the date of the user, not of the server', async () => {
    const { id } = await addHabit();
    setNow('2027-01-08T20:00:00Z'); // already the 9th in India
    await call('put', `/habits/${id}/check-ins/2027-01-09`, { result: 'SUCCESSFUL' }, { status: 400 });
    await call('put', `/habits/${id}/check-ins/2027-01-09`, { result: 'SUCCESSFUL' }, { status: 200, clientDate: '2027-01-09' });
    await call('put', `/habits/${id}/check-ins/2027-03-01`, { result: 'SUCCESSFUL' }, { status: 400, clientDate: '2027-03-01' });
  });

  test('new weekdays apply from today and never to a day already recorded', async () => {
    const { id } = await addHabit();
    await checkIn(id, '2027-01-02'); // Saturday
    let habit = await ok('patch', `/habits/${id}`, { name: 'Walk', weekdays: [1, 2, 3, 4] });
    assert.deepEqual([habit.name, habit.weekdays], ['Walk', [1, 2, 3, 4]]);
    assert.equal(habit.days.slice(0, 11), 'USUUUUUNNNC', 'until the 7th as before, from Friday the 8th with the new days');

    await ok('patch', `/habits/${id}`, { weekdays: EVERY_DAY });
    await checkIn(id, '2027-01-08');
    habit = await ok('patch', `/habits/${id}`, { weekdays: [1, 2, 3, 4] });
    assert.equal(habit.days.slice(6, 11), 'USNNC', 'the recorded Friday stays');
  });

  test('before its first check-in a habit can still be set up from its start', async () => {
    const { id } = await addHabit();
    const habit = await ok('patch', `/habits/${id}`, { type: 'QUIT', startDate: '2027-01-04', weekdays: [1, 3, 5] });
    assert.deepEqual([habit.type, habit.startDate], ['QUIT', '2027-01-04']);
    assert.equal(habit.days.slice(0, 8), 'XXXUNUNP');
  });

  test('recorded days protect the type and the start date', async () => {
    const { id } = await addHabit();
    await checkIn(id, '2027-01-03');
    const refused = async (body) => (await call('patch', `/habits/${id}`, body, { status: 400 })).errors.map((error) => error.field);
    assert.deepEqual(await refused({ type: 'QUIT' }), ['type']);
    assert.deepEqual(await refused({ startDate: '2027-01-04' }), ['startDate']);
    assert.equal((await ok('patch', `/habits/${id}`, { startDate: '2027-01-03', type: 'BUILD' })).days.slice(0, 4), 'XXSU');
  });

  test('deleting a habit removes it with its check-ins, and leaves others alone', async () => {
    const [walking, reading] = [await addHabit(), await addHabit({ name: 'Reading' })];
    await checkIn(walking.id, '2027-01-08');
    await checkIn(reading.id, '2027-01-08', 'UNSUCCESSFUL');
    assert.equal((await ok('delete', `/habits/${walking.id}`)).isHistoryKept, false);
    const { habits } = await getYear();
    assert.deepEqual(habits.map((habit) => [habit.name, habit.stats.unsuccessful]), [['Reading', 1]]);
    assert.equal(await HabitCheckIn.countDocuments(), 1);
  });

  test("another user's habits cannot be seen or changed", async () => {
    const { id } = await addHabit();
    await checkIn(id, '2027-01-08');
    const other = await signIn('someone');
    assert.deepEqual((await getYear(2027, { as: other })).habits, []);
    await call('patch', `/habits/${id}`, { name: 'Mine now' }, { as: other, status: 404 });
    await call('delete', `/habits/${id}`, undefined, { as: other, status: 404 });
    await call('put', `/habits/${id}/check-ins/2027-01-07`, { result: 'SUCCESSFUL' }, { as: other, status: 404 });
    const [habit] = (await getYear()).habits;
    assert.deepEqual([habit.name, habit.stats.successful], ['Daily Walking', 1]);
  });

  describe('when a new year begins', () => {
    let id;
    beforeEach(async () => {
      setNow('2027-12-31T12:00:00Z');
      cookie = await signIn('ayush'); // the session of January has expired
      ({ id } = await addHabit({ startDate: '2027-12-29', description: 'Every evening' }));
      for (const day of ['29', '30', '31']) await checkIn(id, `2027-12-${day}`);
      setNow('2028-01-01T12:00:00Z');
    });

    test('the same habit goes on, with a fresh heatmap, counts and streak', async () => {
      const { year, canEdit, firstYear, habits } = await getYear();
      assert.deepEqual([year, canEdit, firstYear, habits.length], [2028, true, 2027, 1]);
      const [habit] = habits;
      assert.deepEqual([habit.id, habit.name, habit.description, habit.type, habit.weekdays], [id, 'Daily Walking', 'Every evening', 'BUILD', EVERY_DAY]);
      assert.equal(habit.days, `P${'C'.repeat(365)}`);
      assert.deepEqual(habit.stats, { successful: 0, unsuccessful: 0, unrecorded: 0, successRate: null, currentStreak: 0, longestStreak: 0 });
      assert.equal((await checkIn(id, '2028-01-01')).stats.currentStreak, 1, 'the old streak is not continued');
      assert.equal(await HabitCheckIn.countDocuments({ year: 2028 }), 1);
    });

    test('the old year stays readable and cannot be changed', async () => {
      await call('put', `/habits/${id}/check-ins/2027-12-31`, { result: 'UNSUCCESSFUL' }, { status: 403 });
      await call('patch', `/habits/${id}`, { startDate: '2028-01-01' }, { status: 400 });
      await ok('patch', `/habits/${id}`, { weekdays: [1] }); // a Monday-only habit from now on
      const old = await getYear(2027);
      assert.equal(old.canEdit, false);
      assert.equal(old.habits[0].days.slice(-4), 'XSSS');
      assert.deepEqual([old.habits[0].stats.currentStreak, old.habits[0].stats.longestStreak, old.habits[0].stats.successRate], [3, 3, 100]);
      await call('get', '', undefined, { query: { year: 2029 }, status: 400 });
    });

    test('deleting the habit can keep its closed years', async () => {
      await checkIn(id, '2028-01-01');
      assert.equal((await ok('delete', `/habits/${id}`)).isHistoryKept, true);
      assert.deepEqual((await getYear(2028)).habits, []);
      const [old] = (await getYear(2027)).habits;
      assert.deepEqual([old.lastYear, old.stats.successful], [2027, 3]);
      await call('put', `/habits/${id}/check-ins/2028-01-01`, { result: 'SUCCESSFUL' }, { status: 403 });
      await call('patch', `/habits/${id}`, { name: 'Back' }, { status: 403 });

      await ok('delete', `/habits/${id}`, undefined, { query: { history: 'delete' } });
      assert.deepEqual((await getYear(2027)).habits, []);
      assert.equal(await HabitCheckIn.countDocuments(), 0);
    });
  });

  test('a habit planned for next year is listed now, and starts then', async () => {
    setNow('2027-12-30T12:00:00Z');
    cookie = await signIn('ayush');
    const { id, days } = await addHabit({ startDate: '2028-01-01' });
    assert.equal(days, 'X'.repeat(365));
    assert.deepEqual((await getYear()).habits.map((habit) => habit.id), [id]);
    await call('put', `/habits/${id}/check-ins/2027-12-30`, { result: 'SUCCESSFUL' }, { status: 400 });
    setNow('2028-01-01T12:00:00Z');
    assert.deepEqual((await getYear(2027)).habits, [], 'it was never tracked in 2027');
    assert.equal((await getYear()).habits[0].days[0], 'P');
  });

  test('the check-ins of a year are found with an index', async () => {
    await checkIn((await addHabit()).id, '2027-01-08');
    const { spaceId, userId } = await Habit.findOne().lean();
    const plan = JSON.stringify(await HabitCheckIn.find({ spaceId, userId, year: 2027 }).explain('queryPlanner'));
    assert.match(plan, /IXSCAN/);
    assert.doesNotMatch(plan, /COLLSCAN/);
  });
});
