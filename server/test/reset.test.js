import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { createApp } from '../src/app.js';
import { createMemoryUserRepo } from '../src/repos/userRepo.js';
import {
  newToken, hashToken, checkToken, Rejected, EXPIRY_MINUTES, NEUTRAL_REPLY,
} from '../src/services/resetService.js';

process.env.RESET_TOKEN_IN_RESPONSE = 'true';

const SECRET = 'test-secret-not-for-production';
let server, base, users;
let learnerEmail = 'reset-me@test.my';

before(async () => {
  users = createMemoryUserRepo();
  const app = createApp({ users, secret: SECRET });
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;

  await fetch(`${base}/api/auth/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'Reset Tester', email: learnerEmail,
      password: 'the-old-password', role: 'learner',
    }),
  });
});

after(() => server?.close());

const call = async (method, path, body, token) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

/* ── the token itself ─────────────────────────────────────────────────── */

test('TC-168 a reset token is random, and only its hash is meant to be stored', () => {
  const a = newToken();
  const b = newToken();
  assert.notEqual(a.token, b.token, 'two tokens must never collide');
  assert.ok(a.token.length >= 40, a.token.length);
  assert.equal(a.tokenHash.length, 64, 'sha-256 hex');
  assert.notEqual(a.tokenHash, a.token);
  assert.equal(hashToken(a.token), a.tokenHash);
});

test('TC-169 a token expires, and the expiry is checked not assumed', () => {
  const { expiresAt } = newToken(new Date('2026-12-09T10:00:00Z'));
  assert.equal(expiresAt.toISOString(), '2026-12-09T10:30:00.000Z');
  assert.equal(EXPIRY_MINUTES, 30);

  const row = { expires_at: '2026-12-09T10:30:00Z', used_at: null };
  assert.equal(checkToken(row, new Date('2026-12-09T10:29:00Z')).ok, true);
  assert.equal(checkToken(row, new Date('2026-12-09T10:31:00Z')).reason, Rejected.EXPIRED);
});

test('TC-170 a spent token is refused even before it expires', () => {
  const row = { expires_at: '2099-01-01T00:00:00Z', used_at: '2026-12-09T10:05:00Z' };
  assert.equal(checkToken(row, new Date('2026-12-09T10:06:00Z')).reason, Rejected.USED);
});

test('TC-171 an unknown token is refused', () => {
  assert.equal(checkToken(null).reason, Rejected.UNKNOWN);
});

/* ── over HTTP ────────────────────────────────────────────────────────── */

test('TC-172 the reply is the same for a known and an unknown address', async () => {
  /* Otherwise the form becomes a way of discovering which children have
     accounts here. */
  const known = await call('POST', '/api/auth/forgot-password', { email: learnerEmail });
  const unknown = await call('POST', '/api/auth/forgot-password', { email: 'nobody@test.my' });

  assert.equal(known.status, 200);
  assert.equal(unknown.status, 200);
  assert.equal(known.body.message, NEUTRAL_REPLY);
  assert.equal(unknown.body.message, NEUTRAL_REPLY);
  assert.equal(unknown.body.token, undefined, 'no token for an address with no account');
});

test('TC-173 a reset link changes the password, and the old one stops working', async () => {
  const asked = await call('POST', '/api/auth/forgot-password', { email: learnerEmail });
  const token = asked.body.token;
  assert.ok(token, 'the local-only token should be present with RESET_TOKEN_IN_RESPONSE on');

  const done = await call('POST', '/api/auth/reset-password',
    { token, password: 'a-brand-new-password' });
  assert.equal(done.status, 200, JSON.stringify(done.body));

  const oldWay = await call('POST', '/api/auth/login',
    { email: learnerEmail, password: 'the-old-password' });
  assert.equal(oldWay.status, 401, 'the old password must stop working');

  const newWay = await call('POST', '/api/auth/login',
    { email: learnerEmail, password: 'a-brand-new-password' });
  assert.equal(newWay.status, 200, 'the new password must work');
});

test('TC-174 a token cannot be used twice', async () => {
  const asked = await call('POST', '/api/auth/forgot-password', { email: learnerEmail });
  const token = asked.body.token;
  await call('POST', '/api/auth/reset-password', { token, password: 'first-use-password' });
  const second = await call('POST', '/api/auth/reset-password', { token, password: 'second-use-password' });
  assert.equal(second.status, 400);
  assert.equal(second.body.error, Rejected.USED);
});

test('TC-175 asking again invalidates the previous link', async () => {
  /* A link read over someone's shoulder stops working as soon as the real
     owner asks for a new one. */
  const first = (await call('POST', '/api/auth/forgot-password', { email: learnerEmail })).body.token;
  const second = (await call('POST', '/api/auth/forgot-password', { email: learnerEmail })).body.token;
  assert.notEqual(first, second);

  const withOld = await call('POST', '/api/auth/reset-password',
    { token: first, password: 'should-not-work' });
  assert.equal(withOld.status, 400);
  assert.equal(withOld.body.error, Rejected.USED);

  const withNew = await call('POST', '/api/auth/reset-password',
    { token: second, password: 'should-work-fine' });
  assert.equal(withNew.status, 200);
});

test('TC-176 a short password is refused', async () => {
  const token = (await call('POST', '/api/auth/forgot-password', { email: learnerEmail })).body.token;
  const out = await call('POST', '/api/auth/reset-password', { token, password: 'short' });
  assert.equal(out.status, 400);
  assert.match(out.body.error, /at least 8/);
});

test('TC-177 a reset clears any lockout', async () => {
  /* Three bad sign-ins lock the account. A learner who then remembers to
     reset should not also have to wait out the lockout. */
  for (let i = 0; i < 3; i++) {
    await call('POST', '/api/auth/login', { email: learnerEmail, password: 'wrong' });
  }
  const locked = await call('POST', '/api/auth/login',
    { email: learnerEmail, password: 'should-work-fine' });
  assert.equal(locked.status, 423, 'the account should be locked by now');

  const token = (await call('POST', '/api/auth/forgot-password', { email: learnerEmail })).body.token;
  await call('POST', '/api/auth/reset-password', { token, password: 'after-the-lockout' });

  const after = await call('POST', '/api/auth/login',
    { email: learnerEmail, password: 'after-the-lockout' });
  assert.equal(after.status, 200, 'the reset should have cleared the lockout');
});

test('TC-178 the token is withheld from the response unless explicitly enabled', async () => {
  /* The flag is what keeps a local convenience from becoming a way to reset
     anybody's password in a deployed system. */
  const previous = process.env.RESET_TOKEN_IN_RESPONSE;
  process.env.RESET_TOKEN_IN_RESPONSE = 'false';
  const out = await call('POST', '/api/auth/forgot-password', { email: learnerEmail });
  assert.equal(out.status, 200);
  assert.equal(out.body.token, undefined, 'the token must not be returned by default');
  assert.equal(out.body.message, NEUTRAL_REPLY);
  process.env.RESET_TOKEN_IN_RESPONSE = previous;
});
