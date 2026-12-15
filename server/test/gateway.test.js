import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RecognitionGateway, normalise, gate, stubPayload }
  from '../src/gateway/recognition.js';

const gw = new RecognitionGateway();

test('TC-17 the stub returns the agreed contract shape', async () => {
  const r = await gw.recognise({ expectedWord: 'braille', scenario: 'perfect' });
  assert.equal(r.text, 'braille');
  assert.equal(r.cells.length, 7);
  assert.ok(r.cells.every((c) => /^[01]{6}$/.test(c.pattern)));
  assert.ok(r.overallConfidence > 0.9);
});

test('TC-18 confidence given as 0-100 is normalised to 0-1', () => {
  const r = normalise({
    translated_text: 'ab',
    confidence: [97, 61],
    braille_matrix: [['100000', '110000']],
  });
  assert.equal(r.cells[0].confidence, 0.97);
  assert.equal(r.cells[1].confidence, 0.61);
});

test('TC-19 a malformed cell is rejected rather than silently marked', () => {
  assert.throws(
    () => normalise({ translated_text: 'x', confidence: [1], braille_matrix: [['12345']] }),
    /not a 6-bit pattern/
  );
});

test('TC-20 the confidence gate accepts a clean read', async () => {
  const r = await gw.recognise({ expectedWord: 'braille', scenario: 'perfect' });
  assert.equal(gate(r).accepted, true);
});

test('TC-21 the gate rejects a submission containing a low-confidence cell', async () => {
  const r = await gw.recognise({ expectedWord: 'braille', scenario: 'low_confidence' });
  const g = gate(r);
  assert.equal(g.accepted, false);
  assert.equal(g.lowConfidence.length, 1);
  assert.equal(g.lowConfidence[0].position, 2);
  assert.match(g.reason, /80% confidence threshold/);
});

test('TC-22 the threshold is configurable, not hard-coded', async () => {
  const r = await gw.recognise({ expectedWord: 'braille', scenario: 'low_confidence' });
  assert.equal(gate(r, 0.50).accepted, true,  'a lenient threshold accepts it');
  assert.equal(gate(r, 0.99).accepted, false, 'a strict threshold rejects it');
});

test('TC-23 the stub can produce each marking scenario on demand', () => {
  assert.equal(stubPayload('braille').translated_text, 'braille');
  assert.equal(stubPayload('braille', { substitute: [6, 'f'] }).translated_text, 'braillf');
  assert.equal(stubPayload('gift', { drop: 2 }).translated_text, 'git');
});
