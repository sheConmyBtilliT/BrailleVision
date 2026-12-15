import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { createApp } from '../src/app.js';
import { createMemoryUserRepo } from '../src/repos/userRepo.js';
import { MAX_FAILED_ATTEMPTS } from '../src/services/authService.js';

const SECRET = 'test-secret-not-for-production';
let server, base, users;

before(async () => {
  users = createMemoryUserRepo();
  users._classes.push({ class_id: 1, teacher_id: 3, class_name: '3B', academic_year: '2026' });
  const app = createApp({ users, secret: SECRET });
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server?.close());

const call = async (method, path, { body, token } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

const register = (over = {}) => call('POST', '/api/auth/register', {
  body: {
    name: 'Aisyah R', email: `a${Math.random().toString(36).slice(2, 8)}@s.my`,
    password: 'slate-and-stylus', role: 'learner', ...over,
  },
});

/* ── FR 1.1 register ──────────────────────────────────────────────────── */
test('TC-34 a learner can register and is returned a token', async () => {
  const { status, body } = await register();
  assert.equal(status, 201);
  assert.ok(body.token);
  assert.equal(body.user.role, 'learner');
  assert.equal(body.user.preferences.textScale, 1);
  assert.equal(body.user.preferences.speechEnabled, true);
});

test('TC-35 a password hash is never returned to the client', async () => {
  const { body } = await register();
  const serialised = JSON.stringify(body);
  assert.doesNotMatch(serialised, /password_hash|\$2[aby]\$/);
});

test('TC-36 registration rejects a bad role, short password and bad email', async () => {
  assert.equal((await register({ role: 'admin' })).status, 400);
  assert.equal((await register({ password: 'short' })).status, 400);
  assert.equal((await register({ email: 'not-an-email' })).status, 400);
  assert.equal((await register({ name: '' })).status, 400);
});

test('TC-37 a duplicate email is refused', async () => {
  const email = 'dup@s.my';
  assert.equal((await register({ email })).status, 201);
  const second = await register({ email });
  assert.equal(second.status, 409);
});

/* ── FR 1.2 login and NFR 5 lockout ───────────────────────────────────── */
test('TC-38 correct credentials return a token', async () => {
  const email = 'login@s.my';
  await register({ email });
  const { status, body } = await call('POST', '/api/auth/login', {
    body: { email, password: 'slate-and-stylus' },
  });
  assert.equal(status, 200);
  assert.ok(body.token);
});

test('TC-39 a wrong password reports the attempts remaining', async () => {
  const email = 'wrong@s.my';
  await register({ email });
  const first = await call('POST', '/api/auth/login', { body: { email, password: 'nope-nope' } });
  assert.equal(first.status, 401);
  assert.equal(first.body.attemptsRemaining, MAX_FAILED_ATTEMPTS - 1);
});

test('TC-40 three failed attempts lock the account (NFR 5)', async () => {
  const email = 'lock@s.my';
  await register({ email });
  let last;
  for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
    last = await call('POST', '/api/auth/login', { body: { email, password: 'bad-password' } });
  }
  assert.equal(last.status, 423, 'the third failure locks the account');
  assert.ok(last.body.lockedForSeconds > 0);
});

test('TC-41 a locked account is refused even with the correct password', async () => {
  const email = 'locked2@s.my';
  await register({ email });
  for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
    await call('POST', '/api/auth/login', { body: { email, password: 'bad-password' } });
  }
  const { status } = await call('POST', '/api/auth/login', {
    body: { email, password: 'slate-and-stylus' },
  });
  assert.equal(status, 423);
});

test('TC-42 a successful sign-in clears the failure counter', async () => {
  const email = 'reset@s.my';
  await register({ email });
  await call('POST', '/api/auth/login', { body: { email, password: 'bad-password' } });
  await call('POST', '/api/auth/login', { body: { email, password: 'slate-and-stylus' } });
  const after = await call('POST', '/api/auth/login', { body: { email, password: 'bad-password' } });
  assert.equal(after.body.attemptsRemaining, MAX_FAILED_ATTEMPTS - 1, 'counter restarted');
});

test('TC-43 an unknown email is refused in the same shape as a wrong password', async () => {
  const unknown = await call('POST', '/api/auth/login', {
    body: { email: 'nobody@s.my', password: 'whatever-it-is' },
  });
  assert.equal(unknown.status, 401);
  // must not reveal whether the address is registered
  assert.equal(unknown.body.attemptsRemaining, undefined);
});

/* ── auth guard ───────────────────────────────────────────────────────── */
test('TC-44 protected routes refuse a missing or invalid token', async () => {
  assert.equal((await call('GET', '/api/auth/me')).status, 401);
  assert.equal((await call('GET', '/api/auth/me', { token: 'rubbish' })).status, 401);
});

test('TC-45 a valid token returns the account with its preferences', async () => {
  const { body } = await register();
  const { status, body: me } = await call('GET', '/api/auth/me', { token: body.token });
  assert.equal(status, 200);
  assert.equal(me.user.email, body.user.email);
  assert.ok(me.user.preferences);
});

/* ── FR 1.5 profile ───────────────────────────────────────────────────── */
test('TC-46 a learner can edit their own profile', async () => {
  const { body } = await register();
  const { status, body: out } = await call('PATCH', '/api/auth/me', {
    token: body.token, body: { name: 'Aisyah Rahman' },
  });
  assert.equal(status, 200);
  assert.equal(out.user.name, 'Aisyah Rahman');
});

test('TC-47 a profile cannot take an email already in use', async () => {
  const taken = 'taken@s.my';
  await register({ email: taken });
  const { body } = await register();
  const { status } = await call('PATCH', '/api/auth/me', {
    token: body.token, body: { email: taken },
  });
  assert.equal(status, 409);
});

/* ── FR 1.8-1.12 preferences ──────────────────────────────────────────── */
test('TC-48 the four accessibility preferences can be changed', async () => {
  const { body } = await register();
  const { status, body: out } = await call('PATCH', '/api/me/preferences', {
    token: body.token,
    body: { textScale: 1.6, highContrast: true, speechEnabled: false, hapticEnabled: true },
  });
  assert.equal(status, 200);
  assert.deepEqual(out.preferences, {
    textScale: 1.6, highContrast: true, speechEnabled: false, hapticEnabled: true,
  });
});

test('TC-49 preferences persist and are returned on the next request', async () => {
  const { body } = await register();
  await call('PATCH', '/api/me/preferences', {
    token: body.token, body: { highContrast: true },
  });
  const { body: me } = await call('GET', '/api/auth/me', { token: body.token });
  assert.equal(me.user.preferences.highContrast, true, 'applied across every screen (FR 1.12)');
});

test('TC-50 an out-of-range text scale is rejected', async () => {
  const { body } = await register();
  assert.equal((await call('PATCH', '/api/me/preferences', {
    token: body.token, body: { textScale: 9 },
  })).status, 400);
  assert.equal((await call('PATCH', '/api/me/preferences', {
    token: body.token, body: { highContrast: 'yes' },
  })).status, 400);
});

/* ── FR 1.6, 1.7 and the role guard ───────────────────────────────────── */
test('TC-51 a learner cannot reach a caregiver-only route', async () => {
  const { body } = await register();
  const { status } = await call('GET', '/api/me/learners', { token: body.token });
  assert.equal(status, 403);
});

test('TC-52 a caregiver links to a learner and then sees only that learner', async () => {
  const learnerEmail = 'child@s.my';
  await register({ email: learnerEmail });
  const other = await register({ email: 'other-child@s.my' });
  assert.equal(other.status, 201);

  const carer = await register({ email: 'parent@s.my', role: 'caregiver' });
  const link = await call('POST', '/api/me/learners', {
    token: carer.body.token,
    body: { learnerEmail, relationship: 'mother' },
  });
  assert.equal(link.status, 201);

  const { body: list } = await call('GET', '/api/me/learners', { token: carer.body.token });
  assert.equal(list.learners.length, 1, 'only the linked learner is visible (NFR 5)');
  assert.equal(list.learners[0].email, learnerEmail);
});

test('TC-53 a teacher cannot enrol a learner into a class they do not own', async () => {
  const teacher = await register({ email: 'teacher@s.my', role: 'teacher' });
  const learnerEmail = 'pupil@s.my';
  await register({ email: learnerEmail });
  const { status } = await call('POST', '/api/classes/1/learners', {
    token: teacher.body.token, body: { learnerEmail },
  });
  assert.equal(status, 403, 'class 1 belongs to teacher 3, not this teacher');
});

/* ── FR 1.3 ───────────────────────────────────────────────────────────── */
test('TC-54 log out succeeds for a signed-in account', async () => {
  const { body } = await register();
  const { status } = await call('POST', '/api/auth/logout', { token: body.token });
  assert.equal(status, 200);
});
