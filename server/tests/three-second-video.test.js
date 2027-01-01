import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, before, beforeEach, describe, mock, test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import request from 'supertest';
import { mediaStore, stopMediaStore } from './fake-media-store.js';

// Small pieces, so that a short film already needs several. Read when the app is loaded, so
// everything that loads a part of it comes after this line.
process.env.THREE_SECOND_VIDEO_FILM_PART_MB = '0.05';
const { clearTestDatabase, setupTestDatabase, teardownTestDatabase } = await import('./setup.js');
const { colorsAt, makeVideo } = await import('./video-samples.js');
const { default: app } = await import('../src/app.js');
const { env } = await import('../src/config/env.js');
const { MediaCleanup } = await import('../src/models/media-cleanup.model.js');
const { ThreeSecondClip } = await import('../src/models/three-second-clip.model.js');
const { ThreeSecondYear } = await import('../src/models/three-second-year.model.js');
const { User } = await import('../src/models/user.model.js');
const { ClipProcessingService } = await import('../src/services/clip-processing.service.js');
const { MediaCleanupService } = await import('../src/services/media-cleanup.service.js');
const { ThreeSecondFilmService } = await import('../src/services/three-second-film.service.js');
const { findFfmpeg, inspectVideo } = await import('../src/utils/ffmpeg.js');
const { datesOfYear } = await import('../src/utils/habit-tracking.js');

const skip = (await findFfmpeg()) ? false : 'FFmpeg is not installed. Run npm install, or set FFMPEG_PATH.';
const API = '/api/three-second-video';
const FOLDER = '/my-chapters/three-second-video/';
const HOUR = 60 * 60 * 1000;
// One colour a month. January 2 gets its own, because it is filled in last.
const MONTH_COLORS = ['red', 'blue', 'lime', 'white', 'yellow', 'cyan', 'magenta', 'gray', 'red', 'blue', 'lime', 'white'];

describe('Three Second Video - API', { skip }, () => {
  let folder;
  let videos;
  let user;

  const setNow = (iso) => mock.timers.setTime(new Date(iso).getTime());
  const today = () => new Date().toISOString().slice(0, 10);

  async function signIn(name, isNew = true) {
    const post = (url, body) => request(app).post(`/api/auth/${url}`).set('x-bypass-test-ratelimit', 'true').send(body);
    if (isNew) await post('signup', { username: name, email: `${name}@example.com`, password: 'Password123!', spaceName: `${name} space`, accessCode: env.ACCESS_CODE });
    const res = await post('signin', { identifier: `${name}@example.com`, password: 'Password123!' });
    assert.equal(res.status, 200, res.body.message);
    return { cookie: res.headers['set-cookie'] };
  }

  const call = (method, url, account = user) =>
    request(app)[method](`${API}${url}`).query({ clientDate: today() }).set('Cookie', account.cookie);
  const send = (method, date, file, { account = user, ...fields } = {}) => {
    const req = call(method, `/clips/${date}`, account);
    for (const [key, value] of Object.entries(fields)) req.field(key, String(value));
    return req.attach('video', file);
  };
  const add = (date, file = videos.short, options) => send('post', date, file, options);
  const replace = (date, file = videos.blue, options) => send('put', date, file, options);
  const getYear = async (year, account) => (await call('get', `/${year ? `?year=${year}` : ''}`, account)).body.data;
  /** A cleanup that is already running makes a second call return early, so this waits for the result. */
  const finishCleanup = async () => {
    for (let check = 0; check < 200 && (await MediaCleanup.exists({})); check += 1) {
      await MediaCleanupService.run();
      await wait(20);
    }
    assert.equal(await MediaCleanup.countDocuments(), 0);
  };
  const temporaryFiles = async () => (await fs.readdir(os.tmpdir())).filter((name) => name.startsWith('three-second-video-'));

  before(async () => {
    await setupTestDatabase();
    await Promise.all([ThreeSecondClip.init(), ThreeSecondYear.init(), MediaCleanup.init()]);
    folder = await fs.mkdtemp(path.join(os.tmpdir(), 'tsv-api-'));
    videos = {
      short: await makeVideo(folder, 'short.mp4', { size: '320x180', seconds: 1, color: 'red' }),
      blue: await makeVideo(folder, 'blue.mp4', { size: '320x180', seconds: 1, color: 'blue' }),
      long: await makeVideo(folder, 'long.mp4', { size: '320x180', seconds: 6 })
    };
  });
  after(async () => {
    await fs.rm(folder, { recursive: true, force: true });
    await teardownTestDatabase();
    stopMediaStore();
  });
  beforeEach(async () => {
    // Only the date is fixed. Everything that waits keeps running.
    mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-03T10:00:00Z') });
    await clearTestDatabase();
    mediaStore.reset();
    user = await signIn('asha');
  });
  afterEach(async () => {
    mediaStore.failWith = () => undefined;
    await ThreeSecondFilmService.runPending();
    await finishCleanup();
    mock.timers.reset();
  });

  // --- Saving the video of a day -----------------------------------------------------------------

  test('saves a clip in the ImageKit folder, as a private file, with its details in MongoDB', async () => {
    const res = await add('2027-01-03', videos.long, { startTime: 2, duration: 3 });
    assert.equal(res.status, 201, res.body.message);
    assert.equal(res.body.data.clip.duration, 3);

    const [clip] = await ThreeSecondClip.find().lean();
    assert.equal(await ThreeSecondClip.countDocuments(), 1);
    assert.deepEqual([clip.date, clip.year, clip.duration, clip.width, clip.height], ['2027-01-03', 2027, 3, 1280, 720]);
    assert.ok(clip.imageKitFileId && clip.imageKitUrl && clip.uploadedAt instanceof Date && clip.fileSize > 0);
    assert.equal(mediaStore.files.size, 1, 'the full video is not stored');
    const [stored] = mediaStore.files.values();
    assert.match(stored.filePath, new RegExp(`^${FOLDER}2027-01-03-[0-9a-f]{24}\\.mp4$`));
    assert.equal(stored.isPrivate, true);

    const saved = path.join(folder, 'saved.mp4');
    await fs.writeFile(saved, stored.content);
    assert.equal((await inspectVideo(saved, 'mov')).duration, 3);
    assert.deepEqual(await temporaryFiles(), []);

    const text = JSON.stringify(await getYear());
    assert.ok(text.includes('ik-s='), 'signed addresses');
    assert.equal(text.includes(clip.imageKitFileId), false);
  });

  test('a video shorter than 3 seconds keeps its length', async () => {
    const res = await add('2027-01-03', videos.short);
    assert.equal(res.body.data.clip.duration, 1);
  });

  test('a missed day can be filled in later, and a day that has not come cannot', async () => {
    assert.equal((await add('2027-01-02')).status, 201);
    assert.equal((await add('2027-01-01')).status, 201);
    assert.equal((await add('2027-01-04')).status, 400);
    assert.equal((await add('2027-02-29')).status, 400, 'no such day');
    assert.deepEqual((await getYear()).clips.map((clip) => clip.date), ['2027-01-01', '2027-01-02']);
  });

  test('the day follows the calendar of the user, not of the server', async () => {
    setNow('2027-01-03T20:00:00Z'); // already January 4 in India
    const post = (clientDate) => request(app).post(`${API}/clips/2027-01-04`).query({ clientDate }).set('Cookie', user.cookie).attach('video', videos.short);
    assert.equal((await post('2027-01-03')).status, 400);
    assert.equal((await post('2027-01-04')).status, 201);
    assert.equal((await add('2027-02-01')).status, 400);
    assert.equal((await request(app).post(`${API}/clips/2027-02-01`).query({ clientDate: '2027-02-01' }).set('Cookie', user.cookie).attach('video', videos.short)).status, 400, 'a made-up date is ignored');
  });

  test('refuses wrong lengths and files that are not videos, and saves nothing', async () => {
    assert.equal((await add('2027-01-03', videos.long, { duration: 3.5 })).status, 400);
    assert.equal((await add('2027-01-03', videos.long, { startTime: -1 })).status, 400);
    assert.equal((await add('2027-01-03', videos.long, { startTime: 60 })).status, 400);
    const text = path.join(folder, 'fake.mp4');
    await fs.writeFile(text, 'this is only text, whatever its name says');
    assert.equal((await add('2027-01-03', text)).status, 415);
    assert.equal((await call('post', '/clips/2027-01-03').field('duration', '3')).status, 400, 'no file');
    assert.equal(await ThreeSecondClip.countDocuments(), 0);
    assert.equal(mediaStore.files.size, 0);
    assert.deepEqual(await temporaryFiles(), []);
  });

  // --- One video per day ---------------------------------------------------------------------------

  test('a day never gets two videos, also not at the same moment', async () => {
    const results = await Promise.all([add('2027-01-03'), add('2027-01-03', videos.blue), add('2027-01-03')]);
    assert.deepEqual(results.map((res) => res.status).sort(), [201, 409, 409]);
    assert.equal((await add('2027-01-03')).status, 409);
    await finishCleanup();
    assert.equal(await ThreeSecondClip.countDocuments(), 1);
    assert.equal(mediaStore.files.size, 1, 'the others were removed from ImageKit');
  });

  test('all clips of a year share the shape chosen with the first one', async () => {
    assert.equal((await add('2027-01-01', videos.short, { frame: 'PORTRAIT' })).body.data.frame, 'PORTRAIT');
    assert.equal((await add('2027-01-02', videos.short, { frame: 'LANDSCAPE' })).body.data.frame, 'PORTRAIT');
    assert.deepEqual((await ThreeSecondClip.find().lean()).map((clip) => clip.width), [720, 720]);
  });

  // --- Replacing -------------------------------------------------------------------------------------

  test('a video can be replaced within 24 hours, which removes the old file', async () => {
    await add('2027-01-03');
    const before = await ThreeSecondClip.findOne().lean();
    setNow('2027-01-04T09:59:59Z');
    const res = await replace('2027-01-03');
    assert.equal(res.status, 200, res.body.message);
    await finishCleanup();

    const clips = await ThreeSecondClip.find().lean();
    assert.equal(clips.length, 1);
    assert.ok(clips[0]._id.equals(before._id));
    assert.notEqual(clips[0].imageKitFileId, before.imageKitFileId);
    assert.deepEqual([...mediaStore.files.keys()], [clips[0].imageKitFileId]);
  });

  test('after 24 hours a video is locked, counted from its upload and not from its date', async () => {
    await add('2027-01-01'); // two days late
    const saved = await ThreeSecondClip.findOne().lean();
    assert.deepEqual((await getYear()).clips[0].canReplace, true);

    setNow('2027-01-04T10:00:00Z');
    const res = await replace('2027-01-01');
    assert.equal(res.status, 403);
    assert.match(res.body.message, /locked/);
    const [clip] = (await getYear()).clips;
    assert.deepEqual([clip.canReplace, clip.replaceableUntil], [false, null]);
    assert.ok(clip.urls.video, 'it can still be played');
    assert.equal((await ThreeSecondClip.findOne().lean()).imageKitFileId, saved.imageKitFileId);
    assert.equal((await call('delete', '/clips/2027-01-01')).status, 404, 'there is no way to delete one');
  });

  test('a replacement that is still processing when the 24 hours end is refused and removed', async () => {
    await add('2027-01-03');
    const saved = await ThreeSecondClip.findOne().lean();
    setNow('2027-01-04T09:59:59Z');
    mediaStore.onUploaded = async () => setNow('2027-01-04T10:00:01Z');
    assert.equal((await replace('2027-01-03')).status, 403);
    await finishCleanup();
    assert.deepEqual([...mediaStore.files.keys()], [saved.imageKitFileId]);
  });

  test('two replacements at the same moment leave one video and no spare files', async () => {
    await add('2027-01-03');
    const results = await Promise.all([replace('2027-01-03'), replace('2027-01-03')]);
    assert.ok(results.some((res) => res.status === 200));
    await finishCleanup();
    const clips = await ThreeSecondClip.find().lean();
    assert.equal(clips.length, 1);
    assert.deepEqual([...mediaStore.files.keys()], [clips[0].imageKitFileId]);
  });

  test('there is nothing to replace on an empty day', async () => {
    assert.equal((await replace('2027-01-02')).status, 404);
  });

  // --- Failures ----------------------------------------------------------------------------------------

  test('a failed upload to ImageKit changes nothing, and can be repeated', async () => {
    mediaStore.failWith = (operation) => (operation === 'upload' ? 500 : undefined);
    assert.equal((await add('2027-01-03')).status, 503);
    assert.equal(await ThreeSecondClip.countDocuments(), 0);
    mediaStore.failWith = () => undefined;
    assert.equal((await add('2027-01-03')).status, 201);

    const saved = await ThreeSecondClip.findOne().lean();
    mediaStore.failWith = (operation) => (operation === 'upload' ? 500 : undefined);
    assert.equal((await replace('2027-01-03')).status, 503);
    assert.equal((await ThreeSecondClip.findOne().lean()).imageKitFileId, saved.imageKitFileId, 'the old video stays');
    assert.deepEqual(await temporaryFiles(), []);
  });

  test('a stored file is removed again when the database refuses the clip', async () => {
    const broken = mock.method(ThreeSecondClip, 'create', async () => {
      throw new Error('Database is down');
    });
    assert.equal((await add('2027-01-03')).status, 500);
    broken.mock.restore();
    await finishCleanup();
    assert.equal(mediaStore.files.size, 0);
  });

  // --- Privacy -------------------------------------------------------------------------------------------

  test('nobody can see, replace or block the videos of somebody else', async () => {
    const other = await signIn('ravi');
    await add('2027-01-03');
    assert.deepEqual((await getYear(undefined, other)).clips, []);
    assert.equal((await replace('2027-01-03', videos.blue, { account: other })).status, 404);
    assert.equal((await add('2027-01-03', videos.blue, { account: other })).status, 201);
    assert.equal((await getYear()).clips.length, 1);
    assert.equal((await request(app).get(API)).status, 401);
    assert.equal((await request(app).get(`${API}/years/2027/film`)).status, 401);
  });

  // --- The film ---------------------------------------------------------------------------------------------

  /** A complete year, apart from `except`, saved in a mixed order. */
  async function fillYear(year, except = []) {
    const { _id: userId, spaceId } = await User.findOne({ username: 'asha' }).lean();
    const made = {};
    for (const color of new Set(MONTH_COLORS)) {
      const target = await fs.mkdtemp(path.join(folder, 'clip-'));
      const source = await makeVideo(folder, `month-${color}.mp4`, { size: '320x180', seconds: 0.5, color });
      const clip = await ClipProcessingService.createClip({ filePath: source, startTime: 0, duration: 3, frame: 'LANDSCAPE', folder: target });
      made[color] = { ...clip, content: await fs.readFile(clip.path) };
    }
    const clips = datesOfYear(year)
      .filter((date) => !except.includes(date))
      .map((date) => {
        const { content, size, duration, width, height } = made[MONTH_COLORS[Number(date.slice(5, 7)) - 1]];
        return { spaceId, userId, year, date, ...mediaStore.add(`${FOLDER}${date}-seed.mp4`, content), mimeType: 'video/mp4', fileSize: size, duration, width, height, uploadedAt: new Date() };
      });
    await ThreeSecondClip.insertMany(clips.reverse());
    await ThreeSecondYear.create({ spaceId, userId, year, frame: 'LANDSCAPE' });
  }

  async function finishFilm(year) {
    for (let check = 0; check < 600; check += 1) {
      const { film } = await getYear(year);
      if (film?.status !== 'GENERATING') return film;
      await wait(100);
    }
    throw new Error('The film was not finished in time');
  }
  const requestFilm = (year, account) => call('post', `/years/${year}/film`, account);
  const readFilm = (year, headers = {}, query = '') =>
    call('get', `/years/${year}/film${query}`).set(headers).buffer(true).parse((res, done) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });

  test('no film before the year has ended, whatever date the browser sends', async () => {
    setNow('2027-12-31T10:00:00Z');
    user = await signIn('asha', false);
    await fillYear(2027);
    const res = await requestFilm(2027);
    assert.equal(res.status, 403);
    assert.match(res.body.message, /January 1, 2028/);
    const cheat = await request(app).post(`${API}/years/2027/film`).query({ clientDate: '2028-03-01' }).set('Cookie', user.cookie);
    assert.equal(cheat.status, 403);
    assert.equal((await getYear(2027)).film, null);
  });

  test('a year with missing days gets no film, says which days, and can still be completed', async () => {
    await fillYear(2027, ['2027-01-02', '2027-06-15']);
    setNow('2028-01-01T08:00:00Z');
    user = await signIn('asha', false);
    const res = await requestFilm(2027);
    assert.equal(res.status, 409);
    assert.deepEqual(res.body.errors.map((error) => error.field), ['2027-01-02', '2027-06-15']);
    const data = await getYear(2027);
    assert.deepEqual([data.film, data.canAdd, data.missingDates], [null, true, ['2027-01-02', '2027-06-15']]);
    assert.equal((await add('2027-06-15')).status, 201);
    assert.deepEqual((await getYear(2027)).missingDates, ['2027-01-02']);
  });

  test('makes, plays and downloads the film of a complete year in calendar order', { timeout: 180000 }, async () => {
    await fillYear(2027, ['2027-01-02']);
    setNow('2028-01-01T08:00:00Z');
    user = await signIn('asha', false);
    assert.equal((await add('2027-01-02', videos.blue)).status, 201); // the last upload, for the second day
    const other = await signIn('ravi');

    const started = await requestFilm(2027);
    assert.equal(started.status, 202, started.body.message);
    assert.equal(started.body.data.film.status, 'GENERATING');
    assert.equal((await replace('2027-01-02')).status, 403, 'the year is closed from now on');
    const film = await finishFilm(2027);
    assert.deepEqual([film.status, film.clipCount], ['READY', 365], film.error);

    const { film: saved } = await ThreeSecondYear.findOne({ year: 2027 }).lean();
    assert.ok(saved.parts.length > 2, `${saved.parts.length} pieces`);
    assert.ok(saved.parts.every((part) => part.imageKitFilePath.startsWith(`${FOLDER}2027-film-`) && part.size <= 0.05 * 1024 * 1024));

    const whole = await readFilm(2027, {}, '?download=1');
    assert.equal(whole.status, 200);
    assert.equal(whole.headers['content-disposition'], 'attachment; filename="Three Second Video 2027.mp4"');
    assert.equal(whole.headers['content-type'], 'video/mp4');
    assert.equal(whole.body.length, film.size);

    const file = path.join(folder, 'film-2027.mp4');
    await fs.writeFile(file, whole.body);
    const expectedLength = 364 * 0.5 + 1;
    assert.ok(Math.abs((await inspectVideo(file, 'mov')).duration - expectedLength) < 0.5);
    // January 1 is red, January 2 blue, January 3 red again, and then one colour a month
    const middleOf = (dayIndex) => (dayIndex === 0 ? 0.2 : dayIndex === 1 ? 1 : dayIndex * 0.5 + 0.7);
    const nameOf = ([red, green, blue]) => {
      const level = (value) => (value > 200 ? 2 : value > 60 ? 1 : 0);
      return { 200: 'red', '002': 'blue', '020': 'lime', 222: 'white', 220: 'yellow', '022': 'cyan', 202: 'magenta', 111: 'gray' }[`${level(red)}${level(green)}${level(blue)}`];
    };
    const days = [0, 1, 2, ...Array.from({ length: 12 }, (_, month) => (Date.UTC(2027, month, 20) - Date.UTC(2027, 0, 1)) / (24 * HOUR))];
    assert.deepEqual((await colorsAt(file, days.map(middleOf))).map(nameOf), ['red', 'blue', 'red', ...MONTH_COLORS]);

    // Seeking, across the border of two pieces
    const border = saved.parts[0].size;
    const part = await readFilm(2027, { Range: `bytes=${border - 10}-${border + 9}` });
    assert.equal(part.status, 206);
    assert.equal(part.headers['content-range'], `bytes ${border - 10}-${border + 9}/${film.size}`);
    assert.ok(part.body.equals(whole.body.subarray(border - 10, border + 10)));
    assert.ok((await readFilm(2027, { Range: 'bytes=-50' })).body.equals(whole.body.subarray(-50)));
    assert.equal((await readFilm(2027, { Range: `bytes=${film.size}-` })).status, 416);
    mediaStore.ignoresRange = true;
    assert.ok((await readFilm(2027, { Range: `bytes=${border - 10}-${border + 9}` })).body.equals(whole.body.subarray(border - 10, border + 10)));
    mediaStore.ignoresRange = false;

    // Not made twice, not for others, and the year stays as it is
    const uploads = mediaStore.uploadCount;
    assert.equal((await requestFilm(2027)).body.data.film.status, 'READY');
    await ThreeSecondFilmService.runPending();
    assert.equal(mediaStore.uploadCount, uploads);
    assert.equal((await call('get', '/years/2027/film', other)).status, 404);
    assert.equal((await requestFilm(2027, other)).status, 404);
    assert.equal((await getYear(2027)).canAdd, false);

    // A new year starts empty and leaves the old one alone
    const next = await getYear();
    assert.deepEqual([next.year, next.firstYear, next.clips.length, next.frame, next.film], [2028, 2027, 0, null, null]);
    assert.equal((await add('2028-01-01')).status, 201);
    assert.equal((await getYear(2027)).clips.length, 365);
    setNow('2029-05-01T08:00:00Z');
    user = await signIn('asha', false);
    assert.equal((await readFilm(2027)).body.length, film.size);
    assert.deepEqual(await temporaryFiles(), []);
  });

  test('a failed film leaves nothing behind and can be tried again', { timeout: 120000 }, async () => {
    await fillYear(2028);
    assert.equal(await ThreeSecondClip.countDocuments(), 366, 'a leap year');
    setNow('2029-01-01T08:00:00Z');
    user = await signIn('asha', false);
    let parts = 0;
    mediaStore.failWith = (operation, filePath) => (operation === 'upload' && filePath.includes('-film-') && (parts += 1) > 1 ? 500 : undefined);
    await requestFilm(2028);
    const failed = await finishFilm(2028);
    assert.equal(failed.status, 'FAILED');
    assert.ok(failed.error);
    await finishCleanup();
    assert.equal(mediaStore.paths().some((filePath) => filePath.includes('-film-')), false);
    assert.equal(mediaStore.files.size, 366, 'every clip is still there');

    mediaStore.failWith = () => undefined;
    await requestFilm(2028);
    const film = await finishFilm(2028);
    assert.deepEqual([film.status, film.clipCount], ['READY', 366], film.error);
  });

  test('a film continues after a restart of the server, and its first pieces are removed', { timeout: 120000 }, async () => {
    await fillYear(2027);
    setNow('2028-01-01T08:00:00Z');
    user = await signIn('asha', false);
    const orphan = mediaStore.add(`${FOLDER}2027-film-old-001.bin`, Buffer.from('half a film'));
    const working = { status: 'GENERATING', requestedAt: new Date(), attempts: 1, workerId: 'stopped-server', parts: [{ ...orphan, size: 11 }] };
    await ThreeSecondYear.updateOne({ year: 2027 }, { $set: { film: { ...working, leaseUntil: new Date(Date.now() + 60000) } } });
    await ThreeSecondFilmService.runPending();
    assert.equal((await ThreeSecondYear.findOne({ year: 2027 }).lean()).film.workerId, 'stopped-server', 'its claim still holds');

    setNow('2028-01-01T08:02:00Z');
    const film = await finishFilm(2027); // opening the page is enough to continue
    assert.equal(film.status, 'READY', film.error);
    await finishCleanup();
    assert.equal(mediaStore.files.has(orphan.imageKitFileId), false);
  });

  test('a year that ended without any video cannot be started, and a future year cannot be opened', async () => {
    assert.equal((await add('2026-12-31')).status, 403);
    assert.equal((await getYear(2026)).canAdd, false);
    assert.equal((await call('get', '/?year=2028')).status, 400);
  });
});
