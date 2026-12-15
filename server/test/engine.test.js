import { test } from 'node:test';
import assert from 'node:assert/strict';

import { encodeWord, decodeCells, dotsToPattern, DOTS } from '../src/engine/braille.js';
import { align, editDistance } from '../src/engine/align.js';
import { compareCells, classifyCell, hamming, ErrorType } from '../src/engine/compare.js';
import { learner, caregiver } from '../src/engine/feedback.js';

const P = (letter) => dotsToPattern(DOTS[letter]);
const mark = (written, expected) =>
  compareCells(align(encodeWord(written), encodeWord(expected)));
const types = (results) => results.map((r) => r.type);

/* ── TC-01  answer key generation ─────────────────────────────────────── */
test('TC-01 a typed word becomes the correct cell sequence', () => {
  assert.deepEqual(encodeWord('bed'), [P('b'), P('e'), P('d')]);
  assert.equal(encodeWord('braille').length, 7);
});

test('TC-02 a word outside Grade 1 scope is rejected at creation time', () => {
  assert.throws(() => encodeWord('café'), /not part of Grade 1/);
});

/* ── TC-03  a perfect submission ──────────────────────────────────────── */
test('TC-03 an exact match produces no errors', () => {
  const r = mark('braille', 'braille');
  assert.equal(r.length, 7);
  assert.ok(r.every((x) => x.type === ErrorType.CORRECT));
});

/* ── TC-04..07  the four dot-level categories ─────────────────────────── */
test('TC-04 missing dot: f written as b (dot 4 not punched)', () => {
  const r = classifyCell(P('b'), P('f'));
  assert.equal(r.type, ErrorType.MISSING_DOT);
  assert.deepEqual(r.omitted, [4]);
  assert.deepEqual(r.added, []);
});

test('TC-05 extra dot: b written as f (dot 4 punched as well)', () => {
  const r = classifyCell(P('f'), P('b'));
  assert.equal(r.type, ErrorType.EXTRA_DOT);
  assert.deepEqual(r.added, [4]);
  assert.deepEqual(r.omitted, []);
});

test('TC-06 wrong dot position: i written as e (two dots, both misplaced)', () => {
  const r = classifyCell(P('e'), P('i'));
  assert.equal(r.type, ErrorType.WRONG_POSITION);
  assert.equal(r.added.length, r.omitted.length);
});

test('TC-07 wrong character: e written as f — dots both added and omitted', () => {
  // This is the case the three rules in Table 3.2 do not cover.
  const r = classifyCell(P('f'), P('e'));
  assert.equal(r.type, ErrorType.WRONG_CHARACTER);
  assert.deepEqual(r.added, [2, 4]);     // f has dots 2 and 4 that e does not
  assert.deepEqual(r.omitted, [5]);      // and lacks e's dot 5
  assert.equal(hamming(P('f'), P('e')), 3);
});

/* ── TC-08  the report's worked example ───────────────────────────────── */
test('TC-08 "braillf" for "braille" is six correct cells and one wrong', () => {
  const r = mark('braillf', 'braille');
  assert.equal(r.length, 7);
  assert.equal(r.filter((x) => x.type === ErrorType.CORRECT).length, 6);
  const wrong = r.find((x) => x.type !== ErrorType.CORRECT);
  assert.equal(wrong.index, 6);
  assert.equal(wrong.wrote, 'f');
  assert.equal(wrong.want, 'e');
});

/* ── TC-09  omission mid-word: the case alignment exists for ──────────── */
test('TC-09 "git" for "gift" reports one missing cell, not three wrong ones', () => {
  const r = mark('git', 'gift');
  const errs = r.filter((x) => x.type !== ErrorType.CORRECT);
  assert.equal(errs.length, 1, 'exactly one error, not a cascade');
  assert.equal(errs[0].type, ErrorType.MISSING_CELL);
  assert.equal(r.filter((x) => x.type === ErrorType.CORRECT).length, 3);
});

test('TC-10 an inserted cell is reported as one extra, not a cascade', () => {
  const r = mark('caat', 'cat');
  const errs = r.filter((x) => x.type !== ErrorType.CORRECT);
  assert.equal(errs.length, 1);
  assert.equal(errs[0].type, ErrorType.EXTRA_CELL);
});

/* ── TC-11..12  degenerate submissions ────────────────────────────────── */
test('TC-11 an empty submission reports every cell missing', () => {
  const r = compareCells(align([], encodeWord('cat')));
  assert.equal(r.length, 3);
  assert.ok(r.every((x) => x.type === ErrorType.MISSING_CELL));
});

test('TC-12 an entirely different word does not crash the aligner', () => {
  const r = mark('zebra', 'cat');
  assert.ok(r.length >= 5);
  assert.ok(r.some((x) => x.type !== ErrorType.CORRECT));
});

/* ── TC-13  word-level distance ───────────────────────────────────────── */
test('TC-13 edit distance separates a near miss from a different word', () => {
  assert.equal(editDistance('braillf', 'braille'), 1);
  assert.equal(editDistance('git', 'gift'), 1);
  assert.ok(editDistance('zebra', 'cat') >= 4);
});

/* ── TC-14  feedback names the dots, not just the verdict ─────────────── */
test('TC-14 learner feedback states the character and the dots to change', () => {
  const wrong = mark('braillf', 'braille').find((x) => x.type !== ErrorType.CORRECT);
  const msg = learner(wrong, wrong.index);
  assert.match(msg, /Cell 7/);
  assert.match(msg, /"f"/);
  assert.match(msg, /"e"/);
  assert.match(msg, /dots 2 and 4/);   // must be removed
  assert.match(msg, /dot 5/);          // and this one added
});

test('TC-15 caregiver feedback carries no Braille terminology', () => {
  const wrong = mark('braillf', 'braille').find((x) => x.type !== ErrorType.CORRECT);
  const msg = caregiver(wrong, 'braille', 'braillf');
  assert.match(msg, /braille/);
  assert.doesNotMatch(msg, /\bcell\b/i);
  assert.doesNotMatch(msg, /matrix|Hamming|pattern/i);
});

/* ── TC-16  round trip through print ──────────────────────────────────── */
test('TC-16 cells decode back to the printed word for the caregiver view', () => {
  assert.equal(decodeCells(encodeWord('braille')), 'braille');
  assert.equal(decodeCells(encodeWord('gift')), 'gift');
});
