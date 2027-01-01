import http from 'node:http';
import busboy from 'busboy';

/**
 * A stand-in for ImageKit that keeps the content of its files and delivers them, which the yearly
 * film needs. `fake-imagekit.js` only keeps names. Load the app after this file with `await import()`.
 */
process.env.IMAGEKIT_PRIVATE_KEY = 'private_test_key';

export const mediaStore = {
  files: new Map(), // fileId -> { filePath, content, isPrivate }
  uploadCount: 0,
  deletedFileIds: [],
  readCount: 0,
  /** Return an HTTP status to make a call fail: (operation, filePath) => number | undefined */
  failWith: () => undefined,
  onUploaded: async () => {},
  ignoresRange: false,

  reset() {
    Object.assign(this, { uploadCount: 0, deletedFileIds: [], readCount: 0, failWith: () => undefined, onUploaded: async () => {}, ignoresRange: false });
    this.files.clear();
  },
  paths() {
    return [...this.files.values()].map((file) => file.filePath);
  },
  /** Puts a file in place without an upload. */
  add(filePath, content) {
    const fileId = `file_${(this.uploadCount += 1)}`;
    this.files.set(fileId, { filePath, content, isPrivate: true });
    return { imageKitFileId: fileId, imageKitFilePath: filePath, imageKitUrl: `${accountUrl}${filePath}` };
  }
};

function reply(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

function receive(req, res) {
  const fields = {};
  const chunks = [];
  const parser = busboy({ headers: req.headers });
  parser.on('field', (name, value) => (fields[name] = value));
  parser.on('file', (_name, stream) => stream.on('data', (chunk) => chunks.push(chunk)));
  parser.on('close', async () => {
    const filePath = `${fields.folder}/${fields.fileName}`;
    const failure = mediaStore.failWith('upload', filePath);
    if (failure) return reply(res, failure, { message: 'Injected failure' });
    const fileId = `file_${(mediaStore.uploadCount += 1)}`;
    mediaStore.files.set(fileId, { filePath, content: Buffer.concat(chunks), isPrivate: fields.isPrivateFile === 'true' });
    await mediaStore.onUploaded(filePath);
    return reply(res, 200, { fileId, filePath, name: fields.fileName, url: `${accountUrl}${filePath}` });
  });
  req.pipe(parser);
}

function deliver(req, res) {
  const url = new URL(req.url, 'http://localhost');
  mediaStore.readCount += 1;
  const filePath = decodeURIComponent(url.pathname.replace('/account', '').replace(/\/tr:[^/]+/, ''));
  const file = [...mediaStore.files.values()].find((item) => item.filePath === filePath);
  const failure = mediaStore.failWith('read', filePath);
  if (failure) return reply(res, failure, { message: 'Injected failure' });
  if (!file) return reply(res, 404, { message: 'Not found' });
  if (file.isPrivate && !url.searchParams.get('ik-s')) return reply(res, 401, { message: 'Not signed' });
  const [, start, end] = (!mediaStore.ignoresRange && req.headers.range?.match(/^bytes=(\d+)-(\d+)$/)) || [];
  const content = start === undefined ? file.content : file.content.subarray(Number(start), Number(end) + 1);
  res.writeHead(start === undefined ? 200 : 206, { 'Content-Length': content.length });
  return res.end(content);
}

function remove(req, res) {
  const fileId = req.url.split('/').pop();
  const failure = mediaStore.failWith('delete', fileId);
  if (failure) return reply(res, failure, { message: 'Injected failure' });
  mediaStore.deletedFileIds.push(fileId);
  return mediaStore.files.delete(fileId) ? reply(res, 204) : reply(res, 404, { message: 'Not found' });
}

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api/v1/files/upload') return receive(req, res);
  if (req.method === 'DELETE') return remove(req, res);
  if (req.method === 'GET' && req.url.startsWith('/account/')) return deliver(req, res);
  return reply(res, 404, { message: 'Not found' });
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
server.unref();
const origin = `http://127.0.0.1:${server.address().port}`;
const accountUrl = `${origin}/account`;
process.env.IMAGE_KIT_BASE_URL = origin;

export function stopMediaStore() {
  server.closeAllConnections();
  server.close();
}
