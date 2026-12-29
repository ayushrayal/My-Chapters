import http from 'node:http';
import busboy from 'busboy';

/**
 * A local stand-in for ImageKit's upload and media APIs, so tests run the real SDK over HTTP.
 * The SDK reads its address when it is created, so load the app after this file with `await import()`.
 */
process.env.IMAGEKIT_PRIVATE_KEY = 'private_test_key';
// Left at the example value, as happened in practice: delivery must not depend on it
process.env.IMAGEKIT_URL_ENDPOINT = 'https://ik.imagekit.io/your_imagekit_id';
const ACCOUNT_URL = 'https://ik.imagekit.io/test_account';

export const fakeImageKit = {
  files: new Map(), // fileId -> { filePath, size, isPrivate }
  uploadCount: 0,
  activeUploads: 0,
  maxActiveUploads: 0,
  uploadDelayMs: 0,
  /** Return an HTTP status to make a call fail: (operation, details) => number | undefined */
  failWith: () => undefined,
  onUploaded: async () => {},
  deletedFileIds: [],

  reset() {
    Object.assign(this, { uploadCount: 0, activeUploads: 0, maxActiveUploads: 0, uploadDelayMs: 0, deletedFileIds: [] });
    this.files.clear();
    this.failWith = () => undefined;
    this.onUploaded = async () => {};
  },
  paths() {
    return [...this.files.values()].map((file) => file.filePath);
  }
};

function reply(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

function handleUpload(req, res) {
  const fake = fakeImageKit;
  const fields = {};
  let size = 0;
  fake.activeUploads += 1;
  fake.maxActiveUploads = Math.max(fake.maxActiveUploads, fake.activeUploads);
  const parser = busboy({ headers: req.headers });
  parser.on('field', (name, value) => (fields[name] = value));
  parser.on('file', (_name, stream) => stream.on('data', (chunk) => (size += chunk.length)));
  parser.on('close', async () => {
    await new Promise((resolve) => setTimeout(resolve, fake.uploadDelayMs));
    fake.activeUploads -= 1;
    const failure = fake.failWith('upload', { ...fields, size });
    if (failure) return reply(res, failure, { message: 'Injected failure' });

    const fileId = `file_${++fake.uploadCount}`;
    const filePath = `${fields.folder}/${fields.fileName}`;
    fake.files.set(fileId, { filePath, size, isPrivate: fields.isPrivateFile === 'true' });
    await fake.onUploaded(filePath);
    return reply(res, 200, {
      fileId,
      filePath,
      name: fields.fileName,
      size,
      url: `${ACCOUNT_URL}${filePath}`,
      width: 1600,
      height: 1200,
      ...(filePath.includes('/videos/') && { duration: 12 })
    });
  });
  req.pipe(parser);
}

async function handleDelete(req, res) {
  const fake = fakeImageKit;
  if (req.url.startsWith('/v1/folder')) {
    let body = '';
    for await (const chunk of req) body += chunk;
    const { folderPath } = JSON.parse(body);
    const failure = fake.failWith('delete', { folderPath });
    if (failure) return reply(res, failure, { message: 'Injected failure' });
    for (const [id, file] of fake.files) if (file.filePath.startsWith(`${folderPath}/`)) fake.files.delete(id);
    return reply(res, 204);
  }
  const fileId = req.url.split('/').pop();
  const failure = fake.failWith('delete', { fileId });
  if (failure) return reply(res, failure, { message: 'Injected failure' });
  fake.deletedFileIds.push(fileId);
  return fake.files.delete(fileId) ? reply(res, 204) : reply(res, 404, { message: 'File not found' });
}

const describeFile = ([fileId, file]) => ({ fileId, filePath: file.filePath, url: `${ACCOUNT_URL}${file.filePath}?updatedAt=1` });

async function handleMove(req, res) {
  const fake = fakeImageKit;
  let body = '';
  for await (const chunk of req) body += chunk;
  const { sourceFilePath, destinationPath } = JSON.parse(body);
  const failure = fake.failWith('move', { sourceFilePath });
  if (failure) return reply(res, failure, { message: 'Injected failure' });
  const entry = [...fake.files].find(([, file]) => file.filePath === sourceFilePath);
  if (!entry) return reply(res, 404, { message: 'File not found' });
  entry[1].filePath = `${destinationPath}/${sourceFilePath.split('/').pop()}`;
  return reply(res, 204);
}

function handleGet(req, res) {
  const files = [...fakeImageKit.files];
  const [, fileId] = req.url.match(/^\/v1\/files\/([^/]+)\/details/) || [];
  if (!fileId) return reply(res, 200, files.map(describeFile));
  const entry = files.find(([id]) => id === fileId);
  return entry ? reply(res, 200, describeFile(entry)) : reply(res, 404, { message: 'File not found' });
}

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/v1/files/move') return handleMove(req, res);
  if (req.method === 'POST' && req.url === '/v1/folder') return reply(res, 201, {});
  if (req.method === 'GET' && req.url.startsWith('/v1/files')) return handleGet(req, res);
  if (req.method === 'POST' && req.url === '/api/v1/files/upload') return handleUpload(req, res);
  if (req.method === 'DELETE') return handleDelete(req, res);
  return reply(res, 404, { message: 'Not found' });
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
server.unref();
process.env.IMAGE_KIT_BASE_URL = `http://127.0.0.1:${server.address().port}`;

export function stopFakeImageKit() {
  server.closeAllConnections();
  server.close();
}
