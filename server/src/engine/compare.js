/**
 * REQUIREMENTS SERVED
 *   FR 4.4  Classifies each difference as a missing dot, an extra dot, a wrong
 *           dot position, a wrong character, a missing cell or an extra cell.
 *           The distinction between a wrong position and a wrong character is
 *           pedagogical, not cosmetic: a learner who punched the right number
 *           of dots in the wrong places needs different advice from one who
 *           punched the wrong number of dots altogether.
 *   FR 4.5  Each classified difference carries the position of the cell.
 *
 * Cell-by-cell comparison and error classification (Section 3.1.5, Table 3.2).
 *
 * NOTE ON A CORRECTION TO TABLE 3.2
 * The three dot-level rules in the report (missing dot / extra dot / wrong
 * dot position) do not cover every case. Consider the project's own worked
 * example, e written as f:
 *
 *     e = dots 1,5     f = dots 1,2,4
 *
 * f is not a superset of e (it lacks dot 5), e is not a superset of f, and the
 * dot counts differ (2 vs 3), so none of the three rules fire. The correct
 * diagnosis is that dots 2 and 4 were added AND dot 5 was left out. A fifth
 * category, WRONG_CHARACTER, is therefore needed for cells where dots are both
 * added and omitted. Chapter 3 Table 3.2 needs this row added.
 */

import { patternToDots, describeDots, characterFor } from './braille.js';

export const ErrorType = {
  CORRECT:          'correct',
  MISSING_DOT:      'missing_dot',
  EXTRA_DOT:        'extra_dot',
  WRONG_POSITION:   'wrong_dot_position',
  WRONG_CHARACTER:  'wrong_character',
  MISSING_CELL:     'missing_cell',
  EXTRA_CELL:       'extra_cell',
  MISSING_WORD:     'missing_word',
  EXTRA_WORD:       'extra_word',
  SPELLING:         'spelling_error',
};

/** Hamming distance over the six dot positions. */
export function hamming(a, b) {
  let d = 0;
  for (let i = 0; i < 6; i++) if (a[i] !== b[i]) d++;
  return d;
}

/** Dots present in `a` but not in `b`. */
function dotsOnlyIn(a, b) {
  const out = [];
  for (let i = 0; i < 6; i++) if (a[i] === '1' && b[i] === '0') out.push(i + 1);
  return out;
}

/**
 * Classify one aligned pair of cells.
 * `submitted` or `expected` may be null to signal an alignment gap.
 */
export function classifyCell(submitted, expected) {
  if (submitted === null) {
    return {
      type: ErrorType.MISSING_CELL,
      expected, submitted: null,
      added: [], omitted: patternToDots(expected),
      detail: `A cell is missing. ${describeDots(expected)} should have been punched here.`,
    };
  }
  if (expected === null) {
    return {
      type: ErrorType.EXTRA_CELL,
      expected: null, submitted,
      added: patternToDots(submitted), omitted: [],
      detail: `There is an extra cell here that the assignment did not ask for.`,
    };
  }

  const distance = hamming(submitted, expected);
  if (distance === 0) {
    return { type: ErrorType.CORRECT, submitted, expected, added: [], omitted: [], distance: 0 };
  }

  const added   = dotsOnlyIn(submitted, expected);   // punched but should not be
  const omitted = dotsOnlyIn(expected, submitted);   // should be punched but is not

  let type;
  if (added.length === 0)            type = ErrorType.MISSING_DOT;
  else if (omitted.length === 0)     type = ErrorType.EXTRA_DOT;
  else if (added.length === omitted.length) type = ErrorType.WRONG_POSITION;
  else                               type = ErrorType.WRONG_CHARACTER;

  return {
    type, submitted, expected, added, omitted, distance,
    wrote: characterFor(submitted),
    want: characterFor(expected),
  };
}

/**
 * Compare a full submitted cell sequence against an answer key.
 * Returns one result per aligned position, in reading order.
 */
export function compareCells(alignedPairs) {
  return alignedPairs.map((p, index) => ({
    index,
    ...classifyCell(p.submitted, p.expected),
  }));
}

/** True when a classification counts against the learner. */
export const isError = (r) => r.type !== ErrorType.CORRECT;
