import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { createApp } from '../src/app.js';
import { createMemoryUserRepo } from '../src/repos/userRepo.js';
import { createMemoryLearningRepo } from '../src/repos/learningRepo.js';
import {
  masteryStateFor, unitProgress, unlockedUnits, lockReason,
  highestLessonStatus, resumePoint, MasteryState, MASTERY_ACCURACY,
} from '../src/services/progressService.js';

/* The direct-set mastery route is gated off in normal running; these tests
   use it to reach a given progress state without marking real submissions. */
process.env.ALLOW_TEST_ROUTES = 'true';

const SECRET = 'test-secret-not-for-production';
let server, base, learning;

/* A deliberately small curriculum: two units of two characters each. Small
   enough that the unlock arithmetic can be checked by hand in the assertions,
   which is the point — a 44-character fixture would hide an off-by-one. */
const UNITS = [
  { unit_id: 1, unit_code: 'U1', title: 'Letters A to J', sequence_no: 1, unlock_threshold: 80 },
  { unit_id: 2, unit_code: 'U2', title: 'Letters K to T', sequence_no: 2, unlock_threshold: 80 },
];
const CHARACTERS = [
  { character_id: 11, unit_id: 1, letter: 'a', dot_pattern: '100000', tactile_description: 'One dot, top left.', sequence_no: 1 },
  { character_id: 12, unit_id: 1, letter: 'b', dot_pattern: '110000', tactile_description: 'Two dots down the left.', sequence_no: 2 },
  { character_id: 21, unit_id: 2, letter: 'k', dot_pattern: '101000', tactile_description: 'Dots 1 and 3.', sequence_no: 1 },
  { character_id: 22, unit_id: 2, letter: 'l', dot_pattern: '111000', tactile_description: 'The whole left column.', sequence_no: 2 },
];

let token;

before(async () => {
  const users = createMemoryUserRepo();
  learning = createMemoryLearningRepo({ units: UNITS, characters: CHARACTERS });
  const app = createApp({ users, secret: SECRET, learning });
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;

  const res = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'Aisyah R', email: 'learner@test.my',
      password: 'slate-and-stylus', role: 'learner',
    }),
  });
  token = (await res.json()).token;
});

after(() => server?.close());

const call = async (method, path, body) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

const master = (letter) =>
  call('PUT', `/api/characters/${letter}/mastery`, { accuracy: 100, attempts: 1 });

/* ── the gating rule, as pure functions ───────────────────────────────── */

test('TC-71 a character never attempted is not the same as one scored zero', () => {
  assert.equal(masteryStateFor(0, 0), MasteryState.NOT_ATTEMPTED);
  assert.equal(masteryStateFor(0, 1), MasteryState.NEEDS_WORK);
});

test('TC-72 mastery states follow the accuracy bands', () => {
  assert.equal(masteryStateFor(100, 1), MasteryState.MASTERED);
  assert.equal(masteryStateFor(MASTERY_ACCURACY, 1), MasteryState.MASTERED);
  assert.equal(masteryStateFor(MASTERY_ACCURACY - 0.01, 1), MasteryState.LEARNING);
  assert.equal(masteryStateFor(50, 1), MasteryState.LEARNING);
  assert.equal(masteryStateFor(49.99, 1), MasteryState.NEEDS_WORK);
});

test('TC-73 an empty unit reports 0% rather than dividing by zero', () => {
  assert.deepEqual(unitProgress([], new Map()), { mastered: 0, total: 0, percent: 0 });
});

test('TC-74 an empty unit does not unlock the unit after it', () => {
  const states = unlockedUnits(UNITS, new Map([[1, []], [2, []]]), new Map());
  assert.equal(states[0].unlocked, true);
  assert.equal(states[1].unlocked, false);
});

test('TC-75 the first unit is open to a learner who has done nothing', () => {
  const byUnit = new Map([[1, CHARACTERS.slice(0, 2)], [2, CHARACTERS.slice(2)]]);
  const states = unlockedUnits(UNITS, byUnit, new Map());
  assert.equal(states[0].unlocked, true);
  assert.equal(states[0].percent, 0);
  assert.equal(states[1].unlocked, false);
});

test('TC-76 unit order is taken from sequence_no, not from array order', () => {
  const byUnit = new Map([[1, CHARACTERS.slice(0, 2)], [2, CHARACTERS.slice(2)]]);
  const shuffled = [UNITS[1], UNITS[0]];
  const states = unlockedUnits(shuffled, byUnit, new Map());
  assert.equal(states[0].unitCode, 'U1');
  assert.equal(states[0].unlocked, true);
});

test('TC-77 a locked unit explains what would open it', () => {
  const byUnit = new Map([[1, CHARACTERS.slice(0, 2)], [2, CHARACTERS.slice(2)]]);
  const states = unlockedUnits(UNITS, byUnit, new Map());
  const reason = lockReason(states[1], states[0]);
  assert.match(reason, /Master 2 more characters in Letters A to J/);
  assert.equal(lockReason(states[0], null), null, 'an open unit has no reason');
});

test('TC-78 the reason is singular when one character remains', () => {
  const byUnit = new Map([[1, CHARACTERS.slice(0, 2)], [2, CHARACTERS.slice(2)]]);
  const mastery = new Map([[11, { character_id: 11, state: MasteryState.MASTERED, accuracy: 100 }]]);
  const states = unlockedUnits(UNITS, byUnit, mastery);
  assert.match(lockReason(states[1], states[0]), /Master 1 more character in/);
});

/* ── the same rule over HTTP ──────────────────────────────────────────── */

test('TC-79 the unit list needs a signed-in learner', async () => {
  const res = await fetch(`${base}/api/units`);
  assert.equal(res.status, 401);
});

test('TC-80 a new learner sees unit one open and unit two locked', async () => {
  const { status, body } = await call('GET', '/api/units');
  assert.equal(status, 200);
  assert.equal(body.units.length, 2);
  assert.equal(body.units[0].unlocked, true);
  assert.equal(body.units[1].unlocked, false);
  assert.ok(body.units[1].lockReason, 'a locked unit must say why');
});

test('TC-81 a locked unit is refused by the server, not merely hidden', async () => {
  const { status, body } = await call('GET', '/api/units/U2/characters');
  assert.equal(status, 403);
  assert.equal(body.locked, true);
});

test('TC-82 an open unit returns its characters with dot numbers spelled out', async () => {
  const { status, body } = await call('GET', '/api/units/U1/characters');
  assert.equal(status, 200);
  assert.equal(body.characters.length, 2);
  const a = body.characters.find((c) => c.letter === 'a');
  assert.equal(a.dotPattern, '100000');
  assert.match(a.dotsSpoken, /1/);
  assert.equal(a.state, MasteryState.NOT_ATTEMPTED);
  assert.ok(a.tactileDescription);
});

test('TC-83 an unknown unit is a 404, not a 403', async () => {
  const { status } = await call('GET', '/api/units/U9/characters');
  assert.equal(status, 404);
});

test('TC-84 a character view carries its dot numbers from the engine', async () => {
  const { status, body } = await call('GET', '/api/characters/b');
  assert.equal(status, 200);
  assert.deepEqual(body.character.dots, [1, 2]);
  assert.equal(body.character.dotPattern, '110000');
});

test('TC-85 a character in a locked unit is refused', async () => {
  const { status, body } = await call('GET', '/api/characters/k');
  assert.equal(status, 403);
  assert.equal(body.locked, true);
});

test('TC-86 opening a lesson records it, and re-opening does not duplicate it', async () => {
  const first = await call('POST', '/api/characters/a/progress', { status: 'viewed' });
  assert.equal(first.status, 200);
  await call('POST', '/api/characters/a/progress', { status: 'completed' });

  const me = await call('GET', '/api/auth/me');
  const rows = await learning.progressFor(me.body.user.userId);
  const forA = rows.filter((r) => r.character_id === 11);
  assert.equal(forA.length, 1, 'the unique key must prevent a second row');
  assert.equal(forA[0].status, 'completed');
});

test('TC-87 an invalid lesson status is rejected', async () => {
  const { status } = await call('POST', '/api/characters/a/progress', { status: 'finished' });
  assert.equal(status, 400);
});

test('TC-88 accuracy outside 0..100 is rejected', async () => {
  assert.equal((await call('PUT', '/api/characters/a/mastery', { accuracy: 101 })).status, 400);
  assert.equal((await call('PUT', '/api/characters/a/mastery', { accuracy: -1 })).status, 400);
  assert.equal((await call('PUT', '/api/characters/a/mastery', { accuracy: 'high' })).status, 400);
});

test('TC-89 mastering every character in unit one opens unit two', async () => {
  await master('a');
  await master('b');

  const { body } = await call('GET', '/api/units');
  assert.equal(body.units[0].percent, 100);
  assert.equal(body.units[0].complete, true);
  assert.equal(body.units[1].unlocked, true, 'the threshold was met, so unit two opens');

  const unit2 = await call('GET', '/api/units/U2/characters');
  assert.equal(unit2.status, 200, 'and its characters are now reachable');
});

test('TC-90 the progress summary counts what the unit list shows', async () => {
  const { status, body } = await call('GET', '/api/me/progress');
  assert.equal(status, 200);
  assert.equal(body.summary.charactersMastered, 2);
  assert.equal(body.summary.charactersTotal, 4);
  assert.equal(body.summary.unitsComplete, 1);
  assert.equal(body.summary.unitsOpen, 2);
});

test('TC-198 a unit resumes at the last character actually attempted', async () => {
  /* Not the first unfinished one: a learner who skipped ahead and came back
     should land where they left off. */
  await master('a');
  await new Promise((r) => setTimeout(r, 10));
  await master('b');

  const { status, body } = await call('GET', '/api/units/U1/resume');
  assert.equal(status, 200);
  assert.equal(body.started, true);
  assert.equal(body.resumeAt.letter, 'b');
});

test('TC-199 an untouched unit resumes at its first character', async () => {
  const { body } = await call('GET', '/api/units/U2/resume');
  assert.equal(body.started, false);
  assert.equal(body.resumeAt.letter, 'k');
});

test('TC-200 a character knows its neighbours within the unit', async () => {
  const { status, body } = await call('GET', '/api/characters/a/neighbours');
  assert.equal(status, 200);
  assert.equal(body.previous, null, 'the first character has nothing before it');
  assert.equal(body.next, 'b');
  assert.equal(body.position, 1);
  assert.equal(body.of, 2);

  const last = await call('GET', '/api/characters/b/neighbours');
  assert.equal(last.body.previous, 'a');
  assert.equal(last.body.next, null, 'the last character has nothing after it');
});

test('TC-201 lesson status never goes backwards', () => {
  /* Opening a character records a view. That must not undo the learner
     having marked it as learned — which is exactly what the upsert did. */
  assert.equal(highestLessonStatus('viewed', 'completed'), 'completed');
  assert.equal(highestLessonStatus('completed', 'viewed'), 'completed');
  assert.equal(highestLessonStatus('completed', 'practised'), 'completed');
  assert.equal(highestLessonStatus('practised', 'completed'), 'completed');
  assert.equal(highestLessonStatus(undefined, 'viewed'), 'viewed');
});

test('TC-202 revisiting a character does not undo marking it as learned', async () => {
  await call('POST', '/api/characters/b/progress', { status: 'completed' });

  /* What the page does on arrival. Before the fix this wrote "viewed" over
     "completed" and the learner's mark silently disappeared. */
  const revisit = await call('POST', '/api/characters/b/progress', { status: 'viewed' });
  assert.equal(revisit.body.status, 'completed', 'the view must not demote the mark');

  const unit = await call('GET', '/api/units/U1/characters');
  const b = unit.body.characters.find((c) => c.letter === 'b');
  assert.equal(b.lessonStatus, 'completed', 'and it must still read as completed in the unit');
});

test('TC-203 mastery and lesson status are kept separate', async () => {
  /* A character can be mastered from real work and also ticked as studied.
     Reporting one in place of the other loses information, and made a
     mastered character appear to fall back to a weaker state when ticked. */
  await master('b');
  const unit = await call('GET', '/api/units/U1/characters');
  const b = unit.body.characters.find((c) => c.letter === 'b');
  assert.equal(b.state, 'mastered', 'mastery is earned and must survive');
  assert.equal(b.lessonStatus, 'completed', 'the self-declared mark is a separate field');
});

/* ── where a unit resumes (FR 2.9) ────────────────────────────────────── */

const CHARS = [
  { character_id: 1, letter: 'a', sequence_no: 1 },
  { character_id: 2, letter: 'b', sequence_no: 2 },
  { character_id: 3, letter: 'c', sequence_no: 3 },
];

test('TC-204 an untouched unit starts at its first character', () => {
  const r = resumePoint(CHARS, new Map(), new Map());
  assert.equal(r.character.letter, 'a');
  assert.equal(r.started, false);
  assert.equal(r.reason, 'not-started');
});

test('TC-205 studying lessons moves the resume point, with no assignment at all', () => {
  /* The original version read only mastery rows, so working through two
     lessons left the button pointing at the first character — which is why
     it looked like it did nothing. */
  const progress = new Map([
    [1, { character_id: 1, status: 'completed' }],
    [2, { character_id: 2, status: 'completed' }],
  ]);
  const r = resumePoint(CHARS, new Map(), progress);
  assert.equal(r.character.letter, 'c', 'should point at the first unfinished one');
  assert.equal(r.started, true);
});

test('TC-206 one submission marking several characters at once still advances', () => {
  /* Every row carries the same timestamp, so a strict "later than" test kept
     whichever came first and the point never moved. */
  const at = new Date('2026-12-10T12:00:00Z');
  const mastery = new Map([
    [1, { character_id: 1, state: 'mastered', last_attempt_at: at }],
    [2, { character_id: 2, state: 'mastered', last_attempt_at: at }],
  ]);
  const r = resumePoint(CHARS, mastery, new Map());
  assert.equal(r.character.letter, 'c');
});

test('TC-207 a character still needing work is where the learner is sent', () => {
  const mastery = new Map([
    [1, { character_id: 1, state: 'mastered' }],
    [2, { character_id: 2, state: 'needs_work' }],
    [3, { character_id: 3, state: 'mastered' }],
  ]);
  const r = resumePoint(CHARS, mastery, new Map());
  assert.equal(r.character.letter, 'b', 'not the last one touched, the one not finished');
});

test('TC-208 a finished unit sends the learner to the last one worked on', () => {
  const mastery = new Map(CHARS.map((c) => [c.character_id, { state: 'mastered' }]));
  const r = resumePoint(CHARS, mastery, new Map());
  assert.equal(r.reason, 'all-finished');
  assert.equal(r.character.letter, 'c');
});

test('TC-209 an empty unit resumes nowhere rather than crashing', () => {
  const r = resumePoint([], new Map(), new Map());
  assert.equal(r.character, null);
  assert.equal(r.reason, 'empty');
});
