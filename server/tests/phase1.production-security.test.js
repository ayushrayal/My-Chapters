// Runs the real app in production mode. The environment must be set before the app is imported.
process.env.NODE_ENV = 'production';
process.env.CLIENT_URL = 'https://my-chapters.example';
process.env.ALLOWED_ORIGINS = '';
process.env.COOKIE_SAMESITE = 'lax';

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import request from 'supertest';

const EVIL = 'https://evil.example';
const APPROVED = 'https://my-chapters.example';

let app;
let env;
let db;
let cookie;
let signinSetCookie;

describe('Phase 1 - Production security', () => {
  before(async () => {
    db = await import('./setup.js');
    await db.setupTestDatabase();
    ({ default: app } = await import('../src/app.js'));
    ({ env } = await import('../src/config/env.js'));

    await request(app).post('/api/auth/signup').set('Origin', APPROVED).send({
      username: 'prodsec',
      email: 'prodsec@example.com',
      password: 'SecurePass123',
      spaceName: 'Prod Sec Space',
      accessCode: env.ACCESS_CODE
    });
    const signin = await request(app)
      .post('/api/auth/signin')
      .set('Origin', APPROVED)
      .send({ identifier: 'prodsec', password: 'SecurePass123' });
    assert.equal(signin.status, 200);
    signinSetCookie = signin.headers['set-cookie'][0];
    cookie = signinSetCookie.split(';')[0];
  });

  after(async () => {
    await db.clearTestDatabase();
    await db.teardownTestDatabase();
  });

  test('session cookie is HttpOnly, Secure and SameSite=Lax', () => {
    assert.match(signinSetCookie, /HttpOnly/i);
    assert.match(signinSetCookie, /Secure/i);
    assert.match(signinSetCookie, /SameSite=Lax/i);
  });

  test('approved frontend gets credentialed CORS access', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', cookie).set('Origin', APPROVED);
    assert.equal(res.status, 200);
    assert.equal(res.headers['access-control-allow-origin'], APPROVED);
    assert.equal(res.headers['access-control-allow-credentials'], 'true');
  });

  test('other websites, localhost and "null" get no CORS access, including preflight', async () => {
    for (const origin of [EVIL, 'http://localhost:5173', 'null', `${APPROVED}.evil.example`]) {
      const read = await request(app).get('/api/auth/me').set('Cookie', cookie).set('Origin', origin);
      assert.equal(read.headers['access-control-allow-origin'], undefined, origin);
      const preflight = await request(app)
        .options('/api/goodbits')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST');
      assert.equal(preflight.headers['access-control-allow-origin'], undefined, origin);
    }
  });

  test('other websites cannot perform any write, and nothing is stored', async () => {
    const attempts = [
      ['post', '/api/goodbits', { date: '2026-01-01', description: 'forged' }],
      ['post', '/api/dayflow/schedule/rest-day', { date: '2026-01-01' }],
      ['put', '/api/gymflow/workout/2026-01-01', { bodyParts: [] }],
      ['patch', '/api/someday/items/67431234567890abcdef1001', { name: 'forged' }],
      ['delete', '/api/goodbits/67431234567890abcdef1001', {}],
      ['post', '/api/auth/logout', {}]
    ];
    for (const [method, url, body] of attempts) {
      const res = await request(app)[method](url).set('Cookie', cookie).set('Origin', EVIL).send(body);
      assert.equal(res.status, 403, `${method} ${url}`);
    }
    // An HTML form post, and a browser that omits Origin
    const form = await request(app).post('/api/goodbits').set('Cookie', cookie).set('Origin', EVIL).type('form').send({ date: '2026-01-01', description: 'forged' });
    assert.equal(form.status, 403);
    const noOrigin = await request(app).post('/api/goodbits').set('Cookie', cookie).set('Sec-Fetch-Site', 'cross-site').send({ date: '2026-01-01', description: 'forged' });
    assert.equal(noOrigin.status, 403);

    const month = await request(app).get('/api/goodbits/month?monthKey=2026-01').set('Cookie', cookie);
    assert.equal(month.status, 200);
    assert.equal(month.body.data.totalCount, 0);
  });

  test('the app served from its own host can write even if CLIENT_URL differs', async () => {
    const res = await request(app)
      .post('/api/goodbits')
      .set('Cookie', cookie)
      .set('Host', 'my-chapters.onrender.com')
      .set('Origin', 'https://my-chapters.onrender.com')
      .send({ date: '2026-02-01', description: 'Same host write' });
    assert.equal(res.status, 201);
  });

  test('login rate limit cannot be skipped with the test header or a spoofed forwarded IP', async () => {
    const statuses = [];
    for (let i = 0; i < 12; i++) {
      const res = await request(app)
        .post('/api/auth/signin')
        .set('x-bypass-test-ratelimit', 'true')
        // The hosting proxy appends the real address; the client controls only what comes before it
        .set('X-Forwarded-For', `10.0.0.${i}, 203.0.113.9`)
        .send({ identifier: 'prodsec', password: 'WrongPass123' });
      statuses.push(res.status);
    }
    assert.deepEqual(statuses.slice(0, 10), Array(10).fill(401));
    assert.deepEqual(statuses.slice(10), [429, 429]);
  });
});
