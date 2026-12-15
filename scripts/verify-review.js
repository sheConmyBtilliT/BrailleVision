/**
 * verify:review — the hold-and-release loop, against the real database.
 *
 * The node suite cannot cover this. The review queue is read through the
 * analytics repository while submissions are written through the assignment
 * repository, and the in-memory doubles used by the unit tests share no
 * state, so a submission made in one is invisible to the other. That is
 * exactly how `release_feedback` came to be a column that nothing ever set:
 * the queue could never fill, and no test could tell.
 *
 * So this walks the whole path as the three people involved actually walk it.
 * Run the server first (npm run dev), then: npm run verify:review
 */
/* No dotenv here on purpose: dependencies are installed under server/, not
   at the repository root, so importing it from scripts/ fails outright. The
   only setting this needs is the base URL, which is read straight from the
   environment with a default. */
const BASE = process.env.VERIFY_BASE ?? 'http://localhost:4000';
let pass = 0; const failures = [];

const ok = (label, condition, detail = '') => {
  if (condition) { console.log(`  ok    ${label}`); pass++; }
  else { console.log(`  FAIL  ${label}${detail ? `  (${detail})` : ''}`); failures.push(label); }
};

const call = async (method, path, { body, token } = {}) => {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed; try { parsed = JSON.parse(text); } catch { parsed = text; }
  return { status: res.status, body: parsed };
};

const login = async (email) => {
  const out = await call('POST', '/api/auth/login',
    { body: { email, password: 'braillevision' } });
  if (out.status !== 200) {
    console.log(`\n  Could not sign in as ${email}.`);
    console.log('  Fix: npm run seed:users\n');
    process.exit(1);
  }
  return out.body.token;
};

const health = await fetch(`${BASE}/api/health`).catch(() => null);
if (!health?.ok) {
  console.log(`\n  No server answering at ${BASE}.`);
  console.log('  Fix: run "npm run dev" in another terminal, then try again.\n');
  process.exit(1);
}

console.log('\nHold, review and release (FR 4.11 to 4.13)\n');

const teacher = await login('teacher@demo.my');
const learner = await login('kumar@demo.my');

/* 1. An assignment whose results the teacher wants to see first. */
const made = await call('POST', '/api/assignments', {
  token: teacher,
  body: {
    title: `Review check ${new Date().toISOString().slice(11, 19)}`,
    words: ['cab', 'dad', 'bed'],
    classId: 1, publish: true, releaseFeedback: false, maxAttempts: 5,
  },
});
ok('the assignment is created with results held', made.body.releaseFeedback === false,
  JSON.stringify(made.body));
const assignmentId = made.body.assignmentId;

/* 2. The learner hands work in and is told nothing about the mark. */
const sub = await call('POST', `/api/assignments/${assignmentId}/submissions`, {
  token: learner, body: { scenario: 'substitution' },
});
ok('the work is accepted', sub.status === 201, `HTTP ${sub.status}`);
ok('the learner is told it is being held', sub.body.held === true);
ok('no score comes back', sub.body.scoreAwarded === undefined);
ok('no per-word feedback comes back', sub.body.words === undefined);
ok('no drill is handed out yet', sub.body.drillId === undefined);

const submissionId = sub.body.submissionId;
const direct = await call('GET', `/api/submissions/${submissionId}`, { token: learner });
ok('reading the result directly is refused', direct.status === 403, `HTTP ${direct.status}`);

const listed = await call('GET', `/api/assignments/${assignmentId}`, { token: learner });
const row = listed.body.attempts?.find((a) => a.submissionId === submissionId);
ok('the attempt is listed with no mark', row && row.held === true && row.score === null,
  JSON.stringify(row));

/* 3. It is waiting for the teacher. */
const queue = await call('GET', '/api/review-queue', { token: teacher });
const entry = queue.body.submissions?.find((s) => s.submissionId === submissionId);
ok('it is waiting in the review queue', Boolean(entry),
  `queue holds ${queue.body.submissions?.length ?? 0}`);

if (!entry) {
  console.log('\n  Stopping: nothing to review, so the rest cannot be checked.\n');
  process.exit(1);
}

/* 4. The teacher corrects the mark, then releases it. */
const bad = await call('PATCH', `/api/results/${entry.resultId}/override`, {
  token: teacher, body: { scoreAwarded: 99 },
});
ok('an impossible mark is refused', bad.status === 400
  && /between 0 and 3/.test(bad.body?.error ?? ''), JSON.stringify(bad.body));

const fixed = await call('PATCH', `/api/results/${entry.resultId}/override`, {
  token: teacher,
  body: { scoreAwarded: 3, teacherNote: 'Checked by hand — the b was fine.' },
});
ok('a sensible mark is accepted', fixed.status === 200, JSON.stringify(fixed.body));

const released = await call('PATCH', `/api/results/${entry.resultId}`, {
  token: teacher, body: { released: true },
});
ok('releasing it works', released.status === 200, JSON.stringify(released.body));

/* 5. The learner can now see it, and it has left the queue. */
const now = await call('GET', `/api/submissions/${submissionId}`, { token: learner });
ok('the learner can now read the result', now.status === 200, `HTTP ${now.status}`);
ok("the teacher's own mark is what they see", now.body.result?.score_awarded === 3,
  JSON.stringify(now.body.result?.score_awarded));

const after = await call('GET', '/api/review-queue', { token: teacher });
ok('and it has left the queue',
  !after.body.submissions?.some((s) => s.submissionId === submissionId));

console.log(`\n  ${pass} checks passed${failures.length ? `, ${failures.length} failed` : ''}\n`);
if (failures.length) { failures.forEach((f) => console.log(`    - ${f}`)); console.log(); process.exit(1); }
