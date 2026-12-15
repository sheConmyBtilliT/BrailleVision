import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { adaptRecognitionResponse } from '../src/gateway/adapter.js';
import { applyPolicy } from '../src/gateway/confidencePolicy.js';
import { markSubmission } from '../src/services/markingService.js';
import { encodeWord } from '../src/engine/braille.js';

/**
 * The live recognition path, exercised against responses actually returned by
 * the partner service.
 *
 * These are not hand-written fixtures. They were captured by running Tan Jun
 * Yew's FastAPI service against his own photographs of Braille sheets. That
 * matters: every earlier assumption about his response shape was wrong in
 * some detail, and only real responses caught it.
 *
 * The service itself is not needed to run these.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CAL = path.join(HERE, '..', '..', 'calibration', 'api-responses');
const load = (f) => JSON.parse(fs.readFileSync(path.join(CAL, f), 'utf8'));

const LIVE = load('S014_C01-live.json');
const REFERENCE = 'five ducks swim by the bank';

test('TC-154 a real service response adapts to 102 cells', () => {
  const a = adaptRecognitionResponse(LIVE);
  assert.equal(a.rescan, false);
  assert.equal(a.cells.length, 102);
  assert.equal(a.text.split('\n')[0], REFERENCE);
});

test('TC-155 his int-array patterns become six-character bit strings', () => {
  /* He sends [1,1,0,1,0,0]; everything downstream expects "110100". */
  const a = adaptRecognitionResponse(LIVE);
  assert.equal(a.cells[0].pattern, '110100');
  assert.match(a.cells[0].pattern, /^[01]{6}$/);
  assert.equal(a.cells[0].character, 'f');
});

test('TC-156 a photographed sheet splits into the words that were written', () => {
  const a = adaptRecognitionResponse(LIVE);
  const firstSix = a.words.slice(0, 6).map((w) => w.map((c) => c.character).join(''));
  assert.deepEqual(firstSix, REFERENCE.split(' '));
});

test('TC-157 the recognised words match what the engine would encode', () => {
  /* Closes the loop: his detector and my Braille table agree, cell for cell. */
  const a = adaptRecognitionResponse(LIVE);
  REFERENCE.split(' ').forEach((word, i) => {
    assert.deepEqual(a.words[i].map((c) => c.pattern), encodeWord(word), `word "${word}"`);
  });
});

test('TC-158 a real sheet marks full marks against a correct answer key', () => {
  const a = adaptRecognitionResponse(LIVE);
  const key = REFERENCE.split(' ').map((w) => ({ word_text: w, cells: encodeWord(w) }));
  const submitted = new Map(key.map((_, i) => [i, a.words[i].map((c) => c.pattern)]));
  const marked = markSubmission(key, submitted);
  assert.equal(marked.scoreAwarded, 6);
  assert.equal(marked.percent, 100);
});

test('TC-159 no cell on a good sheet falls below the hard floor', () => {
  /* The 0.70 floor was calibrated from this sheet; this pins it so a later
     change to the policy cannot start rejecting a photograph known good. */
  const a = adaptRecognitionResponse(LIVE);
  const p = applyPolicy(a, { hardFloor: 0.70, reviewBand: 0.80 });
  assert.equal(p.retake, false);
  assert.equal(p.unreadable.length, 0, 'a clean sheet must have nothing unreadable');
  assert.equal(p.markable.length, 102);
});

test('TC-160 the 0.80 cutoff he first suggested would have flagged this sheet', () => {
  /* The reason the floor is 0.70. Kept as a test so the decision is evidence
     in the repository, not only a sentence in the report. */
  const a = adaptRecognitionResponse(LIVE);
  const strict = applyPolicy(a, { hardFloor: 0.80, reviewBand: 0.90 });
  assert.ok(strict.unreadable.length > 0,
    'at 0.80 some cells of a perfectly decoded sheet are thrown away');
});

test('TC-161 a quality failure asks for a retake and yields no cells', () => {
  const blurry = load('S014-blurry-retake.json');
  const a = adaptRecognitionResponse(blurry);
  assert.equal(a.rescan, true);
  assert.ok(a.messages.length > 0);
  assert.ok(!/[_]/.test(a.messages[0]), 'the learner must not see a raw reason code');

  const p = applyPolicy(a, { hardFloor: 0.70, reviewBand: 0.80 });
  assert.equal(p.retake, true);
  assert.deepEqual(p.markable, [], 'nothing may be marked from a rejected photo');
});

/* ── the submission route in live mode ────────────────────────────────── */

import { createApp } from '../src/app.js';
import { createMemoryUserRepo } from '../src/repos/userRepo.js';
import { createMemoryLearningRepo } from '../src/repos/learningRepo.js';
import { createMemoryAssignmentRepo } from '../src/repos/assignmentRepo.js';
import { RecognitionGateway } from '../src/gateway/recognition.js';
import { allCharacters } from '../src/engine/braille.js';

test('TC-162 live mode refuses a submission with no photo, clearly and not as a 500', async () => {
  /* The client used to send a stub scenario in live mode. The gateway threw,
     Express turned it into "Something went wrong on the server", and the
     learner was told nothing useful. */
  const users = createMemoryUserRepo();
  const learning = createMemoryLearningRepo({
    units: [{ unit_id: 1, unit_code: 'U1', title: 'Letters', sequence_no: 1, unlock_threshold: 80 }],
    characters: allCharacters().filter((c) => c.kind === 'letter').map((c, i) => ({
      character_id: 200 + i, unit_id: 1, letter: c.letter,
      dot_pattern: c.pattern, tactile_description: null, sequence_no: i + 1,
    })),
  });
  const assignments = createMemoryAssignmentRepo();
  const app = createApp({
    users, secret: 'live-test', learning, assignments,
    /* A URL that is never called: the request must be refused before it. */
    recognition: new RecognitionGateway({ mode: 'live', url: 'http://127.0.0.1:9' }),
  });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  const reg = async (role, email) => (await (await fetch(`${base}/api/auth/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Test User', email, password: 'slate-and-stylus', role }),
  })).json()).token;
  const teacher = await reg('teacher', 'live-teacher@test.my');
  const learner = await reg('learner', 'live-learner@test.my');

  const made = await (await fetch(`${base}/api/assignments`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${teacher}` },
    body: JSON.stringify({ title: 'Live route check', words: ['cab'] }),
  })).json();
  await fetch(`${base}/api/assignments/${made.assignmentId}/publish`,
    { method: 'POST', headers: { authorization: `Bearer ${teacher}` } });

  const res = await fetch(`${base}/api/assignments/${made.assignmentId}/submissions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${learner}` },
    body: JSON.stringify({ scenario: 'perfect' }),
  });
  const body = await res.json();

  assert.equal(res.status, 400, `expected a clear refusal, got ${res.status}`);
  assert.match(body.error, /photograph/i);
  assert.doesNotMatch(body.error, /went wrong/i);
  server.close();
});

/* ── replay mode ──────────────────────────────────────────────────────── */

test('TC-163 replay produces the same reading the live service produced', async () => {
  /* The whole value of replay is that nothing downstream can tell the
     difference. If this drifts, a demonstration on replay stops being
     evidence about the real integration. */
  const g = new RecognitionGateway({
    mode: 'replay',
    replayDir: path.join(HERE, '..', '..', 'calibration', 'replay'),
  });
  const read = await g.recogniseSubmission({
    expectedWords: REFERENCE.split(' '),
    originalName: 'S014_C01.jpg',
  });

  assert.equal(read.rescan, false);
  const live = adaptRecognitionResponse(LIVE);
  REFERENCE.split(' ').forEach((word, i) => {
    assert.deepEqual(
      read.words[i].map((c) => c.pattern),
      live.words[i].map((c) => c.pattern),
      `word "${word}" differs between replay and the captured live read`
    );
  });
});

test('TC-164 a replayed rejection still asks for a retake', async () => {
  const g = new RecognitionGateway({
    mode: 'replay',
    replayDir: path.join(HERE, '..', '..', 'calibration', 'replay'),
  });
  const read = await g.recogniseSubmission({
    expectedWords: ['five'], originalName: 'blurry image.jpg',
  });
  assert.equal(read.rescan, true);
  assert.ok(read.messages.length > 0);
});

test('TC-165 an unrecorded photo is refused, never answered with another sheet', async () => {
  /* Returning the nearest recorded reading would mark the learner against
     cells from a different page. Refusing is the only honest answer. */
  const g = new RecognitionGateway({
    mode: 'replay',
    replayDir: path.join(HERE, '..', '..', 'calibration', 'replay'),
  });
  await assert.rejects(
    () => g.recogniseSubmission({ expectedWords: ['five'], originalName: 'holiday-snap.jpg' }),
    /No recorded reading for "holiday-snap"/
  );
});

test('TC-166 every recorded response is well formed and adapts cleanly', () => {
  const dir = path.join(HERE, '..', '..', 'calibration', 'replay');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  assert.ok(files.length >= 4, `expected recorded sheets, found ${files.length}`);
  for (const f of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const a = adaptRecognitionResponse(raw);
    if (a.rescan) {
      assert.ok(a.messages.length > 0, `${f}: a rejection must carry a message`);
    } else {
      assert.ok(a.cells.length > 0, `${f}: an accepted read must have cells`);
      for (const c of a.cells) assert.match(c.pattern, /^[01]{6}$/, `${f}: bad pattern`);
    }
  }
});
