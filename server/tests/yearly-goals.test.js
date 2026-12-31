import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, mock, test } from 'node:test';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { YearlyGoal } from '../src/models/yearly-goal.model.js';
import { YearlyGoalItem } from '../src/models/yearly-goal-item.model.js';
import { buildGoalTree, getYearAccess, resolveStatus, summarizeYear } from '../src/utils/goal-progress.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

// ---------------------------------------------------------------------------------------------
// Rules, with fixed dates
// ---------------------------------------------------------------------------------------------

describe('Yearly Goals - Progress rules', () => {
  const today = '2026-06-15';
  const goal = { _id: 'g', title: 'Learn Driving', year: 2026 };
  let nextId = 0;
  const at = (date, time) => ({ date, time });
  /** Nested spec -> flat items. true or at(...) = completed leaf, false = open leaf, array = children. */
  const flatten = (spec, parentId = null) =>
    spec.flatMap((node) => {
      const _id = `i${++nextId}`;
      const level = 'TASK';
      if (Array.isArray(node)) return [{ _id, parentId, level }, ...flatten(node, _id)];
      const done = node === true ? at('2026-03-01', '10:00') : node;
      return [{ _id, parentId, level, completedDate: done.date || null, completedTime: done.time || null }];
    });
  const tree = (...spec) => buildGoalTree(goal, flatten(spec), today);
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

  test('one of four subtasks is 25% of its task', () => {
    const { children, progress } = tree([true, false, false, false]);
    assert.equal(children[0].progress, 25);
    assert.equal(progress, 25);
  });

  test('one of three mini-tasks in one of four subtasks is 8.33% of the task', () => {
    const [task] = tree([[true, false, false], false, false, false]).children;
    near(task.children[0].progress, 100 / 3);
    near(task.progress, 25 / 3);
  });

  test('each of three tasks is a third of the goal, however much is inside it', () => {
    near(tree(true, [false, false, false, false, false], false).progress, 100 / 3);
    near(tree([[true, true], [true, false]], false, false).progress, 25);
    // Counting every leaf the same would give 5 of 6 here
    near(tree([true, true, true, true, true], false).progress, 50);
  });

  test('sevenths and other fractions still end at exactly 100', () => {
    for (const count of [3, 6, 7, 9, 11, 13]) {
      const complete = tree(...Array.from({ length: count }, () => Array(count).fill(true)));
      assert.equal(complete.progress, 100);
      assert.equal(complete.isCompleted, true);
    }
  });

  test('parents complete only when every descendant is, on the date of the last one', () => {
    const open = tree([[true, true], [true, false]], true);
    assert.equal(open.children[0].children[0].isCompleted, true);
    assert.equal(open.children[0].isCompleted, false);
    assert.equal(open.isCompleted, false);
    assert.equal(open.completedDate, null);

    const done = tree([at('2026-05-02', '18:30'), at('2026-05-02', '09:00')], at('2026-01-04', '23:00'));
    assert.equal(done.isCompleted, true);
    assert.deepEqual([done.completedDate, done.completedTime], ['2026-05-02', '18:30']);
  });

  test('a goal without tasks is 0% and not completed', () => {
    const empty = tree();
    assert.deepEqual([empty.progress, empty.isCompleted, empty.status], [0, false, 'ACTIVE']);
  });

  test('a completion left on an item that has children is ignored', () => {
    const items = flatten([[false]]);
    items[0].completedDate = '2026-03-01';
    items[0].completedTime = '10:00';
    assert.equal(buildGoalTree(goal, items, today).isCompleted, false);
  });

  test('status comes from completion, target date and year', () => {
    const status = (item) => resolveStatus({ isCompleted: false, targetDate: null, year: 2026, ...item }, today);
    assert.equal(status({}), 'ACTIVE');
    assert.equal(status({ targetDate: '2026-06-16' }), 'PENDING');
    assert.equal(status({ targetDate: today }), 'PENDING', 'due today is not late yet');
    assert.equal(status({ targetDate: '2026-06-14' }), 'INCOMPLETE');
    assert.equal(status({ targetDate: '2026-06-14', isCompleted: true }), 'COMPLETED');
    assert.equal(status({ year: 2025 }), 'INCOMPLETE', 'the year ended first');
  });

  test('the year overview averages its goals', () => {
    const overview = summarizeYear([tree(true, false), tree([true]), tree()]);
    assert.deepEqual(overview, { totalGoals: 3, completedGoals: 1, activeGoals: 2, totalTasks: 3, completedTasks: 2, progress: 50 });
    assert.equal(summarizeYear([]).progress, 0);
    assert.equal(summarizeYear([tree(true), tree([true, true, true])]).progress, 100);
  });

  test('a year is open during it, then takes only completions until January 3', () => {
    const access = (day) => {
      const { hasStarted, canEdit, canComplete } = getYearAccess(2026, day);
      return [hasStarted, canEdit, canComplete];
    };
    assert.deepEqual(access('2025-12-31'), [false, false, false]);
    assert.deepEqual(access('2026-01-01'), [true, true, true]);
    assert.deepEqual(access('2026-12-31'), [true, true, true]);
    assert.deepEqual(access('2027-01-01'), [true, false, true]);
    assert.deepEqual(access('2027-01-03'), [true, false, true]);
    assert.deepEqual(access('2027-01-04'), [true, false, false]);
    assert.deepEqual(access('2028-01-02'), [true, false, false]);
    assert.equal(getYearAccess(2026, '2027-01-02').completionDeadline, '2027-01-03');
    assert.equal(getYearAccess(2026, '2026-12-31').completionDeadline, null);
  });
});

// ---------------------------------------------------------------------------------------------
// API. The clock is fixed, so nothing depends on the day the tests run.
// ---------------------------------------------------------------------------------------------

describe('Yearly Goals - API', () => {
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

  async function call(method, path, body, { status, clientDate = localToday(), as = cookie } = {}) {
    const req = request(app)[method](`/api/yearly-goals${path}`).query({ clientDate });
    if (as) req.set('Cookie', as);
    const res = await req.send(body);
    if (status) assert.equal(res.status, status, `${method} ${path}: ${JSON.stringify(res.body)}`);
    return res.body;
  }
  const ok = async (method, path, body, options) => {
    const res = await call(method, path, body, options);
    assert.equal(res.success, true, `${method} ${path}: ${JSON.stringify(res)}`);
    return res.data;
  };
  const last = (nodes) => nodes[nodes.length - 1];
  const addGoal = (title, extra) => ok('post', '/goals', { title, ...extra });
  const addTask = async (goalId, title, extra) => last((await ok('post', `/goals/${goalId}/tasks`, { title, ...extra })).children);
  const find = (node, id) => (node.id === id ? node : node.children.map((child) => find(child, id)).find(Boolean));
  const addChild = async (parentId, title, extra) =>
    last(find(await ok('post', `/items/${parentId}/children`, { title, ...extra }), parentId).children);
  const complete = (id, date = localToday(), time = '09:00') => ok('post', `/items/${id}/completion`, { date, time });
  const reopen = (id) => ok('delete', `/items/${id}/completion`);

  before(setupTestDatabase);
  after(teardownTestDatabase);
  beforeEach(async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date('2026-06-15T12:00:00Z') });
    await clearTestDatabase();
    cookie = await signIn('ayush');
  });
  afterEach(() => mock.timers.reset());

  test('needs a signed-in user', async () => {
    await call('get', '', undefined, { as: null, status: 401 });
    await call('post', '/goals', { title: 'x' }, { as: null, status: 401 });
  });

  test('a new account opens an empty workspace for the current year', async () => {
    const data = await ok('get', '');
    assert.equal(data.year, 2026);
    assert.deepEqual([data.canEdit, data.canComplete, data.completionDeadline], [true, true, null]);
    assert.deepEqual(data.goals, []);
    assert.equal(data.overview.progress, 0);
    assert.deepEqual(await ok('get', '/years'), { currentYear: 2026, years: [2026] });
  });

  test('builds the four levels and refuses a fifth', async () => {
    const goal = await addGoal('Learn Driving', { description: 'This year for sure', targetDate: '2026-12-01' });
    assert.deepEqual([goal.year, goal.description, goal.targetDate, goal.status], [2026, 'This year for sure', '2026-12-01', 'PENDING']);
    const rules = await addTask(goal.id, 'Learn Traffic Rules');
    await addTask(goal.id, "Get Learner's Licence");
    const signs = await addChild(rules.id, 'Study Road Signs');
    await addChild(rules.id, 'Study Traffic Rules');
    const warning = await addChild(signs.id, 'Learn warning signs');
    await addChild(signs.id, 'Learn mandatory signs');
    assert.deepEqual([rules.level, signs.level, warning.level], ['TASK', 'SUBTASK', 'MINI_TASK']);

    const refused = await call('post', `/items/${warning.id}/children`, { title: 'Too deep' }, { status: 400 });
    assert.match(refused.message, /mini-task cannot contain/i);

    const { goals, overview } = await ok('get', '');
    assert.deepEqual(goals[0].children.map((task) => task.title), ['Learn Traffic Rules', "Get Learner's Licence"]);
    assert.deepEqual(goals[0].children[0].children[0].children.map((mini) => mini.title), ['Learn warning signs', 'Learn mandatory signs']);
    assert.equal(overview.totalTasks, 2, 'only Tasks are counted as tasks');
  });

  test('the level and year sent by a client are ignored, and the database refuses a wrong hierarchy', async () => {
    const goal = await addGoal('Guitar', { year: 2030 });
    assert.equal(goal.year, 2026);
    const task = await addTask(goal.id, 'Chords', { level: 'MINI_TASK', year: 2020, parentId: goal.id });
    assert.equal(task.level, 'TASK');
    const saved = await YearlyGoalItem.findById(task.id).lean();
    const { _id, requestId, ...fields } = saved;
    await assert.rejects(YearlyGoalItem.create({ ...fields, parentId: _id }), /needs a parent/);
    await assert.rejects(YearlyGoalItem.create({ ...fields, level: 'SUBTASK' }), /needs a parent/);
    await assert.rejects(YearlyGoalItem.create({ ...fields, level: 'MICRO', parentId: _id }), /Invalid level/);
  });

  test('completing mini-tasks moves progress up to the goal, and reopening moves it back', async () => {
    const goal = await addGoal('Learn Driving');
    const rules = await addTask(goal.id, 'Rules');
    const practice = await addTask(goal.id, 'Practice');
    const signs = await addChild(rules.id, 'Signs');
    const speed = await addChild(rules.id, 'Speed limits');
    const minis = [];
    for (const title of ['Warning', 'Mandatory', 'Information']) minis.push(await addChild(signs.id, title));

    let state = await complete(minis[0].id);
    assert.equal(Math.round(find(state, signs.id).progress * 100), 3333);
    assert.equal(Math.round(find(state, rules.id).progress * 100), 1667);
    assert.equal(Math.round(state.progress * 100), 833);

    await complete(minis[1].id);
    state = await complete(minis[2].id);
    assert.equal(find(state, signs.id).isCompleted, true, 'the subtask completes itself');
    assert.equal(find(state, rules.id).isCompleted, false);
    assert.equal(state.progress, 25);

    state = await complete(speed.id);
    assert.equal(find(state, rules.id).status, 'COMPLETED');
    assert.equal(state.isCompleted, false);
    assert.equal(state.progress, 50);

    state = await complete(practice.id);
    assert.deepEqual([state.isCompleted, state.progress, state.status], [true, 100, 'COMPLETED']);
    assert.deepEqual((await ok('get', '')).overview, {
      totalGoals: 1, completedGoals: 1, activeGoals: 0, totalTasks: 2, completedTasks: 2, progress: 100
    });

    state = await reopen(minis[1].id);
    assert.equal(find(state, minis[1].id).completedDate, null);
    for (const id of [signs.id, rules.id, goal.id]) assert.equal(find(state, id).isCompleted, false);
    assert.equal(find(state, practice.id).isCompleted, true, 'other tasks are untouched');
    assert.equal(Math.round(state.progress * 100), 9167);
  });

  test('a parent cannot be completed or reopened by hand', async () => {
    const goal = await addGoal('Goal');
    const task = await addTask(goal.id, 'Task');
    const subtask = await addChild(task.id, 'Subtask');
    await call('post', `/items/${task.id}/completion`, { date: localToday(), time: '10:00' }, { status: 400 });
    await complete(subtask.id);
    await call('delete', `/items/${task.id}/completion`, undefined, { status: 400 });
    assert.equal((await ok('get', '')).goals[0].isCompleted, true);
  });

  test('adding to a completed item reopens it, and removing the last child leaves it unfinished', async () => {
    const goal = await addGoal('Goal');
    const task = await addTask(goal.id, 'Task');
    assert.equal((await complete(task.id)).isCompleted, true);
    const subtask = await addChild(task.id, 'One more thing');
    let state = (await ok('get', '')).goals[0];
    assert.deepEqual([state.isCompleted, state.progress], [false, 0]);
    state = await ok('delete', `/items/${subtask.id}`);
    assert.deepEqual([state.children[0].isCompleted, state.isCompleted], [false, false]);
  });

  test('deleting the last unfinished child completes the parent', async () => {
    const goal = await addGoal('Goal');
    const done = await addTask(goal.id, 'Done');
    const open = await addTask(goal.id, 'Open');
    await complete(done.id);
    assert.equal((await ok('delete', `/items/${open.id}`)).isCompleted, true);
  });

  test('completion keeps the chosen date and time, and rejects impossible ones', async () => {
    const goal = await addGoal('Goal');
    const task = await addTask(goal.id, 'Task');
    const path = `/items/${task.id}/completion`;
    const cases = [
      [{ time: '10:00' }, 'date'],
      [{ date: '2026-02-30', time: '10:00' }, 'date'],
      [{ date: '2026-06-16', time: '10:00' }, 'date'],
      [{ date: '2025-12-31', time: '10:00' }, 'date'],
      [{ date: '2026-06-01' }, 'time'],
      [{ date: '2026-06-01', time: '24:00' }, 'time']
    ];
    for (const [body, field] of cases) {
      const res = await call('post', path, body, { status: 400 });
      assert.equal(res.errors[0].field, field, JSON.stringify(body));
    }

    const state = await complete(task.id, '2026-02-03', '18:45');
    assert.deepEqual([state.children[0].completedDate, state.children[0].completedTime], ['2026-02-03', '18:45']);
    assert.deepEqual([state.completedDate, state.completedTime], ['2026-02-03', '18:45']);
    await complete(task.id, '2026-02-03', '18:45'); // a retried save changes nothing
    await call('post', path, { date: '2026-03-03', time: '18:45' }, { status: 409 });
  });

  test("the day and the year follow the user's own clock", async () => {
    setNow('2026-12-31T19:00:00Z'); // already 00:30 on January 1 in India
    cookie = await signIn('traveller');
    assert.equal((await ok('get', '', undefined, { clientDate: '2027-01-01' })).year, 2027);
    assert.equal((await ok('get', '', undefined, { clientDate: '2026-12-31' })).year, 2026);
    assert.equal((await ok('get', '', undefined, { clientDate: '2031-01-01' })).year, 2026, 'a made-up date is not trusted');
    assert.equal((await ok('post', '/goals', { title: 'New year' }, { clientDate: '2027-01-01' })).year, 2027);
  });

  test('titles, notes and target dates can be edited; other values are rejected', async () => {
    const goal = await addGoal('Goal');
    const task = await addTask(goal.id, 'Task', { targetDate: '2026-06-01' });
    assert.equal(task.status, 'INCOMPLETE');
    let state = await ok('patch', `/items/${task.id}`, { title: 'Renamed', description: 'It was hard', targetDate: '2026-07-01' });
    assert.deepEqual(
      [state.children[0].title, state.children[0].description, state.children[0].status],
      ['Renamed', 'It was hard', 'PENDING']
    );
    state = await ok('patch', `/items/${task.id}`, { targetDate: null });
    assert.deepEqual([state.children[0].targetDate, state.children[0].status, state.children[0].title], [null, 'ACTIVE', 'Renamed']);
    assert.equal((await ok('patch', `/goals/${goal.id}`, { title: 'New goal title' })).title, 'New goal title');

    const cases = [
      [{ title: '  ' }, 'title'],
      [{ title: 'x'.repeat(201) }, 'title'],
      [{ description: 'x'.repeat(2001) }, 'description'],
      [{ targetDate: '2026-02-30' }, 'targetDate'],
      [{ targetDate: '2027-01-01' }, 'targetDate']
    ];
    for (const [body, field] of cases) {
      for (const path of [`/items/${task.id}`, `/goals/${goal.id}`]) {
        assert.equal((await call('patch', path, body, { status: 400 })).errors[0].field, field);
      }
    }
    await call('patch', `/items/${task.id}`, {}, { status: 400 });
    await call('post', '/goals', { title: '' }, { status: 400 });
    await call('patch', '/items/not-an-id', { title: 'x' }, { status: 400 });
  });

  test('deleting removes everything inside and nothing else', async () => {
    const goal = await addGoal('Goal');
    const other = await addGoal('Other');
    await addTask(other.id, 'Stays');
    const task = await addTask(goal.id, 'Task');
    await addTask(goal.id, 'Second');
    const subtask = await addChild(task.id, 'Subtask');
    await addChild(subtask.id, 'Mini');
    await ok('delete', `/items/${task.id}`);
    assert.equal(await YearlyGoalItem.countDocuments(), 2);
    assert.deepEqual(await ok('delete', `/goals/${goal.id}`), { id: goal.id, deletedItems: 1 });
    const { goals } = await ok('get', '');
    assert.deepEqual(goals.map((item) => [item.title, item.children.length]), [['Other', 1]]);
    await call('delete', `/goals/${goal.id}`, undefined, { status: 404 });
  });

  test('a repeated submit is saved once', async () => {
    const goal = { title: 'Goal', requestId: 'same-submit-1' };
    const saved = await Promise.all([1, 2, 3].map(() => ok('post', '/goals', goal)));
    assert.equal(new Set(saved.map((item) => item.id)).size, 1);
    const task = { title: 'Task', requestId: 'same-submit-2' };
    await Promise.all([1, 2, 3].map(() => ok('post', `/goals/${saved[0].id}/tasks`, task)));
    assert.equal((await ok('get', '')).goals[0].children.length, 1);
  });

  test('a reflection is optional, belongs to the goal, and needs the goal to be completed', async () => {
    const goal = await addGoal('Goal');
    const task = await addTask(goal.id, 'Task');
    const path = `/goals/${goal.id}/reflection`;
    await call('put', path, { reflection: 'Too early' }, { status: 400 });
    const state = await complete(task.id);
    assert.deepEqual([state.isCompleted, state.reflection], [true, ''], 'completed without a reflection');
    assert.equal((await ok('put', path, { reflection: ' I can drive! ' })).reflection, 'I can drive!');
    await call('put', path, { reflection: 'x'.repeat(5001) }, { status: 400 });
    assert.equal((await reopen(task.id)).reflection, 'I can drive!', 'kept if the goal is reopened');
    assert.equal((await ok('put', path, { reflection: '' })).reflection, '');
  });

  test('another user cannot see or change anything', async () => {
    const goal = await addGoal('Private');
    const task = await addTask(goal.id, 'Task');
    const as = await signIn('stranger');
    assert.deepEqual((await ok('get', '', undefined, { as })).goals, []);
    const attempts = [
      ['patch', `/goals/${goal.id}`, { title: 'Mine' }],
      ['delete', `/goals/${goal.id}`],
      ['put', `/goals/${goal.id}/reflection`, { reflection: 'x' }],
      ['post', `/goals/${goal.id}/tasks`, { title: 'x' }],
      ['post', `/items/${task.id}/children`, { title: 'x' }],
      ['patch', `/items/${task.id}`, { title: 'x' }],
      ['delete', `/items/${task.id}`],
      ['post', `/items/${task.id}/completion`, { date: localToday(), time: '10:00' }],
      ['delete', `/items/${task.id}/completion`]
    ];
    for (const [method, path, body] of attempts) await call(method, path, body, { as, status: 404 });
    const [mine] = (await ok('get', '')).goals;
    assert.deepEqual([mine.title, mine.children[0].title, mine.progress], ['Private', 'Task', 0]);
  });

  describe('after the year ends', () => {
    let goal;
    let done;
    let open;
    let nested;

    beforeEach(async () => {
      setNow('2026-12-30T12:00:00Z');
      cookie = await signIn('planner');
      goal = await addGoal('Learn Driving');
      done = await addTask(goal.id, 'Done');
      open = await addTask(goal.id, 'Open');
      nested = await addChild(open.id, 'Nested');
      await complete(done.id);
    });

    const everyEdit = () => [
      ['patch', `/goals/${goal.id}`, { title: 'x' }],
      ['delete', `/goals/${goal.id}`],
      ['put', `/goals/${goal.id}/reflection`, { reflection: 'x' }],
      ['post', `/goals/${goal.id}/tasks`, { title: 'x' }],
      ['post', `/items/${open.id}/children`, { title: 'x' }],
      ['patch', `/items/${open.id}`, { title: 'x' }],
      ['delete', `/items/${open.id}`],
      ['delete', `/items/${done.id}/completion`]
    ];

    test('the new year is empty and the old one stays readable', async () => {
      setNow('2027-01-01T06:00:00Z');
      const current = await ok('get', '');
      assert.deepEqual([current.year, current.goals.length, current.canEdit], [2027, 0, true]);
      assert.deepEqual(await ok('get', '/years'), { currentYear: 2027, years: [2027, 2026] });
      const previous = await ok('get', '?year=2026');
      assert.deepEqual([previous.canEdit, previous.canComplete, previous.completionDeadline], [false, true, '2027-01-03']);
      assert.equal(previous.goals[0].status, 'INCOMPLETE');
      assert.equal(previous.overview.progress, 50);
      const fresh = await addGoal('2027 goal');
      assert.equal(fresh.year, 2027);
      assert.equal((await ok('get', '?year=2026')).goals.length, 1);
      await call('get', '?year=2028', undefined, { status: 400 });
      await call('get', '?year=abc', undefined, { status: 400 });
    });

    test('in the first three days only a completion dated in the old year is accepted', async () => {
      setNow('2027-01-03T12:00:00Z');
      for (const [method, path, body] of everyEdit()) {
        const res = await call(method, path, body, { status: 403 });
        assert.match(res.message, /2026 has ended/);
      }
      const path = `/items/${nested.id}/completion`;
      const late = await call('post', path, { date: '2027-01-02', time: '10:00' }, { status: 400 });
      assert.equal(late.errors[0].message, 'Completion date must be in 2026');
      const state = await complete(nested.id, '2026-12-31', '23:30');
      assert.deepEqual([state.isCompleted, state.completedDate, state.completedTime], [true, '2026-12-31', '23:30']);
    });

    test('from January 4 nothing can be changed', async () => {
      setNow('2027-01-04T12:00:00Z');
      const completion = ['post', `/items/${nested.id}/completion`, { date: '2026-12-31', time: '10:00' }];
      for (const [method, path, body] of [...everyEdit(), completion]) await call(method, path, body, { status: 403 });
      const previous = await ok('get', '?year=2026');
      assert.deepEqual([previous.canEdit, previous.canComplete], [false, false]);
      assert.deepEqual(previous.goals[0].children.map((task) => task.title), ['Done', 'Open']);
      assert.equal(await YearlyGoal.countDocuments({ year: 2027 }), 0, 'nothing was carried forward');
    });
  });
});
