/**
 * Checks the live recognition integration end to end.
 *
 *   1. Start Tan Jun Yew's service (see INTEGRATION.md)
 *   2. Set RECOGNITION_MODE=live and RECOGNITION_URL in .env
 *   3. Start this server:  npm run dev
 *   4. In a second terminal:  npm run verify:live -- "C:\path\to\S014_C01.jpg"
 *
 * Pass a second image path to also check the retake path with a bad photo.
 */

const B = 'http://localhost:4000';
import path from 'node:path';
import fs from 'node:fs';

/**
 * Resolve the photograph to an absolute path before sending it.
 *
 * The server receives this path and opens it itself, and it runs with its
 * working directory set to server/ — so a path relative to the repository
 * root, which is where this script is run from, resolved to
 * server/calibration/... and failed with ENOENT. Making it absolute here
 * removes the ambiguity rather than relying on two processes agreeing about
 * what the current directory is.
 */
const resolveImage = (p) => {
  if (!p) return p;
  const abs = path.resolve(process.cwd(), p);
  if (!fs.existsSync(abs)) {
    console.log(`\n  No such image: ${p}`);
    console.log(`  Looked for: ${abs}\n`);
    process.exit(1);
  }
  return abs;
};

const image = resolveImage(process.argv[2]);
const badImage = resolveImage(process.argv[3]);
let pass = 0, fail = 0;
const ck = (l, c, d) => {
  if (c) { console.log(`  PASS  ${l}`); pass++; }
  else { console.log(`  FAIL  ${l}  got: ${d}`); fail++; }
};
const J = async (m, p, h, b) => {
  const r = await fetch(B + p, {
    method: m, headers: { 'content-type': 'application/json', ...h },
    body: b ? JSON.stringify(b) : undefined,
  });
  return { s: r.status, b: await r.json().catch(() => ({})) };
};

if (!image) {
  console.log('\n  Usage: npm run verify:live -- "<path to a Braille photo>" ["<path to a bad photo>"]\n');
  process.exit(1);
}

(async () => {
  const health = await J('GET', '/api/health', {});
  if (health.s !== 200) {
    console.log(`\n  Cannot reach ${B}. Start it with 'npm run dev'.\n`);
    process.exit(1);
  }
  console.log(`recognition mode: ${health.b.recognition}\n`);
  /* Replay is accepted as well as live. A replay response is a recording of
     a real one, byte for byte, so every check below means the same thing in
     either mode — and it lets this run without Tan Jun Yew's service up. */
  if (health.b.recognition !== 'live' && health.b.recognition !== 'replay') {
    console.log('  Set RECOGNITION_MODE=live (or replay) in .env and restart the server.\n');
    process.exit(1);
  }

  const login = async (email) =>
    ({ authorization: `Bearer ${(await J('POST', '/api/auth/login', {},
      { email, password: 'braillevision' })).b.token}` });
  const teacher = await login('teacher@demo.my');
  const learner = await login('aisyah@demo.my');

  /* The words on S014 line one. Change these if you photograph another sheet. */
  const words = ['five', 'ducks', 'swim', 'by', 'the', 'bank'];

  const made = await J('POST', '/api/assignments', teacher,
    { title: `Live check ${new Date().toISOString().slice(11, 19)}`, words, maxAttempts: 9 });
  ck('assignment created', made.s === 201, made.s);
  await J('POST', `/api/assignments/${made.b.assignmentId}/publish`, teacher);

  console.log('\n=== a real photograph, marked end to end ===');
  const t0 = Date.now();
  const sub = await J('POST', `/api/assignments/${made.b.assignmentId}/submissions`,
    learner, { imagePath: image });
  const ms = Date.now() - t0;
  ck('the photo was accepted', sub.s === 201, `${sub.s} ${sub.b.error ?? ''}`);
  console.log(`  round trip: ${ms} ms, confidence ${sub.b.overallConfidence}%`);
  for (const w of sub.b.words ?? []) {
    console.log(`    ${w.expectedWord.padEnd(8)} read as ${String(w.writtenWord).padEnd(8)} ${w.correct ? 'OK' : 'WRONG'}`);
  }
  ck('every word was read correctly', sub.b.scoreAwarded === words.length,
    `${sub.b.scoreAwarded}/${sub.b.totalWords}`);
  ck('the round trip is quick enough to demo', ms < 15000, `${ms} ms`);

  if (badImage) {
    console.log('\n=== a photo the service rejects ===');
    const before = await J('GET', `/api/assignments/${made.b.assignmentId}`, learner);
    const bad = await J('POST', `/api/assignments/${made.b.assignmentId}/submissions`,
      learner, { imagePath: badImage });
    ck('a bad photo is refused with 422', bad.s === 422, bad.s);
    ck('the learner is told what to do', /[a-z]/.test(bad.b.error ?? ''), bad.b.error);
    console.log(`    "${bad.b.error}"`);
    const after = await J('GET', `/api/assignments/${made.b.assignmentId}`, learner);
    ck('no attempt was recorded against the learner',
      after.b.attempts.length === before.b.attempts.length,
      `${before.b.attempts.length} -> ${after.b.attempts.length}`);
  }

  console.log(`\n  ${pass} passed, ${fail} failed\n`);
  if (fail) process.exitCode = 1;
})();
