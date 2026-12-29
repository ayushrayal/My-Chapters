import http from 'node:http';
import https from 'node:https';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/**
 * A minimal `fetch` for large streamed uploads. Node's own fetch reads a streamed request body
 * into memory much faster than the network can send it; node:https waits for the network.
 * @param {string | URL} url
 * @param {RequestInit} init
 * @returns {Promise<Response>}
 */
export async function streamingFetch(url, { method = 'GET', headers, body, signal } = {}) {
  const target = new URL(url);
  const { request } = target.protocol === 'http:' ? http : https;
  const req = request(target, { method, headers: Object.fromEntries(new Headers(headers)), signal });
  const response = new Promise((resolve, reject) => req.once('response', resolve).once('error', reject));

  const sending = pipeline(body ? Readable.from(body) : Readable.from([]), req);
  // The server may answer, for example with an error, before the whole body was sent
  const res = await Promise.race([response, sending.then(() => response)]);
  sending.catch(() => {});

  const chunks = [];
  for await (const chunk of res) chunks.push(chunk);
  return new Response(chunks.length > 0 ? Buffer.concat(chunks) : null, {
    status: res.statusCode,
    statusText: res.statusMessage,
    headers: { 'Content-Type': res.headers['content-type'] || 'application/json' }
  });
}
