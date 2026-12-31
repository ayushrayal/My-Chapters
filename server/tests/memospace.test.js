import test, { describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import request from 'supertest';
import { fakeImageKit, stopFakeImageKit } from './fake-imagekit.js';
import { setupTestDatabase, clearTestDatabase, teardownTestDatabase } from './setup.js';

// Loaded after the fake server is listening, because the SDK reads its address on import
const { default: app } = await import('../src/app.js');
const { env } = await import('../src/config/env.js');
const { AUTH_COOKIE_NAME } = await import('../src/utils/cookie-options.js');
const { detectFileType } = await import('../src/utils/file-type.js');
const { Memory } = await import('../src/models/memory.model.js');
const { MemoryMedia } = await import('../src/models/memory-media.model.js');
const { MemoryTemplate } = await import('../src/models/memory-template.model.js');
const { MemorySong } = await import('../src/models/memory-song.model.js');
const { MediaCleanup } = await import('../src/models/media-cleanup.model.js');
const { MemoryFolderService } = await import('../src/services/memory-folder.service.js');
const { MediaCleanupService } = await import('../src/services/media-cleanup.service.js');

const API = '/api/memospace';
const pad = (bytes, size = 64) => Buffer.concat([bytes, Buffer.alloc(Math.max(0, size - bytes.length))]);
const isoFile = (brand) => pad(Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from(`ftyp${brand}`, 'latin1')]));
const FILES = {
  jpg: pad(Buffer.from([0xff, 0xd8, 0xff, 0xe0])),
  png: pad(Buffer.from('\x89PNG\r\n\x1a\n', 'latin1')),
  heic: isoFile('heic'),
  mp4: isoFile('isom'),
  mov: isoFile('qt  '),
  mp3: pad(Buffer.from('ID3\x04', 'latin1')),
  m4a: isoFile('M4A '),
  aac: pad(Buffer.from([0xff, 0xf1, 0x50, 0x80])),
  text: pad(Buffer.from('<script>alert(1)</script>'))
};

const MISSING_ID = '0123456789abcdef01234567';
let user;
let other;

async function createAccount(name) {
  await request(app)
    .post('/api/auth/signup')
    .set('x-bypass-test-ratelimit', 'true')
    .send({ username: name, email: `${name}@example.com`, password: 'Password123!', spaceName: `${name} space`, accessCode: env.ACCESS_CODE });
  const res = await request(app)
    .post('/api/auth/signin')
    .set('x-bypass-test-ratelimit', 'true')
    .send({ identifier: `${name}@example.com`, password: 'Password123!' });
  const cookie = res.headers['set-cookie'].find((value) => value.startsWith(`${AUTH_COOKIE_NAME}=`));
  return { cookie, spaceId: res.body.data.space.id };
}

const call = (method, url, account = user) => request(app)[method](`${API}${url}`).set('Cookie', account.cookie);

async function createMemory(body = {}, account = user) {
  const res = await call('post', '/memories', account).send({ title: 'Mussoorie Trip', templateId: 'curved-gallery', ...body });
  assert.equal(res.status, 201, res.body.message);
  return res.body.data;
}

/** files: [[buffer, name, mimeType, { requestId, sortOrder }]] */
function upload(memoryId, files, account = user) {
  const req = call('post', `/memories/${memoryId}/media`, account);
  for (const [buffer, filename, contentType, fields = {}] of files) {
    for (const [key, value] of Object.entries(fields)) req.field(key, value);
    req.attach('files', buffer, { filename, contentType });
  }
  return req;
}

const jpg = (name = 'photo.jpg', fields) => [FILES.jpg, name, 'image/jpeg', fields];
const mp4 = (name = 'clip.mp4', fields) => [FILES.mp4, name, 'video/mp4', fields];

async function createMemoryWith(files, body) {
  const memory = await createMemory(body);
  const res = await upload(memory.id, files);
  assert.equal(res.status, 201, res.body.message);
  return { memory, media: res.body.data.map((item) => item.media) };
}

async function waitFor(check, message) {
  for (let i = 0; i < 100; i += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.fail(message);
}
const cleanupDone = () => waitFor(async () => (await MediaCleanup.countDocuments()) === 0, 'ImageKit cleanup did not finish');
const temporaryFiles = async () => (await fs.readdir(os.tmpdir())).filter((name) => name.startsWith('memospace-'));

describe('MemoSpace', () => {
  before(async () => {
    await setupTestDatabase();
    await Promise.all([Memory, MemoryMedia, MemorySong, MemoryTemplate, MediaCleanup].map((model) => model.init()));
  });
  after(async () => {
    await teardownTestDatabase();
    stopFakeImageKit();
  });
  beforeEach(async () => {
    await clearTestDatabase();
    fakeImageKit.reset();
    user = await createAccount('traveller');
    other = await createAccount('stranger');
  });

  describe('Templates', () => {
    test('lists the gallery templates with upload limits', async () => {
      const res = await call('get', '/templates');
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.data, [
        { id: 'curved-gallery', type: 'curved-gallery', name: 'Curved Gallery', defaultName: 'Curved Gallery', isActive: true },
        { id: 'orbit-gallery', type: 'orbit-gallery', name: 'Orbit Gallery', defaultName: 'Orbit Gallery', isActive: true },
        { id: '3d-world-gallery', type: '3d-world-gallery', name: '3D World Gallery', defaultName: '3D World Gallery', isActive: true },
        { id: 'memory-book', type: 'memory-book', name: 'Memory Book', defaultName: 'Memory Book', isActive: true }
      ]);
      assert.equal(res.body.meta.isStorageReady, true);
      assert.equal(res.body.meta.maxFileSizes.video, 100 * 1024 * 1024);
    });

    test('renames the display name for this Space only, and existing memories show it', async () => {
      const { memory } = await createMemoryWith([jpg()]);
      const renamed = await call('patch', '/templates/curved-gallery').send({ name: '  Memory Lane ' });
      assert.equal(renamed.status, 200);
      assert.equal(renamed.body.data.name, 'Memory Lane');
      assert.equal(renamed.body.data.id, 'curved-gallery');

      const saved = (await call('get', `/memories/${memory.id}`)).body.data;
      assert.equal(saved.templateName, 'Memory Lane');
      assert.equal(saved.templateId, 'curved-gallery');
      assert.equal((await call('get', '/templates', other)).body.data[0].name, 'Curved Gallery');
    });

    for (const templateId of ['orbit-gallery', '3d-world-gallery', 'memory-book']) {
      test(`saves a memory with ${templateId}, and keeps the template when names change`, async () => {
        const { memory } = await createMemoryWith([jpg(), mp4()], { templateId });
        assert.equal(memory.templateId, templateId);
        await call('patch', `/templates/${templateId}`).send({ name: 'My favourite' });
        await call('patch', `/memories/${memory.id}`).send({ title: 'Another title' });
        const saved = (await call('get', `/memories/${memory.id}`)).body.data;
        assert.deepEqual([saved.templateId, saved.templateName, saved.title, saved.mediaCount], [templateId, 'My favourite', 'Another title', 2]);
        assert.equal((await call('get', `/memories/${memory.id}`, other)).status, 404);
      });
    }

    test('shows the same memory in another template without touching its records or files', async () => {
      const { memory, media } = await createMemoryWith([jpg('a.jpg'), jpg('b.jpg'), mp4()]);
      const url = `/memories/${memory.id}`;
      await call('patch', url).send({ coverMediaId: media[1].id });
      await call('patch', `${url}/media/${media[0].id}`).send({ note: 'By the river' });
      const records = () => MemoryMedia.find({ memoryId: memory.id }).sort({ sortOrder: 1 }).lean();
      const before = await records();

      for (const templateId of ['memory-book', 'orbit-gallery', '3d-world-gallery', 'curved-gallery', 'memory-book']) {
        const changed = await call('patch', url).send({ templateId });
        assert.equal(changed.status, 200);
        assert.deepEqual([changed.body.data.templateId, changed.body.data.cover.mediaId], [templateId, media[1].id]);
      }
      assert.deepEqual(await records(), before);
      assert.equal(await MediaCleanup.countDocuments(), 0);

      assert.equal((await call('patch', url).send({ templateId: 'spiral' })).body.errors[0].field, 'templateId');
      assert.equal((await call('patch', url, other).send({ templateId: 'orbit-gallery' })).status, 404);
      assert.equal((await call('get', url)).body.data.templateId, 'memory-book');
    });

    test('rejects an empty name and an unknown template', async () => {
      assert.equal((await call('patch', '/templates/curved-gallery').send({ name: ' ' })).status, 400);
      assert.equal((await call('patch', '/templates/spiral').send({ name: 'Spiral' })).status, 404);
    });
  });

  describe('Memories', () => {
    test('requires a title and a known template, and validates the date', async () => {
      const send = (body) => call('post', '/memories').send(body);
      assert.equal((await send({ templateId: 'curved-gallery' })).body.errors[0].field, 'title');
      assert.equal((await send({ title: '  ', templateId: 'curved-gallery' })).status, 400);
      assert.equal((await send({ title: 'Trip', templateId: 'spiral' })).body.errors[0].field, 'templateId');
      assert.equal((await send({ title: 'Trip', templateId: 'curved-gallery', travelDate: '2026-02-30' })).status, 400);
    });

    test('keeps the travel date optional', async () => {
      assert.equal((await createMemory()).travelDate, null);
      assert.equal((await createMemory({ travelDate: '2026-12-20' })).travelDate, '2026-12-20');
    });

    test('lists a memory only once it has a photo or video', async () => {
      const memory = await createMemory();
      assert.equal((await call('get', '/memories')).body.data.length, 0);
      await upload(memory.id, [jpg()]);
      const res = await call('get', '/memories');
      assert.equal(res.body.data.length, 1);
      assert.equal(res.body.data[0].mediaCount, 1);
      assert.equal(res.body.data[0].templateName, 'Curved Gallery');
      assert.equal(res.body.meta.totalItems, 1);
    });

    test('uses the first photo as cover, not a video that comes before it', async () => {
      const { memory, media } = await createMemoryWith([mp4(), jpg('a.jpg'), jpg('b.jpg')]);
      const saved = (await call('get', `/memories/${memory.id}`)).body.data;
      assert.equal(saved.coverMediaId, null);
      assert.equal(saved.cover.mediaId, media[1].id);
    });

    test('shows a video poster when a memory has no photo', async () => {
      const { memory } = await createMemoryWith([mp4()]);
      const { cover } = (await call('get', `/memories/${memory.id}`)).body.data;
      assert.equal(cover.mediaType, 'video');
      assert.match(cover.url, /ik-thumbnail\.jpg/);
    });

    test('changes the cover to a chosen photo, never to a video or another memory\'s photo', async () => {
      const { memory, media } = await createMemoryWith([jpg('a.jpg'), jpg('b.jpg'), mp4()]);
      const foreign = await createMemoryWith([jpg()]);
      const setCover = (coverMediaId) => call('patch', `/memories/${memory.id}`).send({ coverMediaId });
      assert.equal((await setCover(media[1].id)).body.data.cover.mediaId, media[1].id);
      assert.equal((await setCover(media[2].id)).status, 400);
      assert.equal((await setCover(foreign.media[0].id)).status, 404);
      assert.equal((await setCover(null)).body.data.cover.mediaId, media[0].id);
    });

    test('edits title and date, and clears the date', async () => {
      const { memory } = await createMemoryWith([jpg()], { travelDate: '2026-12-20' });
      const edited = await call('patch', `/memories/${memory.id}`).send({ title: 'Landour', travelDate: null });
      assert.equal(edited.body.data.title, 'Landour');
      assert.equal(edited.body.data.travelDate, null);
      assert.equal((await call('patch', `/memories/${memory.id}`).send({ title: '' })).status, 400);
      assert.equal((await call('patch', `/memories/${memory.id}`).send({})).status, 400);
    });

    test('keeps an optional note about the whole memory, apart from the notes of its photos', async () => {
      assert.equal((await createMemory()).description, '');
      const { memory, media } = await createMemoryWith([jpg()], { description: '  A beautiful trip by the river. ' });
      assert.equal((await call('get', `/memories/${memory.id}`)).body.data.description, 'A beautiful trip by the river.');

      await call('patch', `/memories/${memory.id}/media/${media[0].id}`).send({ note: 'Evening aarti' });
      const edited = await call('patch', `/memories/${memory.id}`).send({ description: 'Unforgettable.' });
      assert.equal(edited.body.data.description, 'Unforgettable.');
      assert.equal(edited.body.data.title, 'Mussoorie Trip');
      assert.equal((await call('get', `/memories/${memory.id}/media`)).body.data[0].note, 'Evening aarti');

      assert.equal((await call('patch', `/memories/${memory.id}`).send({ description: '' })).body.data.description, '');
      assert.equal((await call('patch', `/memories/${memory.id}`).send({ description: 'x'.repeat(501) })).status, 400);
    });

    test('deletes a memory with its media, audio and ImageKit folder, and leaves others alone', async () => {
      const { memory, media } = await createMemoryWith([jpg(), mp4()]);
      const kept = await createMemoryWith([jpg()]);
      await call('put', `/memories/${memory.id}/media/${media[0].id}/audio`).attach('audio', FILES.mp3, 'sea.mp3');
      assert.equal(fakeImageKit.files.size, 4);

      const stored = await MemoryMedia.find({ memoryId: memory.id }).lean();
      const fileIds = stored.flatMap((item) => [item.imageKitFileId, item.audio?.imageKitFileId]).filter(Boolean);
      assert.equal(fileIds.length, 3);
      assert.equal((await call('delete', `/memories/${memory.id}`)).status, 200);
      await cleanupDone();
      assert.deepEqual([...fakeImageKit.deletedFileIds].sort(), fileIds.sort()); // by ID, before the folder
      assert.equal((await call('delete', `/memories/${memory.id}`)).status, 404);
      assert.equal(await MemoryMedia.countDocuments({ memoryId: memory.id }), 0);
      assert.equal(fakeImageKit.files.size, 1);
      assert.match(fakeImageKit.paths()[0], /memospace\/Mussoorie_Trip_2\/images/);
      assert.equal((await call('get', `/memories/${kept.memory.id}`)).status, 200);
      assert.equal((await call('get', `/memories/${memory.id}`)).status, 404);
    });

    test('keeps a failed ImageKit deletion queued and completes it later', async () => {
      const { memory } = await createMemoryWith([jpg()]);
      fakeImageKit.failWith = (operation) => (operation === 'delete' ? 400 : undefined);
      assert.equal((await call('delete', `/memories/${memory.id}`)).status, 200);
      await waitFor(async () => (await MediaCleanup.findOne().lean())?.attempts === 1, 'the failure was not recorded');
      assert.equal((await call('get', '/memories')).body.data.length, 0);
      assert.equal(fakeImageKit.files.size, 1);

      fakeImageKit.failWith = () => undefined;
      await MediaCleanupService.run();
      assert.equal(await MediaCleanup.countDocuments(), 0);
      assert.equal(fakeImageKit.files.size, 0);
    });

    test('paginates memories', async () => {
      for (const title of ['One', 'Two', 'Three']) await createMemoryWith([jpg()], { title });
      const res = await call('get', '/memories?limit=2&page=2');
      assert.deepEqual(res.body.data.map((memory) => memory.title), ['One']);
      assert.deepEqual(res.body.meta, { page: 2, limit: 2, totalItems: 3, totalPages: 2 });
    });
  });

  describe('ImageKit folders', () => {
    const ROOT = '/my-chapters/memospace';
    const folders = () => [...new Set(fakeImageKit.paths().map((filePath) => filePath.slice(ROOT.length + 1).split('/').slice(0, -1).join('/')))].sort();
    const settled = async () => {
      await waitFor(async () => !(await Memory.exists({ $or: [{ isMovingFiles: true }, { folderName: null }] })), 'files were not moved');
      await cleanupDone();
    };

    test('carry the name of the memory, with a number for a second one', async () => {
      await createMemoryWith([jpg(), mp4()], { title: 'Rishikesh' });
      await createMemoryWith([jpg()], { title: 'rishikesh' });
      const stranger = await createMemory({ title: 'Rishikesh' }, other);
      await upload(stranger.id, [jpg()], other);
      assert.deepEqual(folders(), ['Rishikesh/images', 'Rishikesh/videos', 'Rishikesh_3/images', 'rishikesh_2/images']);
    });

    test('only use characters ImageKit allows', async () => {
      for (const title of ['Goa & Hampi: 2026!', 'Café Zürich', 'ऋषिकेश', '../../etc']) await createMemoryWith([jpg()], { title });
      assert.deepEqual(folders(), ['Cafe_Zurich/images', 'Goa_Hampi_2026/images', 'Memory/images', 'etc/images']);
    });

    test('follow a new title, with working links and without the old folder', async () => {
      const { memory, media } = await createMemoryWith([jpg(), mp4()], { title: 'Rishikesh' });
      await call('put', `/memories/${memory.id}/media/${media[0].id}/audio`).attach('audio', FILES.mp3, 'ganga.mp3');
      assert.equal((await call('patch', `/memories/${memory.id}`).send({ title: 'Haridwar' })).status, 200);
      await settled();
      assert.deepEqual(folders(), ['Haridwar/audio', 'Haridwar/images', 'Haridwar/videos']);
      const [photo] = (await call('get', `/memories/${memory.id}/media`)).body.data;
      assert.match(photo.urls.wall, /^https:\/\/ik\.imagekit\.io\/test_account\/my-chapters\/memospace\/Haridwar\/images\//);
      assert.match(photo.audio.url, /Haridwar\/audio/);

      await upload(memory.id, [jpg()]);
      assert.equal(folders().length, 3);
      await call('patch', `/memories/${memory.id}`).send({ travelDate: '2026-12-18', title: 'Haridwar' });
      assert.equal(await Memory.countDocuments({ isMovingFiles: true }), 0);
    });

    test('of older memories are renamed at the next server start', async () => {
      const { memory } = await createMemoryWith([jpg(), mp4()], { title: 'Rishikesh' });
      const legacy = `${ROOT}/${user.spaceId}/${memory.id}`;
      for (const file of fakeImageKit.files.values()) file.filePath = file.filePath.replace(`${ROOT}/Rishikesh`, legacy);
      for (const item of await MemoryMedia.find().lean()) {
        const toLegacy = (value) => value.replace(`${ROOT}/Rishikesh`, legacy);
        await MemoryMedia.updateOne(
          { _id: item._id },
          { imageKitFilePath: toLegacy(item.imageKitFilePath), imageKitUrl: toLegacy(item.imageKitUrl) }
        );
      }
      await Memory.updateOne({ _id: memory.id }, { $unset: { folderName: 1 } });

      await MemoryFolderService.resume();
      await settled();
      assert.deepEqual(folders(), ['Rishikesh/images', 'Rishikesh/videos']);
      assert.equal((await MemoryMedia.find().lean()).every((item) => item.imageKitFilePath.startsWith(`${ROOT}/Rishikesh/`)), true);
    });

    test('are never deleted while a file could not be moved out, and the move is continued later', async () => {
      const { memory } = await createMemoryWith([jpg('1.jpg'), jpg('2.jpg')], { title: 'Rishikesh' });
      const [, second] = fakeImageKit.paths();
      fakeImageKit.failWith = (operation, { sourceFilePath }) => (operation === 'move' && sourceFilePath === second ? 400 : undefined);
      await call('patch', `/memories/${memory.id}`).send({ title: 'Haridwar' });
      await waitFor(async () => folders().length === 2, 'the first file was not moved');
      await MemoryFolderService.moveFiles(memory.id);
      await MediaCleanupService.run();
      assert.equal(fakeImageKit.files.size, 2);
      assert.deepEqual(folders(), ['Haridwar/images', 'Rishikesh/images']);

      // The old name stays reserved until its folder is gone
      await createMemoryWith([jpg()], { title: 'Rishikesh' });
      assert.deepEqual(folders(), ['Haridwar/images', 'Rishikesh/images', 'Rishikesh_2/images']);

      fakeImageKit.failWith = () => undefined;
      await MemoryFolderService.resume();
      await settled();
      assert.deepEqual(folders(), ['Haridwar/images', 'Rishikesh_2/images']);
      assert.equal(fakeImageKit.files.size, 3);
    });

    test('are cleaned completely when a memory is deleted in the middle of a move', async () => {
      const { memory } = await createMemoryWith([jpg('1.jpg'), jpg('2.jpg')], { title: 'Rishikesh' });
      fakeImageKit.failWith = (operation) => (operation === 'move' ? 400 : undefined);
      await call('patch', `/memories/${memory.id}`).send({ title: 'Haridwar' });
      await call('delete', `/memories/${memory.id}`);
      await waitFor(async () => {
        await MediaCleanupService.run();
        return (await MediaCleanup.countDocuments()) === 0;
      }, 'cleanup did not finish');
      assert.equal(fakeImageKit.files.size, 0);
    });
  });

  describe('Uploads', () => {
    test('stores a mixed batch as private files in the right folders', async () => {
      const memory = await createMemory();
      const res = await upload(memory.id, [jpg(), [FILES.png, 'b.png', 'image/png'], mp4(), [FILES.mov, 'd.mov', 'video/quicktime']]);
      assert.equal(res.status, 201);
      assert.deepEqual(res.body.data.map((item) => item.media.mediaType), ['image', 'image', 'video', 'video']);
      assert.equal(res.body.data[2].media.duration, 12);

      const root = '/my-chapters/memospace/Mussoorie_Trip';
      const folders = fakeImageKit.paths().map((filePath) => path.posix.dirname(filePath)).sort();
      assert.deepEqual(folders, [`${root}/images`, `${root}/images`, `${root}/videos`, `${root}/videos`]);
      assert.ok([...fakeImageKit.files.values()].every((file) => file.isPrivate));
      assert.deepEqual(await temporaryFiles(), []);
    });

    test('handles 15 photos and 6 videos with limited concurrency and keeps their order', async () => {
      const memory = await createMemory();
      fakeImageKit.uploadDelayMs = 15;
      const names = Array.from({ length: 21 }, (_, i) => (i % 4 === 3 || i === 20 ? `${i}.mp4` : `${i}.jpg`));
      const sendOne = (name, index) => {
        const fields = { requestId: `request-${index}`, sortOrder: index };
        return upload(memory.id, [name.endsWith('mp4') ? mp4(name, fields) : jpg(name, fields)]);
      };
      const responses = await Promise.all(names.map(sendOne));
      assert.ok(responses.every((res) => res.status === 201));
      assert.ok(fakeImageKit.maxActiveUploads <= 5, `${fakeImageKit.maxActiveUploads} uploads ran at once`);

      const res = await call('get', `/memories/${memory.id}/media`);
      assert.deepEqual(res.body.data.map((media) => media.originalFileName), names);
      assert.equal((await call('get', `/memories/${memory.id}`)).body.data.mediaCount, 21);

      const second = await call('get', `/memories/${memory.id}/media?limit=8&page=3`);
      assert.deepEqual(second.body.data.map((media) => media.originalFileName), names.slice(16));
      assert.equal(second.body.meta.totalPages, 3);
    });

    test('accepts HEIC sent without a known type, and keeps non-Latin file names', async () => {
      const memory = await createMemory();
      const res = await upload(memory.id, [[FILES.heic, 'मसूरी.heic', 'application/octet-stream']]);
      assert.equal(res.status, 201);
      assert.equal(res.body.data[0].media.mimeType, 'image/heic');
      assert.equal(res.body.data[0].media.originalFileName, 'मसूरी.heic');
    });

    test('rejects files that are not what they claim to be', async () => {
      const memory = await createMemory();
      const cases = [
        [FILES.text, 'fake.jpg', 'image/jpeg'],
        [FILES.mp3, 'song.jpg', 'image/jpeg'],
        [FILES.text, 'page.html', 'text/html'],
        [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), 'x.svg', 'image/svg+xml']
      ];
      for (const file of cases) {
        const res = await upload(memory.id, [file]);
        assert.equal(res.status, 415, file[1]);
        assert.equal(res.body.success, false);
      }
      assert.equal(fakeImageKit.uploadCount, 0);
      assert.deepEqual(await temporaryFiles(), []);
    });

    test('applies the photo limit to photos and the video limit to the request', async () => {
      const memory = await createMemory();
      const photo = await upload(memory.id, [[pad(FILES.jpg, 26 * 1024 * 1024), 'huge.jpg', 'image/jpeg']]);
      assert.equal(photo.status, 413);
      assert.match(photo.body.message, /Photos can be up to 25 MB/);
      const video = await upload(memory.id, [[pad(FILES.mp4, 101 * 1024 * 1024), 'huge.mp4', 'video/mp4']]);
      assert.equal(video.status, 413);
      assert.match(video.body.message, /Videos can be up to 100 MB/);
      assert.deepEqual(await temporaryFiles(), []);
    });

    test('streams large videos to ImageKit without loading them into memory', async () => {
      const filePath = path.join(os.tmpdir(), 'large-test-video.mp4');
      await fs.writeFile(filePath, FILES.mp4);
      await fs.truncate(filePath, 200 * 1024 * 1024);
      // A separate process, so that its peak memory is that of the uploads alone
      const script = `
        const { ImageKitService } = await import('./src/services/imagekit.service.js');
        const peak = () => process.resourceUsage().maxRSS / 1024;
        const before = peak();
        await Promise.all(['a.mp4', 'b.mp4', 'c.mp4'].map((fileName) =>
          ImageKitService.uploadFile({ filePath: ${JSON.stringify(filePath)}, folder: '/large', fileName, mimeType: 'video/mp4' })
        ));
        console.log('GROWTH=' + Math.round(peak() - before));
        process.exit(0);`;
      const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script]);
      await fs.rm(filePath);
      assert.equal([...fakeImageKit.files.values()].filter((file) => file.size === 200 * 1024 * 1024).length, 3);
      const growth = Number(stdout.match(/GROWTH=(\d+)/)[1]);
      assert.ok(growth < 150, `memory grew by ${growth} MB for three 200 MB videos`);
    });

    test('saves the good files of a batch and reports the bad one', async () => {
      const memory = await createMemory();
      const res = await upload(memory.id, [jpg('good.jpg'), [FILES.text, 'bad.jpg', 'image/jpeg']]);
      assert.equal(res.status, 207);
      assert.deepEqual(res.body.data.map((item) => item.status), ['uploaded', 'failed']);
      assert.deepEqual(res.body.meta, { uploaded: 1, failed: 1 });
    });

    test('a retry after an ImageKit failure saves only the missing file, in its place', async () => {
      const memory = await createMemory();
      const files = [0, 1, 2].map((i) => jpg(`${i}.jpg`, { requestId: `request-${i}`, sortOrder: i }));
      let failures = 2; // one upload tries twice
      fakeImageKit.failWith = (operation, { fileName }) => {
        if (operation === 'upload' && fileName && fakeImageKit.uploadCount === 1 && failures > 0) {
          failures -= 1;
          return 500;
        }
        return undefined;
      };
      const statuses = [];
      for (const file of files) statuses.push((await upload(memory.id, [file])).status);
      assert.deepEqual(statuses, [201, 503, 201]);

      assert.equal((await upload(memory.id, [files[1]])).status, 201);
      const media = (await call('get', `/memories/${memory.id}/media`)).body.data;
      assert.deepEqual(media.map((item) => item.originalFileName), ['0.jpg', '1.jpg', '2.jpg']);
      assert.equal(fakeImageKit.uploadCount, 3);
    });

    test('repeating a request that was already saved does not create a copy', async () => {
      const memory = await createMemory();
      const file = jpg('a.jpg', { requestId: 'same-request' });
      const [first, second] = await Promise.all([upload(memory.id, [file]), upload(memory.id, [file])]);
      const third = await upload(memory.id, [file]);
      const ids = [first, second, third].map((res) => res.body.data[0].media.id);
      assert.equal(new Set(ids).size, 1);
      assert.equal((await call('get', `/memories/${memory.id}`)).body.data.mediaCount, 1);
      await cleanupDone();
      assert.equal(fakeImageKit.files.size, 1);
    });

    test('hides ImageKit details when it rejects the keys', async () => {
      const memory = await createMemory();
      fakeImageKit.failWith = () => 401;
      const res = await upload(memory.id, [jpg()]);
      assert.equal(res.status, 502);
      assert.doesNotMatch(JSON.stringify(res.body), /Injected|private_test_key/);
    });

    test('removes the file again if the memory is deleted during its upload', async () => {
      const memory = await createMemory();
      fakeImageKit.onUploaded = () => Memory.deleteOne({ _id: memory.id });
      const res = await upload(memory.id, [jpg()]);
      assert.equal(res.status, 404);
      await cleanupDone();
      assert.equal(fakeImageKit.files.size, 0);
      assert.equal(await MemoryMedia.countDocuments(), 0);
    });

    test('needs at least one file', async () => {
      const memory = await createMemory();
      assert.equal((await call('post', `/memories/${memory.id}/media`).field('requestId', 'request-1')).status, 400);
    });
  });

  describe('Media management', () => {
    test('gives signed, expiring URLs and no storage identifiers', async () => {
      const { media } = await createMemoryWith([jpg(), mp4()]);
      const [photo, video] = media;
      for (const url of [...Object.values(photo.urls), ...Object.values(video.urls)]) {
        assert.match(url, /^https:\/\/ik\.imagekit\.io\/test_account\/.*ik-t=\d+&ik-s=[0-9a-f]+$/);
      }
      assert.match(photo.urls.wall, /tr=w-1024,c-at_max/);
      assert.match(photo.urls.original, /tr=orig-true/);
      assert.match(video.urls.preview, /ac-none/);
      assert.match(video.urls.wall, /\.mp4\/ik-thumbnail\.jpg/);
      assert.doesNotMatch(JSON.stringify(media), /imageKitFileId|file_\d|private_test_key/);
      const expiry = Number(new URL(photo.urls.wall).searchParams.get('ik-t')) - Date.now() / 1000;
      assert.ok(expiry > 24 * 3600 - 5 && expiry <= 48 * 3600);
    });

    test('keeps notes and audio separate for every item', async () => {
      const { memory, media } = await createMemoryWith([jpg('1.jpg'), jpg('2.jpg'), mp4()]);
      const url = (index, suffix = '') => `/memories/${memory.id}/media/${media[index].id}${suffix}`;
      await call('patch', url(0)).send({ note: 'Sunset at the viewpoint' });
      await call('patch', url(2)).send({ note: 'Walking through the market' });
      const audio = await call('put', url(0, '/audio')).attach('audio', FILES.mp3, 'sunset-memory.mp3');
      assert.equal(audio.status, 200);

      const list = (await call('get', `/memories/${memory.id}/media`)).body.data;
      assert.deepEqual(list.map((item) => item.note), ['Sunset at the viewpoint', '', 'Walking through the market']);
      assert.deepEqual(list.map((item) => item.audio?.originalFileName), ['sunset-memory.mp3', undefined, undefined]);

      assert.equal((await call('patch', url(0)).send({ note: '' })).body.data.note, '');
      assert.equal((await call('patch', url(0)).send({ note: 'x'.repeat(2001) })).status, 400);
    });

    test('accepts MP3, M4A and AAC, replaces the old file and removes it', async () => {
      const { memory, media } = await createMemoryWith([jpg()]);
      const url = `/memories/${memory.id}/media/${media[0].id}/audio`;
      for (const [file, name] of [[FILES.mp3, 'a.mp3'], [FILES.m4a, 'b.m4a'], [FILES.aac, 'c.aac']]) {
        const res = await call('put', url).attach('audio', file, name);
        assert.equal(res.status, 200, name);
        assert.equal(res.body.data.audio.originalFileName, name);
      }
      await cleanupDone();
      assert.equal(fakeImageKit.files.size, 2); // the photo and the last audio

      assert.equal((await call('put', url).attach('audio', FILES.jpg, 'a.mp3')).status, 415);
      assert.equal((await call('put', url)).status, 400);

      assert.equal((await call('delete', url)).body.data.audio, null);
      await cleanupDone();
      assert.equal(fakeImageKit.files.size, 1);
    });

    test('keeps the old audio when the replacement fails', async () => {
      const { memory, media } = await createMemoryWith([jpg()]);
      const url = `/memories/${memory.id}/media/${media[0].id}/audio`;
      await call('put', url).attach('audio', FILES.mp3, 'old.mp3');
      fakeImageKit.failWith = () => 500;
      assert.equal((await call('put', url).attach('audio', FILES.mp3, 'new.mp3')).status, 503);
      const [item] = (await call('get', `/memories/${memory.id}/media`)).body.data;
      assert.equal(item.audio.originalFileName, 'old.mp3');
    });

    test('reorders media and rejects incomplete or foreign orders', async () => {
      const { memory, media } = await createMemoryWith([jpg('1.jpg'), jpg('2.jpg'), jpg('3.jpg')]);
      const foreign = await createMemoryWith([jpg()]);
      const [a, b, c] = media.map((item) => item.id);
      const reorder = (mediaIds) => call('put', `/memories/${memory.id}/media/order`).send({ mediaIds });

      assert.equal((await reorder([c, a, b])).status, 200);
      const list = (await call('get', `/memories/${memory.id}/media`)).body.data;
      assert.deepEqual(list.map((item) => item.id), [c, a, b]);
      assert.equal((await reorder([a, b])).status, 409);
      assert.equal((await reorder([a, a, b])).status, 400);
      assert.equal((await reorder([a, b, foreign.media[0].id])).status, 400);

      const added = await upload(memory.id, [jpg('4.jpg')]);
      const after = (await call('get', `/memories/${memory.id}/media`)).body.data;
      assert.equal(after.at(-1).id, added.body.data[0].media.id);
    });

    test('accepts a new order of a large collection', async () => {
      const { memory } = await createMemoryWith([jpg()]);
      const first = await MemoryMedia.findOne({ memoryId: memory.id }).lean();
      const { _id, ...copy } = first;
      await MemoryMedia.insertMany(Array.from({ length: 1999 }, (_, i) => ({ ...copy, sortOrder: i + 1 })));
      const ids = (await MemoryMedia.find({ memoryId: memory.id }).select('_id').lean()).map((item) => item._id.toString());
      const res = await call('put', `/memories/${memory.id}/media/order`).send({ mediaIds: ids.reverse() });
      assert.equal(res.status, 200, res.body.message);
    });

    test('deletes one item with its files, resets a deleted cover, and keeps the last item', async () => {
      const { memory, media } = await createMemoryWith([jpg('1.jpg'), jpg('2.jpg')]);
      const url = (index) => `/memories/${memory.id}/media/${media[index].id}`;
      await call('patch', `/memories/${memory.id}`).send({ coverMediaId: media[0].id });
      await call('put', `${url(0)}/audio`).attach('audio', FILES.mp3, 'a.mp3');

      const { imageKitFileId, audio } = await MemoryMedia.findById(media[0].id).lean();
      assert.equal((await call('delete', url(0))).status, 200);
      await cleanupDone();
      assert.deepEqual([...fakeImageKit.deletedFileIds].sort(), [imageKitFileId, audio.imageKitFileId].sort());
      assert.equal((await call('delete', url(0))).status, 404); // repeating it is harmless
      assert.equal(fakeImageKit.files.size, 1);
      const saved = (await call('get', `/memories/${memory.id}`)).body.data;
      assert.equal(saved.coverMediaId, null);
      assert.equal(saved.cover.mediaId, media[1].id);
      assert.equal(saved.mediaCount, 1);

      const last = await call('delete', url(1));
      assert.equal(last.status, 409);
      assert.equal(await MemoryMedia.countDocuments(), 1);
      assert.equal(fakeImageKit.files.size, 1);
    });
  });

  describe('ImageKit clean-up', () => {
    const orders = () => MediaCleanup.countDocuments();

    test('of one item is kept and repeated when ImageKit fails, and the item is gone from the gallery at once', async () => {
      const { memory, media } = await createMemoryWith([jpg('1.jpg'), jpg('2.jpg')]);
      const { imageKitFileId } = await MemoryMedia.findById(media[0].id).lean();
      fakeImageKit.failWith = (operation) => (operation === 'delete' ? 400 : undefined);
      assert.equal((await call('delete', `/memories/${memory.id}/media/${media[0].id}`)).status, 200);
      assert.equal((await call('get', `/memories/${memory.id}/media`)).body.data.length, 1);
      await waitFor(async () => (await MediaCleanup.findOne().lean())?.attempts === 1, 'the failure was not recorded');
      assert.equal((await MediaCleanup.findOne().lean()).target, imageKitFileId);

      fakeImageKit.failWith = () => undefined;
      await MediaCleanupService.run();
      assert.equal(await orders(), 0);
      assert.equal(fakeImageKit.files.size, 1);
    });

    test('never touches a file that another record still uses', async () => {
      const { memory, media } = await createMemoryWith([jpg('1.jpg'), jpg('2.jpg')]);
      const [first, second] = await MemoryMedia.find().sort({ sortOrder: 1 }).lean();
      await MemoryMedia.updateOne({ _id: second._id }, { imageKitFileId: first.imageKitFileId });
      await call('delete', `/memories/${memory.id}/media/${media[0].id}`);
      await cleanupDone();
      assert.equal(fakeImageKit.files.has(first.imageKitFileId), true);
    });

    test('does not happen when only the cover, the order or a note changes', async () => {
      const { memory, media } = await createMemoryWith([jpg('1.jpg'), jpg('2.jpg')]);
      for (const { id } of media) await call('patch', `/memories/${memory.id}`).send({ coverMediaId: id });
      await call('put', `/memories/${memory.id}/media/order`).send({ mediaIds: media.map(({ id }) => id).reverse() });
      await call('patch', `/memories/${memory.id}/media/${media[0].id}`).send({ note: 'New' });
      assert.equal(await orders(), 0);
      assert.equal(fakeImageKit.files.size, 2);
      assert.deepEqual(fakeImageKit.deletedFileIds, []);
    });

    test('takes a file that is already gone as deleted', async () => {
      const { memory, media } = await createMemoryWith([jpg('1.jpg'), jpg('2.jpg')]);
      fakeImageKit.files.clear();
      assert.equal((await call('delete', `/memories/${memory.id}/media/${media[0].id}`)).status, 200);
      await cleanupDone();
    });
  });

  describe('Background music', () => {
    const uploadSong = (fields = {}, account = user, file = FILES.mp3, name = 'river-song.mp3') => {
      const req = call('post', '/songs', account);
      for (const [key, value] of Object.entries({ duration: 200.5, waveform: '0,50,100', ...fields })) req.field(key, String(value));
      return req.attach('audio', file, name);
    };
    const addSong = async (...args) => {
      const res = await uploadSong(...args);
      assert.equal(res.status, 201, res.body.message);
      return res.body.data;
    };
    const part = (song, changes = {}) => ({ songId: song.id, startTime: 30, endTime: 75.5, volume: 0.4, ...changes });

    test('stores a song as a private file of the Space, apart from the memories', async () => {
      const song = await addSong();
      assert.deepEqual([song.name, song.duration, song.waveform], ['river-song.mp3', 200.5, [0, 50, 100]]);
      assert.match(song.url, /^https:\/\/ik\.imagekit\.io\/test_account\/my-chapters\/memospace-songs\/.*ik-s=/);
      const [stored] = [...fakeImageKit.files.values()];
      assert.equal(stored.isPrivate, true);
      assert.ok(stored.filePath.startsWith(`/my-chapters/memospace-songs/${user.spaceId}/`));
      const text = JSON.stringify(song);
      assert.ok(!text.includes('imageKit') && !text.includes('file_'));
      const record = await MemorySong.findOne().lean();
      assert.deepEqual([record.spaceId.toString(), record.fileSize, record.mimeType], [user.spaceId, FILES.mp3.length, 'audio/mpeg']);
    });

    test('lists the newest song first, and never those of another user', async () => {
      await addSong({}, user, FILES.mp3, 'first.mp3');
      await addSong({}, user, FILES.m4a, 'second.m4a');
      await addSong({}, other, FILES.mp3, 'foreign.mp3');
      assert.deepEqual((await call('get', '/songs')).body.data.map((song) => song.name), ['second.m4a', 'first.mp3']);
    });

    test('refuses what is not audio, has no length or no file, and leaves nothing behind', async () => {
      assert.equal((await uploadSong({}, user, FILES.text, 'song.mp3')).status, 415);
      assert.equal((await uploadSong({}, user, FILES.jpg, 'song.mp3')).status, 415);
      assert.equal((await uploadSong({ duration: 0.2 })).body.errors[0].field, 'duration');
      assert.equal((await uploadSong({ duration: 'long' })).status, 400);
      assert.equal((await uploadSong({ waveform: '0,500' })).status, 400);
      assert.equal((await call('post', '/songs').field('duration', '10')).status, 400);
      assert.deepEqual([fakeImageKit.uploadCount, await MemorySong.countDocuments()], [0, 0]);
      await waitFor(async () => (await temporaryFiles()).length === 0, 'temporary files were left');
    });

    test('is optional, and is saved with its part and volume in every template', async () => {
      const song = await addSong();
      assert.equal((await createMemory()).music, null);
      for (const templateId of ['curved-gallery', 'orbit-gallery', '3d-world-gallery', 'memory-book']) {
        const memory = await createMemory({ templateId, music: part(song) });
        const { music } = (await call('get', `/memories/${memory.id}`)).body.data;
        assert.deepEqual([music.song.id, music.startTime, music.endTime, music.volume], [song.id, 30, 75.5, 0.4]);
        assert.equal(music.song.url, song.url);
      }
      const stored = (await Memory.findOne({ music: { $ne: null } }).lean()).music;
      assert.deepEqual(Object.keys(stored).sort(), ['endTime', 'songId', 'startTime', 'volume']);
    });

    test('is added to, changed in and removed from an existing memory, without touching the rest', async () => {
      const [first, second] = [await addSong(), await addSong({}, user, FILES.aac, 'b.aac')];
      const { memory } = await createMemoryWith([jpg()], { travelDate: '2026-12-20' });
      const patch = async (body) => (await call('patch', `/memories/${memory.id}`).send(body)).body.data;
      assert.equal((await patch({ music: part(first) })).music.song.id, first.id);
      assert.equal((await patch({ music: part(second, { startTime: 0, endTime: 60 }) })).music.endTime, 60);
      const renamed = await patch({ title: 'Landour' });
      assert.deepEqual([renamed.title, renamed.music.song.id, renamed.travelDate], ['Landour', second.id, '2026-12-20']);
      assert.equal((await patch({ music: null })).music, null);
      assert.equal(await MemorySong.countDocuments(), 2);
    });

    test('is a part of 1 to 60 seconds that lies in the song', async () => {
      const song = await addSong();
      const send = (startTime, endTime, changes) => call('post', '/memories').send({ title: 'Trip', templateId: 'memory-book', music: part(song, { startTime, endTime, ...changes }) });
      for (const [startTime, endTime] of [[0, 60], [10.1, 70.1], [140.5, 200.5], [5, 6]]) {
        assert.equal((await send(startTime, endTime)).status, 201, `${startTime} to ${endTime}`);
      }
      for (const [startTime, endTime] of [[0, 60.5], [0, 200], [50, 50], [50, 40], [-1, 20], [180, 230]]) {
        assert.equal((await send(startTime, endTime)).status, 400, `${startTime} to ${endTime}`);
      }
      assert.equal((await send(0, 30, { volume: 1.5 })).status, 400);
      assert.equal((await send(0, 30, { songId: 'nope' })).status, 400);
      assert.equal((await send(0, 30, { volume: undefined })).body.data.music.volume, 0.6);
    });

    test('cannot use the song of another user', async () => {
      const foreign = await addSong({}, other);
      const { memory } = await createMemoryWith([jpg()]);
      assert.equal((await call('post', '/memories').send({ title: 'Trip', templateId: 'memory-book', music: part(foreign) })).status, 404);
      assert.equal((await call('patch', `/memories/${memory.id}`).send({ music: part(foreign) })).status, 404);
      assert.equal((await call('get', `/memories/${memory.id}`)).body.data.music, null);
    });

    test('keeps the song for other memories when a memory is deleted', async () => {
      const song = await addSong();
      const { memory } = await createMemoryWith([jpg()], { title: 'Songs', music: part(song) });
      const kept = await createMemoryWith([jpg()], { music: part(song) });
      assert.equal((await call('delete', `/memories/${memory.id}`)).status, 200);
      await cleanupDone();
      assert.ok(fakeImageKit.paths().some((filePath) => filePath.includes('memospace-songs')));
      assert.equal((await call('get', `/memories/${kept.memory.id}`)).body.data.music.song.id, song.id);
    });
  });

  describe('Security', () => {
    test('requires a session on every route', async () => {
      const id = MISSING_ID;
      const routes = [
        ['get', '/templates'], ['patch', '/templates/curved-gallery'], ['get', '/memories'], ['post', '/memories'],
        ['get', `/memories/${id}`], ['patch', `/memories/${id}`], ['delete', `/memories/${id}`],
        ['get', `/memories/${id}/media`], ['post', `/memories/${id}/media`], ['put', `/memories/${id}/media/order`],
        ['patch', `/memories/${id}/media/${id}`], ['delete', `/memories/${id}/media/${id}`],
        ['put', `/memories/${id}/media/${id}/audio`], ['delete', `/memories/${id}/media/${id}/audio`],
        ['get', '/songs'], ['post', '/songs']
      ];
      for (const [method, url] of routes) {
        assert.equal((await request(app)[method](`${API}${url}`)).status, 401, `${method} ${url}`);
      }
    });

    test('another user cannot see, change, add to or delete a memory', async () => {
      const { memory, media } = await createMemoryWith([jpg(), jpg()]);
      const memoryUrl = `/memories/${memory.id}`;
      const mediaUrl = `${memoryUrl}/media/${media[0].id}`;
      await call('put', `${mediaUrl}/audio`).attach('audio', FILES.mp3, 'a.mp3');
      const uploads = fakeImageKit.uploadCount;

      assert.equal((await call('get', '/memories', other)).body.data.length, 0);
      const attempts = [
        call('get', memoryUrl, other),
        call('patch', memoryUrl, other).send({ title: 'Mine now' }),
        call('delete', memoryUrl, other),
        call('get', `${memoryUrl}/media`, other),
        upload(memory.id, [jpg()], other),
        call('put', `${memoryUrl}/media/order`, other).send({ mediaIds: media.map((item) => item.id) }),
        call('patch', mediaUrl, other).send({ note: 'hi' }),
        call('delete', mediaUrl, other),
        call('put', `${mediaUrl}/audio`, other).attach('audio', FILES.mp3, 'b.mp3'),
        call('delete', `${mediaUrl}/audio`, other)
      ];
      for (const attempt of attempts) assert.equal((await attempt).status, 404);

      assert.equal(fakeImageKit.uploadCount, uploads);
      assert.equal(fakeImageKit.files.size, 3);
      const list = (await call('get', `${memoryUrl}/media`)).body.data;
      assert.equal(list.length, 2);
      assert.equal(list[0].note, '');
      assert.equal(list[0].audio.originalFileName, 'a.mp3');
    });

    test('a media item cannot be reached through the user\'s other memory', async () => {
      const { media } = await createMemoryWith([jpg(), jpg()]);
      const second = await createMemoryWith([jpg()]);
      const res = await call('delete', `/memories/${second.memory.id}/media/${media[0].id}`);
      assert.equal(res.status, 404);
      assert.equal(await MemoryMedia.countDocuments(), 3);
    });

    test('rejects malformed IDs', async () => {
      assert.equal((await call('get', '/memories/not-an-id')).status, 400);
      assert.equal((await call('get', `/memories/${MISSING_ID}`)).status, 404);
    });
  });

  test('detects file types from their content', () => {
    const kinds = Object.fromEntries(Object.entries(FILES).map(([name, buffer]) => [name, detectFileType(buffer)?.extension ?? null]));
    assert.deepEqual(kinds, { jpg: 'jpg', png: 'png', heic: 'heic', mp4: 'mp4', mov: 'mov', mp3: 'mp3', m4a: 'm4a', aac: 'aac', text: null });
    assert.equal(detectFileType(FILES.mp4, 'audio/mp4').extension, 'm4a');
    assert.equal(detectFileType(Buffer.from('short')), null);
  });
});
