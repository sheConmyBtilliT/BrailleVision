import { test } from 'node:test';
import assert from 'node:assert/strict';

import { encodeWord, dotsToPattern, DOTS } from '../src/engine/braille.js';
import { align } from '../src/engine/align.js';
import { compareCells, ErrorType } from '../src/engine/compare.js';
import { gate } from '../src/gateway/recognition.js';
import {
  adaptRecognitionResponse, groupIntoWords, patternToString, wordPatterns,
} from '../src/gateway/adapter.js';

/**
 * Build a response in the EXACT shape Tan Jun Yew's FastAPI service returns,
 * so these tests fail the day his contract changes.
 *   braille_matrix : flat array of int[6], word spaces as all-zero cells
 *   confidence     : parallel flat array, 0..1
 *   braille_cells  : per-cell line / column / character
 */
function serviceResponse(lines, { confidenceAt = {} } = {}) {
  const matrix = [], confidence = [], braille_cells = [];
  lines.forEach((line, li) => {
    const text = line;
    [...text].forEach((ch, ci) => {
      const pattern = ch === ' ' ? '000000' : dotsToPattern(DOTS[ch]);
      const bits = [...pattern].map(Number);
      const idx = matrix.length;
      matrix.push(bits);
      confidence.push(confidenceAt[idx] ?? 0.94);
      braille_cells.push({
        line: li + 1, column: ci + 1, character: ch, pattern: bits,
        matrix: [[bits[0], bits[3]], [bits[1], bits[4]], [bits[2], bits[5]]],
        confidence: confidenceAt[idx] ?? 0.94,
      });
    });
  });
  return {
    status: 'success',
    translated_text: lines.join('\n'),
    detected_dots: [],
    braille_cells,
    braille_matrix: matrix,
    confidence,
    quality_status: 'suitable',
    quality_reasons: [],
    rescan_required: false,
    message: 'Recognised.',
    processing_time_ms: 219.0,
  };
}

const S014 = [
  'five ducks swim by the bank',
  'we pack lunch for the trip',
];

/* ── TC-24  the contract conversion ───────────────────────────────────── */
test('TC-24 his int-array patterns convert to this project\'s CHAR(6) strings', () => {
  assert.equal(patternToString([1, 1, 0, 1, 0, 0]), '110100');   // letter f
  assert.equal(patternToString([1, 0, 0, 0, 1, 0]), '100010');   // letter e
  assert.throws(() => patternToString([1, 0, 1]), /malformed cell/);
  assert.throws(() => patternToString('110100'), /malformed cell/);
});

test('TC-25 dot order agrees between the two modules', () => {
  // His pattern index 0..5 is dot 1..6, from the Unicode codepoint.
  // If this ever drifts, every mark the system produces becomes wrong.
  const body = serviceResponse(['f']);
  const adapted = adaptRecognitionResponse(body);
  assert.equal(adapted.cells[0].pattern, dotsToPattern(DOTS.f));
});

/* ── TC-26  flat page -> words ────────────────────────────────────────── */
test('TC-26 a flat multi-line read is grouped into words on spaces and lines', () => {
  const adapted = adaptRecognitionResponse(serviceResponse(S014));
  const asText = adapted.words.map((w) => w.map((c) => c.character).join(''));
  assert.deepEqual(asText, [
    'five', 'ducks', 'swim', 'by', 'the', 'bank',
    'we', 'pack', 'lunch', 'for', 'the', 'trip',
  ]);
  assert.equal(adapted.text.split('\n').length, 2, 'line breaks survive');
});

test('TC-27 a word does not run across a line break', () => {
  const adapted = adaptRecognitionResponse(serviceResponse(['bank', 'we']));
  assert.deepEqual(
    adapted.words.map((w) => w.map((c) => c.character).join('')),
    ['bank', 'we']
  );
});

/* ── TC-28  end to end: his output marked by this project's engine ────── */
test('TC-28 a word from his service is marked against the answer key', () => {
  const adapted = adaptRecognitionResponse(serviceResponse(['five ducks']));
  const submitted = wordPatterns(adapted, 1);              // "ducks"
  const expected = encodeWord('ducks');
  const results = compareCells(align(submitted.patterns, expected));
  assert.ok(results.every((r) => r.type === ErrorType.CORRECT));
  assert.equal(results.length, 5);
});

test('TC-29 a misread word from his service is classified, not silently passed', () => {
  const adapted = adaptRecognitionResponse(serviceResponse(['bank']));
  const submitted = wordPatterns(adapted, 0);
  const results = compareCells(align(submitted.patterns, encodeWord('bang')));
  const wrong = results.filter((r) => r.type !== ErrorType.CORRECT);
  assert.equal(wrong.length, 1);
  assert.equal(wrong[0].wrote, 'k');
  assert.equal(wrong[0].want, 'g');
});

/* ── TC-30  his pre-recognition quality gate ──────────────────────────── */
test('TC-30 a rescan response is surfaced with a learner-readable reason', () => {
  const adapted = adaptRecognitionResponse({
    status: 'rescan',
    rescan_required: true,
    quality_status: 'unsuitable',
    quality_reasons: ['braille_at_crop_edge'],
    message: 'Take another photo of the raised side.',
    translated_text: '', braille_matrix: [], confidence: [], braille_cells: [],
  });
  assert.equal(adapted.rescan, true);
  assert.match(adapted.messages[0], /cut off/);
});

/* ── TC-31  mismatched arrays are caught, not marked ──────────────────── */
test('TC-31 a confidence array of the wrong length is rejected', () => {
  const body = serviceResponse(['cat']);
  body.confidence.pop();
  assert.throws(() => adaptRecognitionResponse(body), /3 cells but 2 confidence/);
});

/* ── TC-32  THE CALIBRATION FINDING ───────────────────────────────────── */
test('TC-32 a 0.80 threshold rejects cells his service read correctly', () => {
  // His S014 test: every cell correct, yet 1-5 cells per photo scored below
  // 0.80. Reproduced here with his reported figures.
  const body = serviceResponse(['five ducks swim'], {
    confidenceAt: { 0: 0.72, 7: 0.76, 11: 0.69 },   // correct reads, low scores
  });
  const adapted = adaptRecognitionResponse(body);
  const cells = adapted.cells.map((c) => ({ ...c, confidence: c.confidence }));

  const atPoint80 = cells.filter((c) => c.confidence < 0.80);
  assert.equal(atPoint80.length, 3, 'three correct cells would be sent back');

  const atPoint60 = cells.filter((c) => c.confidence < 0.60);
  assert.equal(atPoint60.length, 0, 'a calibrated threshold accepts all of them');
});

test('TC-33 the gate honours a recalibrated threshold', async () => {
  const adapted = adaptRecognitionResponse(
    serviceResponse(['cat'], { confidenceAt: { 1: 0.72 } })
  );
  assert.equal(gate(adapted, 0.80).accepted, false);
  assert.equal(gate(adapted, 0.60).accepted, true);
});
