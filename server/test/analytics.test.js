import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { createApp } from '../src/app.js';
import { createMemoryUserRepo } from '../src/repos/userRepo.js';
import { createMemoryAnalyticsRepo } from '../src/repos/analyticsRepo.js';
import { mayViewLearner, mayManageClass, Denied } from '../src/services/accessService.js';
import {
  weakestCharacters, accuracySeries, trend, learnerSummary,
  caregiverReport, classOverview, MIN_ATTEMPTS_FOR_TREND,
} from '../src/services/analyticsService.js';

const SECRET = 'test-secret-not-for-production';
let server, base, analyticsRepo;
let aisyahToken, danielToken, caregiverToken, teacherToken;
let aisyahId, danielId;

after(() => server?.close());

/* ── access control, as pure functions ────────────────────────────────── */

test('TC-122 a learner sees their own record and no other', () => {
  const me = { userId: 7, role: 'learner' };
  assert.equal(mayViewLearner(me, 7).allowed, true);
  const other = mayViewLearner(me, 8);
  assert.equal(other.allowed, false);
  assert.equal(other.reason, Denied.NOT_SELF);
});

test('TC-123 a caregiver reaches a linked learner only', () => {
  const cg = { userId: 3, role: 'caregiver' };
  const links = { caregiverLearnerIds: [7] };
  assert.equal(mayViewLearner(cg, 7, links).allowed, true);
  assert.equal(mayViewLearner(cg, 8, links).reason, Denied.NOT_LINKED);
});

test('TC-124 a teacher reaches their own class learners only', () => {
  const t = { userId: 5, role: 'teacher' };
  const links = { classLearnerIds: [7, 9] };
  assert.equal(mayViewLearner(t, 9, links).allowed, true);
  assert.equal(mayViewLearner(t, 8, links).reason, Denied.NOT_IN_YOUR_CLASS);
});

test('TC-125 a role on its own grants nothing', () => {
  /* The failure this guards against: treating "is a teacher" as "may see any
     learner". With no classes, a teacher reaches nobody. */
  assert.equal(mayViewLearner({ userId: 5, role: 'teacher' }, 7, {}).allowed, false);
  assert.equal(mayViewLearner({ userId: 3, role: 'caregiver' }, 7, {}).allowed, false);
  assert.equal(mayViewLearner({ userId: 1, role: 'admin' }, 7, {}).reason, Denied.UNKNOWN_ROLE);
});

test('TC-126 ids are compared by value, not by type', () => {
  /* Route params arrive as strings; a === comparison would deny everyone. */
  const cg = { userId: '3', role: 'caregiver' };
  assert.equal(mayViewLearner(cg, '7', { caregiverLearnerIds: ['7'] }).allowed, true);
  assert.equal(mayViewLearner({ userId: 7, role: 'learner' }, '7').allowed, true);
});

test('TC-127 a teacher manages only their own classes', () => {
  const t = { userId: 5, role: 'teacher' };
  assert.equal(mayManageClass(t, 2, [1, 2]).allowed, true);
  assert.equal(mayManageClass(t, 3, [1, 2]).allowed, false);
  assert.equal(mayManageClass({ userId: 9, role: 'learner' }, 1, [1]).allowed, false);
});

/* ── the figures ──────────────────────────────────────────────────────── */

test('TC-128 weakest characters are named by letter and ranked', () => {
  const rows = [
    { expected_letter: 'b', expected_pattern: '110000', error_type: 'extra_dot' },
    { expected_letter: 'b', expected_pattern: '110000', error_type: 'extra_dot' },
    { expected_letter: 'd', expected_pattern: '100110', error_type: 'wrong_dot_position' },
  ];
  const w = weakestCharacters(rows);
  assert.equal(w[0].letter, 'b');
  assert.equal(w[0].times, 2);
  assert.equal(w[0].commonestError, 'extra_dot');
});

test('TC-129 a mistake with no stored letter falls back to its pattern', () => {
  /* Rows written before migration 002 have a null letter. */
  const w = weakestCharacters([{ expected_letter: null, expected_pattern: '110000', error_type: 'extra_dot' }]);
  assert.equal(w[0].letter, null);
  assert.equal(w[0].pattern, '110000');
});

test('TC-130 the accuracy series is ordered oldest first', () => {
  const rows = [
    { submission_id: 2, attempt_no: 2, submitted_at: '2026-11-02', score_awarded: 3, total_words: 4 },
    { submission_id: 1, attempt_no: 1, submitted_at: '2026-11-01', score_awarded: 1, total_words: 4 },
  ];
  const s = accuracySeries(rows);
  assert.deepEqual(s.map((p) => p.attemptNo), [1, 2]);
  assert.equal(s[0].percent, 25);
  assert.equal(s[1].percent, 75);
});

test('TC-131 a trend is refused below three attempts rather than guessed', () => {
  const two = accuracySeries([
    { submission_id: 1, attempt_no: 1, submitted_at: '2026-11-01', score_awarded: 0, total_words: 4 },
    { submission_id: 2, attempt_no: 2, submitted_at: '2026-11-02', score_awarded: 4, total_words: 4 },
  ]);
  const t = trend(two);
  assert.equal(t.direction, 'unknown');
  assert.equal(t.change, null);
  assert.equal(MIN_ATTEMPTS_FOR_TREND, 3);
});

test('TC-132 a clear rise reads as improving, a flat run as steady', () => {
  const mk = (scores) => accuracySeries(scores.map((s, i) => ({
    submission_id: i + 1, attempt_no: i + 1,
    submitted_at: `2026-11-0${i + 1}`, score_awarded: s, total_words: 4,
  })));
  assert.equal(trend(mk([0, 1, 3, 4])).direction, 'improving');
  assert.equal(trend(mk([4, 3, 1, 0])).direction, 'declining');
  assert.equal(trend(mk([2, 2, 2, 2])).direction, 'steady');
});

test('TC-133 a division by zero cannot reach the series', () => {
  const s = accuracySeries([{ submission_id: 1, attempt_no: 1, score_awarded: 0, total_words: 0 }]);
  assert.equal(s[0].percent, 0);
});

/* ── the caregiver voice ──────────────────────────────────────────────── */

const summaryWith = (over = {}) => learnerSummary({
  masteryRows: over.masteryRows ?? [],
  resultRows: over.resultRows ?? [],
  mistakeRows: over.mistakeRows ?? [],
  characterTotal: 44,
});

test('TC-134 a learner with no work gets an explanation, not an empty page', () => {
  const lines = caregiverReport('Aisyah Rahman', summaryWith());
  assert.equal(lines.length, 1);
  assert.match(lines[0], /has not sent in any written work yet/);
});

test('TC-135 the caregiver report never uses dot numbers', () => {
  /* A caregiver supporting a blind child often cannot read Braille, so "dot 4
     is missing" is not something they can act on. */
  const lines = caregiverReport('Aisyah Rahman', summaryWith({
    masteryRows: [{ state: 'mastered' }, { state: 'needs_work' }],
    resultRows: [1, 2, 3, 4].map((i) => ({
      submission_id: i, attempt_no: i, submitted_at: `2026-11-0${i}`,
      score_awarded: i, total_words: 4,
    })),
    mistakeRows: [
      { expected_letter: 'b', expected_pattern: '110000', error_type: 'extra_dot' },
    ],
  }));
  const text = lines.join(' ');
  assert.doesNotMatch(text, /dot \d/i, text);
  assert.match(text, /Aisyah/);
  assert.match(text, /"b"/);
});

test('TC-136 a falling learner is flagged with something to do about it', () => {
  const lines = caregiverReport('Daniel Lim', summaryWith({
    resultRows: [4, 4, 1, 0].map((s, i) => ({
      submission_id: i + 1, attempt_no: i + 1,
      submitted_at: `2026-11-0${i + 1}`, score_awarded: s, total_words: 4,
    })),
  }));
  const text = lines.join(' ');
  assert.match(text, /slipped/);
  assert.match(text, /sitting with them/);
});

test('TC-137 too little evidence is said plainly, not dressed up as a trend', () => {
  const lines = caregiverReport('Nurul', summaryWith({
    resultRows: [{ submission_id: 1, attempt_no: 1, submitted_at: '2026-11-01', score_awarded: 2, total_words: 4 }],
  }));
  assert.match(lines.join(' '), /not enough work yet/);
});

test('TC-138 a class overview keeps learners who have done nothing', () => {
  const rows = [
    { learner_id: 1, name: 'Aisyah', mastered: 3, attempts: 2, avg_percent: 50, last_active: '2026-11-01' },
    { learner_id: 2, name: 'Daniel', mastered: 0, attempts: 0, avg_percent: null, last_active: null },
  ];
  const out = classOverview(rows, 44);
  assert.equal(out.length, 2);
  assert.equal(out[1].attempts, 0);
  assert.equal(out[1].averagePercent, null, 'no work means no average, not zero');
});

/* ── over HTTP ────────────────────────────────────────────────────────── */

before(async () => {
  const users = createMemoryUserRepo();
  analyticsRepo = createMemoryAnalyticsRepo();
  const app = createApp({ users, secret: SECRET, analytics: analyticsRepo });
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;

  const reg = async (role, email, name) => {
    const res = await fetch(`${base}/api/auth/register`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, email, password: 'slate-and-stylus', role }),
    });
    return (await res.json());
  };
  const a = await reg('learner', 'aisyah@an.my', 'Aisyah Rahman');
  const d = await reg('learner', 'daniel@an.my', 'Daniel Lim');
  const c = await reg('caregiver', 'cg@an.my', 'Siti Rahman');
  const t = await reg('teacher', 'tr@an.my', 'Mr Ten');
  aisyahToken = a.token; danielToken = d.token;
  caregiverToken = c.token; teacherToken = t.token;
  aisyahId = a.user.userId; danielId = d.user.userId;

  /* Siti is linked to Aisyah only. Mr Ten teaches a class holding Aisyah only. */
  const st = analyticsRepo._state;
  st.users = [
    { user_id: aisyahId, name: 'Aisyah Rahman', role: 'learner' },
    { user_id: danielId, name: 'Daniel Lim', role: 'learner' },
  ];
  st.links = [{ caregiver_id: c.user.userId, learner_id: aisyahId }];
  st.classes = [{ class_id: 1, teacher_id: t.user.userId, class_name: '3B', academic_year: '2026' }];
  st.enrolments = [{ class_id: 1, learner_id: aisyahId }];
  st.mastery = [{ learner_id: aisyahId, character_id: 1, state: 'mastered', accuracy: 100 }];
  st.results = [1, 2, 3].map((i) => ({
    learner_id: aisyahId, submission_id: i, attempt_no: i,
    submitted_at: `2026-11-0${i}`, score_awarded: i, total_words: 3, title: 'Week 1',
  }));
  st.mistakes = [
    { learner_id: aisyahId, expected_letter: 'b', expected_pattern: '110000', error_type: 'extra_dot' },
  ];
});

const call = async (path, token) => {
  const res = await fetch(base + path, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

test('TC-139 analytics need a signed-in user', async () => {
  assert.equal((await call('/api/me/analytics')).status, 401);
});

test('TC-140 a learner reads their own analytics', async () => {
  const { status, body } = await call('/api/me/analytics', aisyahToken);
  assert.equal(status, 200);
  assert.equal(body.summary.attempts, 3);
  assert.equal(body.summary.charactersMastered, 1);
});

test('TC-141 a learner cannot read another learner’s analytics', async () => {
  const { status, body } = await call(`/api/learners/${danielId}/analytics`, aisyahToken);
  assert.equal(status, 403);
  assert.equal(body.error, Denied.NOT_SELF);
});

test('TC-142 a caregiver reads the learner they are linked to', async () => {
  const { status, body } = await call(`/api/learners/${aisyahId}/analytics`, caregiverToken);
  assert.equal(status, 200);
  assert.equal(body.learner.name, 'Aisyah Rahman');
});

test('TC-143 a caregiver cannot read an unlinked learner', async () => {
  const { status, body } = await call(`/api/learners/${danielId}/analytics`, caregiverToken);
  assert.equal(status, 403);
  assert.equal(body.error, Denied.NOT_LINKED);
});

test('TC-144 a teacher reads a learner in their class but not one outside it', async () => {
  assert.equal((await call(`/api/learners/${aisyahId}/analytics`, teacherToken)).status, 200);
  const out = await call(`/api/learners/${danielId}/analytics`, teacherToken);
  assert.equal(out.status, 403);
  assert.equal(out.body.error, Denied.NOT_IN_YOUR_CLASS);
});

test('TC-145 the caregiver report comes back as readable sentences', async () => {
  const { status, body } = await call(`/api/learners/${aisyahId}/report`, caregiverToken);
  assert.equal(status, 200);
  assert.ok(Array.isArray(body.report) && body.report.length >= 2);
  assert.doesNotMatch(body.report.join(' '), /dot \d/i);
});

test('TC-146 the class overview is refused to a teacher who does not own the class', async () => {
  assert.equal((await call('/api/classes/1/overview', teacherToken)).status, 200);
  const out = await call('/api/classes/99/overview', teacherToken);
  assert.equal(out.status, 403);
});

test('TC-147 a learner cannot open a class overview at all', async () => {
  assert.equal((await call('/api/classes/1/overview', aisyahToken)).status, 403);
});

test('TC-148 the class overview totals match its own rows', async () => {
  const { body } = await call('/api/classes/1/overview', teacherToken);
  assert.equal(body.learners.length, body.totals.learners);
  assert.equal(body.class.name, '3B');
});

test('TC-149 a swinging series is reported as erratic, not as a direction', () => {
  /* 0, 0, 100, 0 — the halves comparison reads +50 "improving" while the
     latest attempt scored nothing. A caregiver must not be told accuracy is
     going up underneath a 0% result. */
  const series = accuracySeries([0, 0, 3, 0].map((s, i) => ({
    submission_id: i + 1, attempt_no: i + 1,
    submitted_at: `2026-11-0${i + 1}`, score_awarded: s, total_words: 3,
  })));
  const t = trend(series);
  assert.equal(t.direction, 'erratic', JSON.stringify(t));
  assert.equal(t.latest, 0);
});

test('TC-150 a steady climb is still reported as improving', () => {
  /* The erratic guard must not swallow a genuine trend. */
  const series = accuracySeries([1, 2, 3, 4].map((s, i) => ({
    submission_id: i + 1, attempt_no: i + 1,
    submitted_at: `2026-11-0${i + 1}`, score_awarded: s, total_words: 4,
  })));
  assert.equal(trend(series).direction, 'improving');
});

test('TC-151 the report never claims a rise under a zero latest score', () => {
  const summary = learnerSummary({
    masteryRows: [], mistakeRows: [], characterTotal: 44,
    resultRows: [0, 0, 3, 0].map((s, i) => ({
      submission_id: i + 1, attempt_no: i + 1,
      submitted_at: `2026-11-0${i + 1}`, score_awarded: s, total_words: 3,
    })),
  });
  const text = caregiverReport('Aisyah Rahman', summary).join(' ');
  assert.equal(summary.latestPercent, 0);
  assert.doesNotMatch(text, /going up/, text);
  assert.match(text, /swinging a lot/);
});

test('TC-152 list endpoints return camelCase, never raw database rows', async () => {
  /* Mixing shapes across endpoints is what made the caregiver dashboard hang:
     it read learnerId from a payload that said userId, got undefined, and
     failed silently. These assertions pin the boundary. */
  const res = await fetch(`${base}/api/me/analytics`, {
    headers: { authorization: `Bearer ${aisyahToken}` },
  });
  const body = await res.json();
  const keys = JSON.stringify(body);
  assert.doesNotMatch(keys, /"[a-z]+_[a-z]+":/,
    `snake_case key leaked into the API: ${keys.slice(0, 200)}`);
});

test('TC-153 the class overview exposes camelCase learner ids', async () => {
  const res = await fetch(`${base}/api/classes/1/overview`, {
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  const body = await res.json();
  assert.ok('learnerId' in (body.learners[0] ?? {}), JSON.stringify(body.learners[0]));
});

/* ── FR 4.13, continued: a hold must hold everywhere ──────────────────────
   Withholding the mark from the assignment page is not enough. The same
   figure reaches the learner again through their Progress page and reaches
   the caregiver through the learner report, and a caregiver who can see the
   score simply tells the child. These pin the two remaining doors. */

test('TC-219 the repository hides an unreleased result from the figures', async () => {
  const repo = createMemoryAnalyticsRepo({
    results: [
      { learner_id: 7, submission_id: 1, attempt_no: 1, score_awarded: 3,
        total_words: 3, title: 'Released', released: true,
        submitted_at: new Date('2026-01-01') },
      { learner_id: 7, submission_id: 2, attempt_no: 1, score_awarded: 1,
        total_words: 3, title: 'Still being checked', released: false,
        submitted_at: new Date('2026-01-02') },
    ],
    mistakes: [
      { learner_id: 7, error_type: 'extra_dot', expected_letter: 'b',
        expected_pattern: '110000', released: true },
      { learner_id: 7, error_type: 'extra_dot', expected_letter: 'z',
        expected_pattern: '101011', released: false },
    ],
  });

  const results = await repo.resultRows(7);
  assert.equal(results.length, 1, 'only the released result is returned');
  assert.equal(results[0].title, 'Released');

  const mistakes = await repo.mistakeRows(7);
  assert.equal(mistakes.length, 1, 'a mistake from a held result stays hidden');
  assert.equal(mistakes[0].expected_letter, 'b');
});

test('TC-220 the summary built from those rows reports only released work', async () => {
  const repo = createMemoryAnalyticsRepo({
    results: [
      { learner_id: 8, submission_id: 1, attempt_no: 1, score_awarded: 3,
        total_words: 3, title: 'Released', released: true,
        submitted_at: new Date('2026-01-01') },
      { learner_id: 8, submission_id: 2, attempt_no: 1, score_awarded: 1,
        total_words: 3, title: 'Held', released: false,
        submitted_at: new Date('2026-01-02') },
    ],
    mistakes: [],
  });

  const summary = learnerSummary({
    masteryRows: await repo.masteryRows(8),
    resultRows: await repo.resultRows(8),
    mistakeRows: await repo.mistakeRows(8),
    characterTotal: await repo.characterTotal(),
  });

  assert.equal(summary.attempts, 1, 'the held attempt is not counted');
  assert.equal(summary.latestPercent, 100,
    'the held mark must not become the latest percentage shown');
});
