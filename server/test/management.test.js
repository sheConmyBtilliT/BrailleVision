import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { createApp } from '../src/app.js';
import { createMemoryUserRepo } from '../src/repos/userRepo.js';
import { createMemoryLearningRepo } from '../src/repos/learningRepo.js';
import { createMemoryAssignmentRepo } from '../src/repos/assignmentRepo.js';
import { RecognitionGateway } from '../src/gateway/recognition.js';
import { allCharacters } from '../src/engine/braille.js';
import {
  practiceStreak, classErrorRates, learnersNeedingSupport, classReportCsv,
  MIN_ATTEMPTS_FOR_RATE, SUPPORT_ACCURACY_BELOW, SUPPORT_SILENT_DAYS,
} from '../src/services/analyticsService.js';

const SECRET = 'test-secret-not-for-production';
let server, base, assignmentsRepo, usersRepo;
let teacherToken, learnerToken, caregiverToken;
let learnerId, teacherId;
let draftId;
let heldId, heldSubmissionId;

const CHARACTERS = allCharacters().filter((c) => c.kind === 'letter').map((c, i) => ({
  character_id: 400 + i, unit_id: 1, letter: c.letter,
  dot_pattern: c.pattern, tactile_description: null, sequence_no: i + 1,
}));

before(async () => {
  usersRepo = createMemoryUserRepo();
  const learning = createMemoryLearningRepo({
    units: [{ unit_id: 1, unit_code: 'U1', title: 'Letters', sequence_no: 1, unlock_threshold: 80 }],
    characters: CHARACTERS,
  });
  assignmentsRepo = createMemoryAssignmentRepo();
  const app = createApp({
    users: usersRepo, secret: SECRET, learning, assignments: assignmentsRepo,
    recognition: new RecognitionGateway({ mode: 'stub' }),
  });
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;

  const reg = async (role, email, name) => (await (await fetch(`${base}/api/auth/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, email, password: 'slate-and-stylus', role }),
  })).json());
  const t = await reg('teacher', 'mgmt-teacher@test.my', 'Mr Ten');
  const l = await reg('learner', 'mgmt-learner@test.my', 'Aisyah Rahman');
  const c = await reg('caregiver', 'mgmt-care@test.my', 'Puan Siti');
  teacherToken = t.token; learnerToken = l.token; caregiverToken = c.token;
  teacherId = t.user.userId; learnerId = l.user.userId;
});

after(() => server?.close());

const call = async (method, path, { body, token } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed; try { parsed = JSON.parse(text); } catch { parsed = text; }
  return { status: res.status, body: parsed };
};

/* ── FR 3.3-3.8 assignment management ─────────────────────────────────── */

test('TC-179 a draft is created and its answer key can be previewed', async () => {
  const made = await call('POST', '/api/assignments', {
    token: teacherToken, body: { title: 'Draft one', words: ['cab', 'dad'] },
  });
  assert.equal(made.status, 201);
  draftId = made.body.assignmentId;

  const key = await call('GET', `/api/assignments/${draftId}/answer-key`, { token: teacherToken });
  assert.equal(key.status, 200);
  assert.equal(key.body.words.length, 2);
  assert.equal(key.body.words[0].word, 'cab');
  assert.equal(key.body.words[0].cells.length, 3);
  /* Spelled out so a teacher who cannot read Braille can still check it. */
  assert.match(key.body.words[0].dots[0], /1/);
});

test('TC-180 only the teacher who made it can see the answer key', async () => {
  const asLearner = await call('GET', `/api/assignments/${draftId}/answer-key`, { token: learnerToken });
  assert.equal(asLearner.status, 403, 'a learner must never see the key');
});

test('TC-181 a draft can be edited, and the key is regenerated from the new words', async () => {
  const out = await call('PATCH', `/api/assignments/${draftId}`, {
    token: teacherToken, body: { title: 'Draft one, revised', words: ['bed', 'face'], maxAttempts: 5 },
  });
  assert.equal(out.status, 200, JSON.stringify(out.body));

  const key = await call('GET', `/api/assignments/${draftId}/answer-key`, { token: teacherToken });
  assert.deepEqual(key.body.words.map((w) => w.word), ['bed', 'face']);
  assert.equal(key.body.words.length, 2, 'the old words must be gone, not appended to');
});

test('TC-182 an edit is refused once the assignment is published', async () => {
  /* Learners may already have answered against the old key. */
  await call('POST', `/api/assignments/${draftId}/publish`, { token: teacherToken });
  const out = await call('PATCH', `/api/assignments/${draftId}`, {
    token: teacherToken, body: { words: ['zip'] },
  });
  assert.equal(out.status, 409);
  assert.match(out.body.error, /already have answered|been published/i);
});

test('TC-183 an invalid edit is refused with a usable message', async () => {
  const made = await call('POST', '/api/assignments', {
    token: teacherToken, body: { title: 'Editable', words: ['cab'] },
  });
  const bad = await call('PATCH', `/api/assignments/${made.body.assignmentId}`, {
    token: teacherToken, body: { words: ['café'] },
  });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /curriculum does not cover/);

  const attempts = await call('PATCH', `/api/assignments/${made.body.assignmentId}`, {
    token: teacherToken, body: { maxAttempts: 99 },
  });
  assert.equal(attempts.status, 400);
});

test('TC-184 deleting an assignment with submissions needs confirmation', async () => {
  const made = await call('POST', '/api/assignments', {
    token: teacherToken, body: { title: 'Will be deleted', words: ['cab'] },
  });
  const id = made.body.assignmentId;
  await call('POST', `/api/assignments/${id}/publish`, { token: teacherToken });
  await call('POST', `/api/assignments/${id}/submissions`, {
    token: learnerToken, body: { scenario: 'perfect' },
  });

  const blocked = await call('DELETE', `/api/assignments/${id}`, { token: teacherToken });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.submissions, 1);
  assert.match(blocked.body.error, /removes their work/);

  const forced = await call('DELETE', `/api/assignments/${id}?force=true`, { token: teacherToken });
  assert.equal(forced.status, 200);
  assert.equal(forced.body.submissionsRemoved, 1);
});

test('TC-185 a learner cannot delete or edit an assignment', async () => {
  assert.equal((await call('DELETE', `/api/assignments/${draftId}`, { token: learnerToken })).status, 403);
  assert.equal((await call('PATCH', `/api/assignments/${draftId}`, {
    token: learnerToken, body: { title: 'mine now' } })).status, 403);
});

/* ── FR 3.12 preview, FR 3.15 best attempt ───────────────────────────── */

test('TC-186 a preview reports what was read without marking it', async () => {
  const made = await call('POST', '/api/assignments', {
    token: teacherToken, body: { title: 'Preview check', words: ['cab', 'dad'], maxAttempts: 5 },
  });
  const id = made.body.assignmentId;
  await call('POST', `/api/assignments/${id}/publish`, { token: teacherToken });

  const before = await call('GET', `/api/assignments/${id}`, { token: learnerToken });
  const preview = await call('POST', `/api/assignments/${id}/preview`, {
    token: learnerToken, body: { scenario: 'substitution' },
  });
  assert.equal(preview.status, 200);
  assert.equal(preview.body.preview, true);
  assert.equal(preview.body.words.length, 2);
  /* No score anywhere: a preview that marked would be a free attempt. */
  assert.equal(preview.body.scoreAwarded, undefined);

  const after = await call('GET', `/api/assignments/${id}`, { token: learnerToken });
  assert.equal(after.body.attempts.length, before.body.attempts.length,
    'a preview must not consume an attempt');
});

test('TC-187 the best attempt is flagged, and ties go to the earlier one', async () => {
  const made = await call('POST', '/api/assignments', {
    token: teacherToken, body: { title: 'Best of three', words: ['cab', 'dad'], maxAttempts: 5 },
  });
  const id = made.body.assignmentId;
  await call('POST', `/api/assignments/${id}/publish`, { token: teacherToken });

  await call('POST', `/api/assignments/${id}/submissions`, { token: learnerToken, body: { scenario: 'perfect' } });
  await call('POST', `/api/assignments/${id}/submissions`, { token: learnerToken, body: { scenario: 'substitution' } });
  await call('POST', `/api/assignments/${id}/submissions`, { token: learnerToken, body: { scenario: 'perfect' } });

  const mine = await assignmentsRepo.submissionsFor(id, learnerId);
  const best = mine.filter((s) => s.is_best);
  assert.equal(best.length, 1, 'exactly one attempt is the best one');
  assert.equal(best[0].attempt_no, 1, 'a tie goes to the earlier attempt');
});

/* ── FR 5.3, 5.12, 5.13, 5.14 ─────────────────────────────────────────── */

test('TC-188 a streak counts back from today and stops at a gap', () => {
  const today = new Date('2026-12-09T12:00:00Z');
  assert.equal(practiceStreak(['2026-12-09', '2026-12-08', '2026-12-07'], today).days, 3);
  assert.equal(practiceStreak(['2026-12-09', '2026-12-06'], today).days, 1);
  assert.equal(practiceStreak([], today).days, 0);
});

test('TC-189 a streak survives today being empty but not yesterday too', () => {
  /* A streak should not collapse at midnight before the learner has had the
     day, but two silent days is not a streak. */
  const today = new Date('2026-12-09T12:00:00Z');
  assert.equal(practiceStreak(['2026-12-08', '2026-12-07'], today).days, 2);
  assert.equal(practiceStreak(['2026-12-07', '2026-12-06'], today).days, 0);
});

test('TC-190 characters are ranked by error rate, not by count', () => {
  /* "e" is wrong more often in absolute terms simply by being common. */
  const ranked = classErrorRates([
    { letter: 'e', dot_pattern: '100010', attempts: 100, mistakes: 10 },
    { letter: 'q', dot_pattern: '111101', attempts: 10,  mistakes: 6 },
  ]);
  assert.equal(ranked[0].letter, 'q', 'the harder character comes first');
  assert.equal(ranked[0].errorRate, 60);
  assert.equal(ranked[1].errorRate, 10);
});

test('TC-191 a character barely attempted is left out rather than ranked', () => {
  const ranked = classErrorRates([{ letter: 'z', dot_pattern: '101011', attempts: 1, mistakes: 1 }]);
  assert.deepEqual(ranked, [], 'one mistake from one attempt is not a 100% error rate worth showing');
  assert.equal(MIN_ATTEMPTS_FOR_RATE, 5);
});

test('TC-192 learners needing support are listed with the reason, not a score', () => {
  const today = new Date('2026-12-09T00:00:00Z');
  const out = learnersNeedingSupport([
    { name: 'Not started', attempts: 0, averagePercent: null, lastActive: null },
    { name: 'Struggling', attempts: 4, averagePercent: 30, lastActive: '2026-12-08' },
    { name: 'Gone quiet', attempts: 4, averagePercent: 90, lastActive: '2026-11-01' },
    { name: 'Fine', attempts: 4, averagePercent: 85, lastActive: '2026-12-08' },
  ], today);

  assert.equal(out.length, 3);
  assert.match(out[0].reasons[0], /has not submitted/);
  assert.match(out[1].reasons[0], /average accuracy is 30%/);
  assert.match(out[2].reasons[0], /nothing submitted for \d+ days/);
  assert.equal(SUPPORT_ACCURACY_BELOW, 50);
  assert.equal(SUPPORT_SILENT_DAYS, 14);
});

test('TC-193 the CSV export quotes anything that would break a column', () => {
  const csv = classReportCsv({ name: '3B' }, [
    { name: 'Lim, Daniel', charactersMastered: 3, charactersTotal: 44,
      attempts: 2, averagePercent: 50, lastActive: '2026-12-01' },
    { name: 'No work yet', charactersMastered: 0, charactersTotal: 44,
      attempts: 0, averagePercent: null, lastActive: null },
  ]);
  assert.match(csv, /"Lim, Daniel"/, 'a comma in a name must be quoted');
  assert.match(csv, /^# 3B progress report/);
  const rows = csv.trim().split('\n');
  assert.equal(rows[rows.length - 1].split(',').length, 6, 'a learner with no work still gets a full row');
});

/* ── FR 5.9 messaging ─────────────────────────────────────────────────── */

test('TC-194 a caregiver cannot write about a learner they are not linked to', async () => {
  const out = await call('POST', '/api/messages', {
    token: caregiverToken, body: { learnerId, body: 'How is she getting on?' },
  });
  assert.equal(out.status, 403);
  assert.match(out.body.error, /not linked/);
});

test('TC-195 a linked caregiver reaches the teacher of the learner’s class', async () => {
  await call('POST', '/api/me/learners', {
    token: caregiverToken, body: { learnerEmail: 'mgmt-learner@test.my', relationship: 'mother' },
  });
  const noClass = await call('POST', '/api/messages', {
    token: caregiverToken, body: { learnerId, body: 'Hello' },
  });
  assert.equal(noClass.status, 409, 'with no class there is no teacher to write to');
  assert.match(noClass.body.error, /not in a class/);

  usersRepo._classes.push({ class_id: 90, teacher_id: teacherId, class_name: '3B', academic_year: '2026' });
  await call('POST', '/api/classes/90/learners', {
    token: teacherToken, body: { learnerEmail: 'mgmt-learner@test.my' },
  });

  const sent = await call('POST', '/api/messages', {
    token: caregiverToken, body: { learnerId, body: 'She finds the letter d hard.' },
  });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));

  const inbox = await call('GET', '/api/messages', { token: teacherToken });
  assert.equal(inbox.body.messages.length, 1);
  assert.equal(inbox.body.messages[0].learner, 'Aisyah Rahman');
  assert.equal(inbox.body.messages[0].read, false);
});

test('TC-196 an empty message is refused', async () => {
  const out = await call('POST', '/api/messages', {
    token: caregiverToken, body: { learnerId, body: '   ' },
  });
  assert.equal(out.status, 400);
});

test('TC-197 a learner cannot send messages at all', async () => {
  const out = await call('POST', '/api/messages', {
    token: learnerToken, body: { learnerId, body: 'hello' },
  });
  assert.equal(out.status, 403);
});

/* ── FR 4.13 holding results back for review ──────────────────────────────
   These exist because the feature was shipped half-built: the column was in
   the schema and the review queue read it, but nothing ever set it to false,
   so every result was released the instant it was marked and the queue could
   never contain anything. Each test below pins one door that has to stay
   shut while a result is held. */

test('TC-210 an assignment defaults to releasing results immediately', async () => {
  const made = await call('POST', '/api/assignments', {
    token: teacherToken, body: { title: 'Open marking', words: ['cab'], publish: true },
  });
  assert.equal(made.status, 201);
  assert.equal(made.body.releaseFeedback, true);
  assert.equal(made.body.status, 'published');

  const sub = await call('POST', `/api/assignments/${made.body.assignmentId}/submissions`, {
    token: learnerToken, body: { scenario: 'perfect' },
  });
  assert.equal(sub.status, 201);
  assert.equal(sub.body.held, false, 'nothing was held, so the mark comes straight back');
  assert.equal(sub.body.scoreAwarded, 1);
});

test('TC-211 a held assignment withholds the mark at submission time', async () => {
  const made = await call('POST', '/api/assignments', {
    token: teacherToken,
    body: { title: 'Held set', words: ['cab', 'dad', 'bed'],
      publish: true, releaseFeedback: false, maxAttempts: 5 },
  });
  assert.equal(made.body.releaseFeedback, false);
  heldId = made.body.assignmentId;

  const sub = await call('POST', `/api/assignments/${heldId}/submissions`, {
    token: learnerToken, body: { scenario: 'substitution' },
  });
  assert.equal(sub.status, 201, 'the work is still accepted');
  assert.equal(sub.body.held, true);
  heldSubmissionId = sub.body.submissionId;

  /* The whole point: none of the marking may travel with the response. */
  assert.equal(sub.body.scoreAwarded, undefined, 'the score must not be sent');
  assert.equal(sub.body.words, undefined, 'per-word feedback must not be sent');
  assert.equal(sub.body.drillId, undefined, 'a drill would reveal there were mistakes');
  assert.equal(sub.body.totalWords, 3, 'how much was read is not a mark');
});

test('TC-212 a held result cannot be fetched by its submission id either', async () => {
  const out = await call('GET', `/api/submissions/${heldSubmissionId}`, { token: learnerToken });
  assert.equal(out.status, 403);
  assert.match(out.body.error, /checking this work/);
});

test('TC-213 the past-attempts list shows no score while a result is held', async () => {
  const out = await call('GET', `/api/assignments/${heldId}`, { token: learnerToken });
  assert.equal(out.status, 200);
  const held = out.body.attempts.find((a) => a.submissionId === heldSubmissionId);
  assert.ok(held, 'the attempt itself is still listed');
  assert.equal(held.held, true);
  assert.equal(held.score, null, 'the score must not leak through the attempts table');
  assert.equal(held.totalWords, null);
});

/* TC-214 and TC-215 — the queue itself, and releasing from it — are not here
   on purpose. The review queue is served by the analytics repository, and in
   this suite the analytics and assignment repositories are separate in-memory
   doubles that share no state, so a submission made through one is invisible
   to the other. A test written here would pass against a fiction. That split
   is the reason this bug lived as long as it did, so the loop is covered where
   it is real instead: `npm run verify:review` drives held -> queue -> release
   -> learner against the actual database. */

test('TC-216 a teacher can switch an assignment to held after creating it', async () => {
  const made = await call('POST', '/api/assignments', {
    token: teacherToken, body: { title: 'Switched later', words: ['bed'] },
  });
  const patched = await call('PATCH', `/api/assignments/${made.body.assignmentId}`, {
    token: teacherToken, body: { releaseFeedback: false },
  });
  assert.equal(patched.status, 200, JSON.stringify(patched.body));

  await call('POST', `/api/assignments/${made.body.assignmentId}/publish`, { token: teacherToken });
  const sub = await call('POST', `/api/assignments/${made.body.assignmentId}/submissions`, {
    token: learnerToken, body: { scenario: 'perfect' },
  });
  assert.equal(sub.body.held, true, 'the change must take effect for new submissions');
});

/* ── FR 3.6 setting work for a single learner ─────────────────────────────
   The column and the API existed before this; what was missing was the
   clause that uses them. An assignment with learner_id set was listed for
   every learner in the class, which is the opposite of what the requirement
   asks for, so these pin the visibility rule rather than the storage. */

test('TC-217 an assignment with no learner named goes to the whole class', async () => {
  const made = await call('POST', '/api/assignments', {
    token: teacherToken,
    body: { title: 'For everyone', words: ['cab'], publish: true },
  });
  assert.equal(made.body.learnerId, null);

  const seen = await call('GET', '/api/assignments', { token: learnerToken });
  assert.ok(seen.body.assignments.some((a) => a.assignmentId === made.body.assignmentId),
    'a class assignment must reach a learner in the class');
});

test('TC-218 an assignment set for one learner reaches only that learner', async () => {
  const other = await (await fetch(`${base}/api/auth/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Kumar Raj', email: 'mgmt-other@test.my',
      password: 'slate-and-stylus', role: 'learner' }),
  })).json();

  const made = await call('POST', '/api/assignments', {
    token: teacherToken,
    body: { title: 'Just for Aisyah', words: ['dad'], publish: true, learnerId },
  });
  assert.equal(made.body.learnerId, learnerId);

  const mine = await call('GET', '/api/assignments', { token: learnerToken });
  assert.ok(mine.body.assignments.some((a) => a.assignmentId === made.body.assignmentId),
    'the learner it was set for must see it');

  const theirs = await call('GET', '/api/assignments', { token: other.token });
  assert.ok(!theirs.body.assignments.some((a) => a.assignmentId === made.body.assignmentId),
    'nobody else may see work set for one child');
});
