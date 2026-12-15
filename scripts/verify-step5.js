/**
 * Verifies Step 5 (assignments, marking, feedback and drills) against a
 * running server and a real database.
 *
 *   1. Start the server first:  npm run dev
 *   2. In a SECOND terminal:    npm run verify:step5
 *
 * Creates one assignment as the demo teacher and submits to it as the demo
 * learner. To clear what it leaves behind:  npm run reset:attempts
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHEET = path.join(ROOT, 'calibration', 'replay', 'sheets', 'S014_C01.jpg');
/* The words actually written on that sheet. In a photograph-driven mode the
   assignment has to ask for what the sheet says, or every word is marked
   wrong and the failure looks like a marking bug. */
const SHEET_WORDS = ['five', 'ducks', 'swim', 'by', 'the', 'bank'];

const B = 'http://localhost:4000';
let pass = 0, fail = 0;
const ck = (l, c, d) => {
  if (c) { console.log(`  PASS  ${l}`); pass++; }
  else { console.log(`  FAIL  ${l}  got: ${d}`); fail++; }
};

const J = async (m, p, h, b) => {
  const r = await fetch(B + p, {
    method: m,
    headers: { 'content-type': 'application/json', ...h },
    body: b ? JSON.stringify(b) : undefined,
  });
  return { s: r.status, b: await r.json().catch(() => ({})) };
};

/**
 * Submit an attempt, in whichever way this server is configured to accept.
 *
 * The stub is told which fault to simulate. Replay and live are given a
 * photograph. This script used to send a scenario unconditionally, so with
 * RECOGNITION_MODE=replay every submission came back 400 "attach a
 * photograph" and the script then crashed reading a response it never got.
 */
const submit = async (id, headers, scenario, usePhoto) => {
  if (!usePhoto) return J('POST', `/api/assignments/${id}/submissions`, headers, { scenario });

  const form = new FormData();
  form.append('image', new Blob([fs.readFileSync(SHEET)], { type: 'image/jpeg' }), 'S014_C01.jpg');
  const r = await fetch(`${B}/api/assignments/${id}/submissions`, {
    method: 'POST', headers, body: form,
  });
  return { s: r.status, b: await r.json().catch(() => ({})) };
};

const login = async (email) => {
  const r = await J('POST', '/api/auth/login', {}, { email, password: 'braillevision' });
  if (!r.b.token) {
    console.log(`\n  Could not sign in as ${email}. Run: npm run seed:users\n`);
    process.exit(1);
  }
  return { authorization: `Bearer ${r.b.token}` };
};

(async () => {
  const health = await J('GET', '/api/health', {});
  if (health.s !== 200) {
    console.log(`\n  Cannot reach ${B} - start it with 'npm run dev' in another terminal.\n`);
    process.exit(1);
  }
  const testRoutesOpen = health.b.testRoutes === true;
  const usePhoto = health.b.needsPhoto === true;
  console.log(`health: ${health.b.status}, recognition: ${health.b.recognition}, `
    + `test routes: ${testRoutesOpen ? 'OPEN' : 'closed'}\n`);
  if (usePhoto && !fs.existsSync(SHEET)) {
    console.log(`\n  This server marks from photographs, but the sample sheet is missing:\n  ${SHEET}\n`);
    process.exit(1);
  }
  if (usePhoto) {
    console.log('  Marking from a photograph, so this uses the bundled S014 sheet');
    console.log('  and the words written on it.\n');
  }

  const teacher = await login('teacher@demo.my');
  const learner = await login('aisyah@demo.my');

  console.log('=== teacher creates an assignment ===');
  const title = `Verification run ${new Date().toISOString().slice(11, 19)}`;
  const words = usePhoto ? SHEET_WORDS : ['cab', 'dad', 'bed'];
  const made = await J('POST', '/api/assignments', teacher, { title, words });
  ck('assignment created', made.s === 201, `${made.s} ${made.b.error ?? ''}`);
  const id = made.b.assignmentId;

  const bad = await J('POST', '/api/assignments', teacher, { title: 'Bad word', words: ['café'] });
  ck('a word outside the curriculum is refused', bad.s === 400, bad.s);

  const asLearner = await J('POST', '/api/assignments', learner, { title: 'Mine', words: ['cab'] });
  ck('a learner cannot create an assignment', asLearner.s === 403, asLearner.s);

  console.log('\n=== publishing ===');
  const draft = await J('GET', '/api/assignments', learner);
  const visibleAsDraft = draft.b.assignments.some((a) => a.assignmentId === id);
  ck('a draft is invisible to learners', visibleAsDraft === false, visibleAsDraft);

  const pub = await J('POST', `/api/assignments/${id}/publish`, teacher);
  ck('published', pub.s === 200, pub.s);

  const list = await J('GET', '/api/assignments', learner);
  const mine = list.b.assignments.find((a) => a.assignmentId === id);
  ck('a published assignment appears to the learner', !!mine, 'not found');
  ck('three attempts remain', mine?.attemptsLeft === 3, mine?.attemptsLeft);

  console.log('\n=== a perfect submission ===');
  const perfect = await submit(id, learner, 'perfect', usePhoto);
  ck('accepted', perfect.s === 201, `${perfect.s} ${perfect.b.error ?? ''}`);
  if (perfect.s !== 201) {
    console.log('\n  Cannot continue without an accepted submission.\n');
    process.exitCode = 1;
    return;
  }
  ck('full marks', perfect.b.scoreAwarded === words.length,
    `${perfect.b.scoreAwarded}/${perfect.b.totalWords}`);
  ck('no drill when there is nothing to drill', perfect.b.drillId === null, perfect.b.drillId);

  /* The remaining checks exercise mistakes, which only the stub can
     manufacture: a photograph of a correctly written sheet is correct. */
  if (usePhoto) {
    console.log('\n=== mistakes, feedback and drills ===');
    console.log('  Skipped. This server marks real photographs, and the sample');
    console.log('  sheet is written correctly, so there is no mistake to show.');
    console.log('  To check marking and feedback, set RECOGNITION_MODE=stub');
    console.log('  in .env, restart, and run this again.');
    console.log(`\n  ${pass} passed, ${fail} failed\n`);
    if (fail) process.exitCode = 1;
    return;
  }

  console.log('\n=== a substitution is caught and explained ===');
  const sub = await submit(id, learner, 'substitution', usePhoto);
  ck('accepted', sub.s === 201, sub.s);
  ck('marks are lost', sub.b.scoreAwarded < sub.b.totalWords,
    `${sub.b.scoreAwarded}/${sub.b.totalWords}`);
  if (!sub.b.words) {
    console.log('\n  The server did not return marked words; stopping here.\n');
    process.exitCode = 1;
    return;
  }

  const wrongWord = sub.b.words.find((w) => !w.correct);
  const wrongCell = wrongWord?.cells.find((c) => c.type !== 'correct');
  console.log(`  learner:   ${wrongCell?.learnerMessage}`);
  console.log(`  caregiver: ${wrongCell?.caregiverMessage}`);
  console.log(`  suggestion: ${wrongWord?.suggestion}`);
  ck('the learner message names the cell and the dots',
    /Cell \d/.test(wrongCell?.learnerMessage ?? '') && /dot/.test(wrongCell?.learnerMessage ?? ''),
    wrongCell?.learnerMessage);
  ck('the caregiver message avoids dot numbers',
    !/dot \d/i.test(wrongCell?.caregiverMessage ?? ''), wrongCell?.caregiverMessage);
  ck('a drill was generated', typeof sub.b.drillId === 'number', sub.b.drillId);

  console.log('\n=== an omission does not cascade ===');
  const omit = await submit(id, learner, 'omission', usePhoto);
  ck('accepted', omit.s === 201, omit.s);
  const omitWord = omit.b.words.find((w) => !w.correct);
  const missing = omitWord?.cells.filter((c) => c.type === 'missing_cell').length ?? 0;
  ck('exactly one cell is reported missing, not a cascade', missing === 1,
    `${missing} missing, ${omitWord?.errors} errors total`);

  console.log('\n=== the attempt cap is enforced by the server ===');
  const fourth = await submit(id, learner, 'perfect', usePhoto);
  ck('a fourth attempt is refused', fourth.s === 409, fourth.s);

  console.log('\n=== mastery is driven by marking ===');
  const selfSet = await J('PUT', '/api/characters/a/mastery', learner, { accuracy: 100 });
  ck(testRoutesOpen
      ? 'the direct-set route is open, as ALLOW_TEST_ROUTES says it should be'
      : 'the direct-set route is closed',
    testRoutesOpen ? selfSet.s === 200 : selfSet.s === 404, selfSet.s);
  if (testRoutesOpen) {
    console.log('  note: ALLOW_TEST_ROUTES=true in .env. Unset it for anything');
    console.log('        that is not your own machine.');
  }

  const progress = await J('GET', '/api/me/progress', learner);
  ck('the learner now has mastered characters',
    progress.b.summary.charactersMastered > 0, progress.b.summary.charactersMastered);

  console.log('\n=== drills ===');
  const drills = await J('GET', '/api/drills', learner);
  ck('a drill is waiting', drills.b.drills.length > 0, drills.b.drills.length);

  const drillId = drills.b.drills[0]?.drill_id;
  const easy = await J('POST', `/api/drills/${drillId}/review`, learner, { quality: 5 });
  ck('a good review reschedules', easy.s === 200 && easy.b.repetition === 1,
    `${easy.s} rep=${easy.b.repetition}`);

  const badQuality = await J('POST', `/api/drills/${drillId}/review`, learner, { quality: 9 });
  ck('an invalid quality is rejected', badQuality.s === 400, badQuality.s);

  console.log(`\n  ${pass} passed, ${fail} failed\n`);
  if (fail) process.exitCode = 1;
})();
