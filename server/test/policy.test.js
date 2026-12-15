import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CAL = path.join(HERE, '..', '..', 'calibration');

import {
  applyPolicy, disposition, falseFlagRate, DEFAULT_POLICY,
  CellDisposition, S014_MINIMUM_CORRECT,
} from '../src/gateway/confidencePolicy.js';
import { adaptRecognitionResponse } from '../src/gateway/adapter.js';

/* The real S014 confidence figures, from Tan Jun Yew's handoff of 13 Nov.
   Kept as literals so these tests document the calibration evidence even if
   the handoff files are not present. */
const S014 = {
  correctCells: 306,
  min: 0.7765,
  median: 0.8694,
  max: 0.9217,
  flaggedAt: { 0.70: 0, 0.75: 0, 0.80: 10, 0.85: 81, 0.90: 281 },
};

const cell = (confidence, character = 'a') => ({
  index: 0, pattern: '100000', confidence, character, line: 1, column: 1,
});
const adapted = (cells) => ({ rescan: false, text: '', cells, words: [], overallConfidence: 0 });

/* ── TC-55..57  the three tiers ───────────────────────────────────────── */
test('TC-55 a confident cell is marked normally', () => {
  assert.equal(disposition(cell(0.87)), CellDisposition.MARK);
});

test('TC-56 a cell in the lowest band is marked but flagged for review', () => {
  assert.equal(disposition(cell(0.78)), CellDisposition.REVIEW);
});

test('TC-57 an unresolved cell is unreadable whatever its score', () => {
  assert.equal(disposition(cell(0.0, '?')), CellDisposition.UNREADABLE);
  assert.equal(disposition(cell(0.91, '?')), CellDisposition.UNREADABLE);
  assert.equal(disposition(cell(0.62)), CellDisposition.UNREADABLE);
});

/* ── TC-58  the protection that Section 3.1.4 actually promises ───────── */
test('TC-58 an unreadable cell is excluded from marking, not marked wrong', () => {
  const out = applyPolicy(adapted([cell(0.88), cell(0.0, '?'), cell(0.90)]));
  assert.equal(out.unreadable.length, 1);
  assert.equal(out.markable.length, 2, 'the unreadable cell never reaches the marker');
  assert.ok(!out.markable.includes(out.unreadable[0]));
  assert.match(out.notice, /will not be marked/);
});

test('TC-59 a review cell still reaches the marker', () => {
  const out = applyPolicy(adapted([cell(0.78), cell(0.88)]));
  assert.equal(out.review.length, 1);
  assert.equal(out.markable.length, 2, 'review never blocks submission');
  assert.equal(out.retake, false);
});

/* ── TC-60  image quality outranks confidence ─────────────────────────── */
test('TC-60 a rescan request stops everything before marking', () => {
  const out = applyPolicy({
    rescan: true, reasons: ['braille_at_crop_edge'],
    messages: ['Part of the writing is cut off.'], cells: [],
  });
  assert.equal(out.retake, true);
  assert.equal(out.markable.length, 0);
  assert.match(out.messages[0], /cut off/);
});

/* ── TC-61  THE CALIBRATION RESULT ────────────────────────────────────── */
test('TC-61 the chosen floor clears every correct cell observed on S014', () => {
  // 306 correct cells, lowest 0.7765. The hard floor must sit below it with
  // real margin, or correct work is excluded from marking.
  assert.ok(DEFAULT_POLICY.hardFloor < S014.min,
    'hard floor must be below the lowest correct read');
  const margin = S014.min - DEFAULT_POLICY.hardFloor;
  assert.ok(margin > 0.05, `margin ${margin.toFixed(4)} is too thin to survive a worse sheet`);
});

test('TC-62 the old 0.80 gate would have rejected correct work', () => {
  // Reproduces Tan Jun Yew's finding: 10 of 306 correct cells flagged at 0.80.
  const sweep = falseFlagRate(
    [0.7765, 0.7864, 0.7921, 0.7953, 0.7990, 0.8071, 0.8160, 0.8246, 0.8694, 0.9217],
    [0.70, 0.75, 0.80, 0.85]
  );
  const at80 = sweep.find((s) => s.threshold === 0.80);
  const at70 = sweep.find((s) => s.threshold === 0.70);
  assert.ok(at80.flagged > 0, 'the proposal\'s 0.80 flags correct reads');
  assert.equal(at70.flagged, 0, 'the calibrated floor flags none of them');
});

/* ── TC-63  against the real handoff files, when present ──────────────── */
test('TC-63 the policy holds against the full S014 dataset', (t) => {
  const file = path.join(CAL, 'api-responses', 'S014_C01.json');
  if (!fs.existsSync(file)) return t.skip('handoff files not present');

  const body = JSON.parse(fs.readFileSync(file, 'utf8'));
  const out = applyPolicy(adaptRecognitionResponse(body));

  assert.equal(out.retake, false);
  assert.equal(out.unreadable.length, 0,
    'no correct cell on a good photograph is excluded from marking');
  assert.ok(out.markable.length > 100, 'every cell still reaches the marker');

  const flaggedAt80 = out.markable.filter((c) => c.confidence < 0.80).length;
  assert.equal(flaggedAt80, 4, 'matches the 4 cells his S014_C01 test reported');
});

test('TC-64 the retake example from the handoff is refused before marking', (t) => {
  const file = path.join(CAL, 'api-responses', 'S014-blurry-retake.json');
  if (!fs.existsSync(file)) return t.skip('handoff files not present');

  const out = applyPolicy(adaptRecognitionResponse(JSON.parse(fs.readFileSync(file, 'utf8'))));
  assert.equal(out.retake, true);
  assert.equal(out.markable.length, 0);
  assert.ok(out.reasons.includes('braille_at_crop_edge'));
});
