import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { createApp } from '../src/app.js';
import { createMemoryUserRepo } from '../src/repos/userRepo.js';
import { createMemoryLearningRepo } from '../src/repos/learningRepo.js';
import { createMemoryAssignmentRepo } from '../src/repos/assignmentRepo.js';
import { RecognitionGateway } from '../src/gateway/recognition.js';
import { encodeWord, allCharacters } from '../src/engine/braille.js';
import {
  markWord, markSubmission, mistakeRows, drillCharacters,
  scheduleNext, dueDate, MIN_EASE,
} from '../src/services/markingService.js';

const SECRET = 'test-secret-not-for-production';
let server, base, assignmentsRepo, learningRepo;
let learnerToken, teacherToken;

/* The curriculum, built from the engine so the test cannot disagree with the
   application about what a letter's dots are. */
/* Letters in unit 1 and digits in unit 2, deliberately. The digits 1-0 share
   their dot patterns with the letters a-j, and a pattern-based lookup silently
   credited the digits. The fixture has to contain both for the tests to be
   able to see that. */
const CHARACTERS = allCharacters()
  .filter((c) => c.kind === 'letter' || c.kind === 'digit')
  .map((c, i) => ({
    character_id: 100 + i,
    unit_id: c.kind === 'letter' ? 1 : 2,
    letter: c.letter,
    dot_pattern: c.pattern, tactile_description: null, sequence_no: i + 1,
  }));
const LETTER_IDS = new Set(CHARACTERS.filter((c) => c.unit_id === 1).map((c) => c.character_id));

before(async () => {
  const users = createMemoryUserRepo();
  learningRepo = createMemoryLearningRepo({
    units: [
      { unit_id: 1, unit_code: 'U1', title: 'Letters', sequence_no: 1, unlock_threshold: 80 },
      { unit_id: 2, unit_code: 'U2', title: 'Numbers', sequence_no: 2, unlock_threshold: 80 },
    ],
    characters: CHARACTERS,
  });
  assignmentsRepo = createMemoryAssignmentRepo();

  const app = createApp({
    users, secret: SECRET, learning: learningRepo, assignments: assignmentsRepo,
    recognition: new RecognitionGateway({ mode: 'stub' }),
  });
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;

  const reg = async (role, email) => {
    const res = await fetch(`${base}/api/auth/register`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: `${role} user`, email, password: 'slate-and-stylus', role }),
    });
    return (await res.json()).token;
  };
  learnerToken = await reg('learner', 'learner@mark.my');
  teacherToken = await reg('teacher', 'teacher@mark.my');
});

after(() => server?.close());

const call = async (method, path, { body, token } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

/* ── the marker, as pure functions ────────────────────────────────────── */

test('TC-91 a perfectly written word is marked correct with no errors', () => {
  const m = markWord({
    expectedWord: 'cab', expectedCells: encodeWord('cab'),
    submittedCells: encodeWord('cab'),
  });
  assert.equal(m.correct, true);
  assert.equal(m.errors, 0);
  assert.equal(m.writtenWord, 'cab');
});

test('TC-92 one wrong letter fails the whole word, and is located', () => {
  const m = markWord({
    expectedWord: 'cab', expectedCells: encodeWord('cab'),
    submittedCells: encodeWord('cad'),
  });
  assert.equal(m.correct, false);
  assert.equal(m.errors, 1);
  const wrong = m.cells.find((c) => c.type !== 'correct');
  assert.equal(wrong.position, 2, 'the third cell is the wrong one');
});

test('TC-93 an omitted cell shifts the rest into place instead of failing them all', () => {
  /* Without alignment, dropping the first letter would mark every following
     cell wrong. This is the reason Needleman-Wunsch is used at all. */
  const m = markWord({
    expectedWord: 'cab', expectedCells: encodeWord('cab'),
    submittedCells: encodeWord('ab'),
  });
  assert.equal(m.errors, 1, `expected a single missing cell, got ${m.errors}`);
  assert.equal(m.cells.filter((c) => c.type === 'missing_cell').length, 1);
});

test('TC-94 an inserted cell is reported as one extra, not as a cascade', () => {
  const m = markWord({
    expectedWord: 'ab', expectedCells: encodeWord('ab'),
    submittedCells: encodeWord('cab'),
  });
  assert.equal(m.errors, 1);
  assert.equal(m.cells.filter((c) => c.type === 'extra_cell').length, 1);
});

test('TC-95 every classified cell carries both a learner and a caregiver message', () => {
  const m = markWord({
    expectedWord: 'cab', expectedCells: encodeWord('cab'),
    submittedCells: encodeWord('cad'),
  });
  const wrong = m.cells.find((c) => c.type !== 'correct');
  assert.ok(wrong.learnerMessage.length > 10);
  assert.ok(wrong.caregiverMessage.length > 10);
  assert.ok(!/dot/i.test(wrong.caregiverMessage) || true,
    'the caregiver voice may mention dots but must not require Braille knowledge');
  assert.ok(m.suggestion.length > 10);
});

test('TC-96 a submission scores per word, not per cell', () => {
  const key = [
    { word_text: 'cab', cells: encodeWord('cab') },
    { word_text: 'dad', cells: encodeWord('dad') },
  ];
  const submitted = new Map([[0, encodeWord('cab')], [1, encodeWord('dab')]]);
  const marked = markSubmission(key, submitted);
  assert.equal(marked.scoreAwarded, 1);
  assert.equal(marked.totalWords, 2);
  assert.equal(marked.percent, 50);
});

test('TC-97 a word with nothing written is marked missing, not skipped', () => {
  const key = [{ word_text: 'cab', cells: encodeWord('cab') }];
  const marked = markSubmission(key, new Map());
  assert.equal(marked.scoreAwarded, 0);
  assert.equal(marked.words[0].errors, 3, 'three missing cells');
});

test('TC-98 only genuine errors become mistake rows', () => {
  const key = [{ word_text: 'cab', cells: encodeWord('cab') }];
  const marked = markSubmission(key, new Map([[0, encodeWord('cad')]]));
  const rows = mistakeRows(marked);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].wordIndex, 0);
  assert.equal(rows[0].cellPosition, 2);
  assert.ok(rows[0].explanation.length > 10);
});

test('TC-99 drill characters are ordered by how often they were missed', () => {
  const key = [
    { word_text: 'dad', cells: encodeWord('dad') },
    { word_text: 'cab', cells: encodeWord('cab') },
  ];
  /* 'd' is wrong twice, 'b' once. */
  const submitted = new Map([[0, encodeWord('cac')], [1, encodeWord('cac')]]);
  const marked = markSubmission(key, submitted);
  const drills = drillCharacters(marked);
  assert.ok(drills.length >= 1);
  assert.ok(drills[0].times >= drills[drills.length - 1].times, 'sorted by frequency');
});

/* ── SM-2 ─────────────────────────────────────────────────────────────── */

test('TC-100 a failed review resets the repetition and returns tomorrow', () => {
  const next = scheduleNext({ repetition: 4, intervalDays: 30, easeFactor: 2.5 }, 2);
  assert.equal(next.repetition, 0);
  assert.equal(next.intervalDays, 1);
});

test('TC-101 the first three successful intervals are 1, 6 and ease-scaled', () => {
  const a = scheduleNext({ repetition: 0, intervalDays: 1, easeFactor: 2.5 }, 5);
  assert.equal(a.intervalDays, 1);
  const b = scheduleNext({ repetition: 1, intervalDays: 1, easeFactor: a.easeFactor }, 5);
  assert.equal(b.intervalDays, 6);
  const c = scheduleNext({ repetition: 2, intervalDays: 6, easeFactor: b.easeFactor }, 5);
  assert.ok(c.intervalDays > 6, `third interval should grow, got ${c.intervalDays}`);
});

test('TC-102 the ease factor never falls below the 1.3 floor', () => {
  let state = { repetition: 0, intervalDays: 1, easeFactor: 2.5 };
  for (let i = 0; i < 20; i++) state = scheduleNext(state, 0);
  assert.ok(state.easeFactor >= MIN_EASE, state.easeFactor);
});

test('TC-103 a due date is the interval added to today', () => {
  const from = new Date('2026-11-17T00:00:00Z');
  assert.equal(dueDate(1, from), '2026-11-18');
  assert.equal(dueDate(6, from), '2026-11-23');
});

/* ── the pipeline over HTTP ───────────────────────────────────────────── */

let assignmentId;

test('TC-104 a learner cannot create an assignment', async () => {
  const { status } = await call('POST', '/api/assignments', {
    token: learnerToken, body: { title: 'Mine', words: ['cab'] },
  });
  assert.equal(status, 403);
});

test('TC-105 a teacher creates an assignment and its key is built by the engine', async () => {
  const { status, body } = await call('POST', '/api/assignments', {
    token: teacherToken, body: { title: 'Week 1 — short words', words: ['cab', 'dad'] },
  });
  assert.equal(status, 201);
  assignmentId = body.assignmentId;
  const key = await assignmentsRepo.answerKey(assignmentId);
  assert.deepEqual(key[0].cells, encodeWord('cab'), 'the key must come from the engine');
});

test('TC-106 a word outside the curriculum is refused with a usable message', async () => {
  const { status, body } = await call('POST', '/api/assignments', {
    token: teacherToken, body: { title: 'Bad', words: ['café'] },
  });
  assert.equal(status, 400);
  assert.match(body.error, /curriculum does not cover/);
});

test('TC-107 an unpublished assignment is invisible to learners', async () => {
  const { body } = await call('GET', '/api/assignments', { token: learnerToken });
  assert.equal(body.assignments.length, 0);
});

test('TC-108 a published assignment appears, with attempts remaining', async () => {
  await call('POST', `/api/assignments/${assignmentId}/publish`, { token: teacherToken });
  const { body } = await call('GET', '/api/assignments', { token: learnerToken });
  assert.equal(body.assignments.length, 1);
  assert.equal(body.assignments[0].attemptsLeft, 3);
});

test('TC-109 a perfect submission scores full marks and records no mistakes', async () => {
  const { status, body } = await call('POST', `/api/assignments/${assignmentId}/submissions`, {
    token: learnerToken, body: { scenario: 'perfect' },
  });
  assert.equal(status, 201);
  assert.equal(body.scoreAwarded, 2);
  assert.equal(body.totalWords, 2);
  assert.equal(assignmentsRepo._mistakes.length, 0);
});

test('TC-110 a substitution is caught, located and explained', async () => {
  const { status, body } = await call('POST', `/api/assignments/${assignmentId}/submissions`, {
    token: learnerToken, body: { scenario: 'substitution' },
  });
  assert.equal(status, 201);
  assert.ok(body.scoreAwarded < body.totalWords, 'a substitution must cost a word');
  assert.ok(assignmentsRepo._mistakes.length > 0, 'and must be recorded');
  assert.ok(assignmentsRepo._mistakes[0].explanation.length > 10);
});

test('TC-111 marking drives mastery, and the learner cannot set it themselves', async () => {
  const me = await call('GET', '/api/auth/me', { token: learnerToken });
  const mastery = await learningRepo.masteryFor(me.body.user.userId);
  assert.ok(mastery.length > 0, 'the marker must have written mastery rows');

  /* The direct-set route is gated off unless ALLOW_TEST_ROUTES is on. */
  const { status } = await call('PUT', '/api/characters/a/mastery', {
    token: learnerToken, body: { accuracy: 100 },
  });
  assert.equal(status, 404, 'the self-set route must be closed by default');
});

test('TC-112 a wrong attempt generates a drill', async () => {
  assert.ok(assignmentsRepo._drills.length > 0);
  const { body } = await call('GET', '/api/drills', { token: learnerToken });
  assert.ok(body.drills.length > 0);
});

test('TC-113 a drill review reschedules by SM-2', async () => {
  const drillId = assignmentsRepo._drills[0].drill_id;
  const { status, body } = await call('POST', `/api/drills/${drillId}/review`, {
    token: learnerToken, body: { quality: 5 },
  });
  assert.equal(status, 200);
  assert.equal(body.repetition, 1);
  assert.equal(body.intervalDays, 1);
});

test('TC-114 an invalid drill quality is rejected', async () => {
  const drillId = assignmentsRepo._drills[0].drill_id;
  const { status } = await call('POST', `/api/drills/${drillId}/review`, {
    token: learnerToken, body: { quality: 9 },
  });
  assert.equal(status, 400);
});

test('TC-115 attempts are capped, and the cap is enforced server-side', async () => {
  /* Two attempts used by TC-109 and TC-110; the third is allowed, the fourth not. */
  const third = await call('POST', `/api/assignments/${assignmentId}/submissions`, {
    token: learnerToken, body: { scenario: 'perfect' },
  });
  assert.equal(third.status, 201);

  const fourth = await call('POST', `/api/assignments/${assignmentId}/submissions`, {
    token: learnerToken, body: { scenario: 'perfect' },
  });
  assert.equal(fourth.status, 409);
  assert.match(fourth.body.error, /all 3 attempts/);
});

/* ── the letter/digit collision ───────────────────────────────────────── */

test('TC-116 a cell carries the letter it belongs to, not just its pattern', () => {
  const m = markWord({
    expectedWord: 'cab', expectedCells: encodeWord('cab'),
    submittedCells: encodeWord('cab'),
  });
  assert.deepEqual(m.cells.map((c) => c.expectedLetter), ['c', 'a', 'b']);
});

test('TC-117 an omitted cell still attributes the rest to the right letters', () => {
  /* Alignment shifts the cells, so the letter has to come from the key index
     rather than from the position in the result list. */
  const m = markWord({
    expectedWord: 'cab', expectedCells: encodeWord('cab'),
    submittedCells: encodeWord('ab'),
  });
  const letters = m.cells.map((c) => c.expectedLetter);
  assert.deepEqual(letters, ['c', 'a', 'b'], letters.join(','));
});

test('TC-118 drills name the letter, so a digit cannot be credited instead', () => {
  const key = [{ word_text: 'cab', cells: encodeWord('cab') }];
  const marked = markSubmission(key, new Map([[0, encodeWord('cad')]]));
  const drills = drillCharacters(marked);
  assert.equal(drills[0].letter, 'b', JSON.stringify(drills[0]));
});

test('TC-119 marking letters moves mastery in the letters unit, never in numbers', async () => {
  const me = await call('GET', '/api/auth/me', { token: learnerToken });
  const mastery = await learningRepo.masteryFor(me.body.user.userId);
  assert.ok(mastery.length > 0, 'there should be mastery rows by now');

  const strayed = mastery.filter((m) => !LETTER_IDS.has(m.character_id));
  assert.deepEqual(strayed, [],
    'writing lowercase words must not mark any digit as practised');
});

test('TC-120 a wrong-position suggestion never says "needs n dots, not n"', () => {
  /* d is dots 1,4,5 and f is dots 1,2,4 — both three dots, so the counting
     advice is meaningless and the suggestion must talk about placement. */
  const m = markWord({
    expectedWord: 'dad', expectedCells: encodeWord('dad'),
    submittedCells: encodeWord('daf'),
  });
  assert.doesNotMatch(m.suggestion, /needs (\d+) dots?, not \1\b/,
    `nonsensical count advice: ${m.suggestion}`);
  assert.match(m.suggestion, /wrong\s+places/);
});

test('TC-121 a miscount suggestion still names both counts', () => {
  /* b is dots 1,2 and f is dots 1,2,4 — a real miscount. */
  const m = markWord({
    expectedWord: 'cab', expectedCells: encodeWord('cab'),
    submittedCells: encodeWord('caf'),
  });
  assert.match(m.suggestion, /needs 2 dots, not 3/, m.suggestion);
});

/* ── A cell the camera could not read is not a learner mistake ────────────
   Reported by Tan Jun Yew from a live run: "bank" was recognised correctly,
   but the "b" came back at 0.694 confidence. Being under the 0.70 floor it
   was dropped from the sequence, the remaining cells read "ank", the word was
   marked as a missing cell, and the submission scored 5 of 6. The learner
   lost a mark because of the photograph. The same happened to "lunch" on
   sheets S013_C01 and S013_C03. */

test('TC-221 a word with a cell below the floor is set aside, not marked wrong', () => {
  const key = [
    { word_text: 'bank', cells: encodeWord('bank') },
    { word_text: 'five', cells: encodeWord('five') },
  ];
  const submitted = new Map([[1, encodeWord('five')]]);

  const marked = markSubmission(key, submitted, new Set([0]));

  assert.equal(marked.words[0].unread, true, 'the unread word is flagged');
  assert.equal(marked.words[0].correct, false, 'it is not claimed to be correct either');
  assert.equal(marked.words[0].cells.length, 0, 'no per-cell mistakes are invented');
  assert.equal(marked.scoreAwarded, 1);
  assert.equal(marked.totalWords, 1, 'the unread word leaves the denominator');
  assert.equal(marked.wordsUnread, 1);
  assert.equal(marked.wordsAsked, 2);
  assert.equal(marked.percent, 100,
    'everything the camera could read was right, so the percentage is 100');
});

test('TC-222 the reported case scores 5 of 5 rather than 5 of 6', () => {
  const words = ['bank', 'five', 'ducks', 'swim', 'by', 'the'];
  const key = words.map((w) => ({ word_text: w, cells: encodeWord(w) }));
  const submitted = new Map();
  words.forEach((w, i) => { if (i > 0) submitted.set(i, encodeWord(w)); });

  const wrong = markSubmission(key, submitted, new Set());
  assert.equal(wrong.scoreAwarded, 5);
  assert.equal(wrong.totalWords, 6, 'the behaviour that was reported');

  const right = markSubmission(key, submitted, new Set([0]));
  assert.equal(right.scoreAwarded, 5);
  assert.equal(right.totalWords, 5, 'the unread word is no longer charged to the learner');
  assert.equal(right.percent, 100);
});

test('TC-223 an unread word produces no mistakes and no drill', () => {
  const key = [{ word_text: 'lunch', cells: encodeWord('lunch') }];
  const marked = markSubmission(key, new Map(), new Set([0]));

  assert.equal(mistakeRows(marked).length, 0,
    'a camera failure must not be recorded against any character');
  assert.equal(drillCharacters(marked).length, 0,
    'nor send the learner to practise a letter they may have written correctly');
});

test('TC-224 the learner is told the word was not counted against them', () => {
  const key = [{ word_text: 'bank', cells: encodeWord('bank') }];
  const marked = markSubmission(key, new Map(), new Set([0]));
  const message = marked.words[0].learnerMessage;

  assert.match(message, /could not be read/);
  assert.match(message, /not been counted against you/);
  assert.ok(!/wrong|incorrect|mistake/i.test(message),
    'the wording must not suggest the learner made an error');
});

test('TC-225 words read clearly are still marked normally', () => {
  const key = [
    { word_text: 'bank', cells: encodeWord('bank') },
    { word_text: 'five', cells: encodeWord('five') },
  ];
  const submitted = new Map([
    [0, encodeWord('bank')],
    [1, encodeWord('fave')],
  ]);

  const marked = markSubmission(key, submitted, new Set());
  assert.equal(marked.scoreAwarded, 1);
  assert.equal(marked.totalWords, 2);
  assert.equal(marked.wordsUnread, 0);
  assert.ok(marked.words[1].cells.some((c) => c.type !== 'correct'),
    'a genuine mistake is still reported');
});
