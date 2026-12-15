/**
 * Feedback generation (Section 3.1.6).
 *
 * REQUIREMENTS SERVED
 *   FR 4.6  Produces a written explanation of each incorrect cell stating the
 *           dots to add or remove.
 *   FR 4.7  The text produced here is what the client reads aloud when spoken
 *           feedback is switched on; no separate wording exists for speech,
 *           so what is heard and what is shown cannot drift apart.
 *
 * TC-15 fails the build if Braille terminology ever appears in the caregiver
 * wording. That test is the only thing keeping the caregiver view useful to
 * the adult it was written for, so do not relax it.
 *
 * Two voices are produced from the same classified result:
 *
 *   learner()   dot-level and corrective — names the cell, the character
 *               written, the character expected, and the exact dots to add or
 *               remove. This is "elaborated feedback" in Shute's sense rather
 *               than verification alone.
 *
 *   caregiver() plain language with the Braille terminology removed, so an
 *               adult who cannot read Braille can still supervise practice.
 *
 * Neither voice uses colour or position as its only carrier of meaning, so the
 * same strings serve the screen, the screen reader and the printed view.
 */

import { ErrorType } from './compare.js';
import { describeDots } from './braille.js';

const list = (nums) =>
  nums.length === 1 ? `dot ${nums[0]}`
  : `dots ${nums.slice(0, -1).join(', ')} and ${nums[nums.length - 1]}`;

/** Corrective sentence for one wrong cell, addressed to the learner. */
export function learner(result, position) {
  const at = `Cell ${position + 1}`;
  switch (result.type) {
    case ErrorType.MISSING_DOT:
      return `${at}: you wrote "${result.wrote}" but "${result.want}" was expected. `
           + `Add ${list(result.omitted)}.`;
    case ErrorType.EXTRA_DOT:
      return `${at}: you wrote "${result.wrote}" but "${result.want}" was expected. `
           + `Take out ${list(result.added)}.`;
    case ErrorType.WRONG_POSITION:
      return `${at}: you wrote "${result.wrote}" but "${result.want}" was expected. `
           + `The right number of dots, in the wrong places — move ${list(result.added)} `
           + `to ${list(result.omitted)}.`;
    case ErrorType.WRONG_CHARACTER:
      return `${at}: you wrote "${result.wrote}" but "${result.want}" was expected. `
           + `Take out ${list(result.added)} and add ${list(result.omitted)}. `
           + `"${result.want}" is ${describeDots(result.expected)}.`;
    case ErrorType.MISSING_CELL:
      return `${at}: a character is missing here. It should be `
           + `${describeDots(result.expected)}.`;
    case ErrorType.EXTRA_CELL:
      return `${at}: there is an extra character here that was not asked for.`;
    default:
      return `${at}: correct.`;
  }
}

/** The same mistake described for a parent or carer, with no Braille jargon. */
export function caregiver(result, expectedWord, writtenWord) {
  switch (result.type) {
    case ErrorType.MISSING_DOT:
      return `In "${expectedWord}" one of the raised dots was not punched, `
           + `so the letter came out as "${result.wrote}" instead of "${result.want}".`;
    case ErrorType.EXTRA_DOT:
      return `In "${expectedWord}" an extra dot was punched, `
           + `which turns "${result.want}" into "${result.wrote}".`;
    case ErrorType.WRONG_POSITION:
      return `In "${expectedWord}" the right number of dots was punched but in the `
           + `wrong places, so "${result.want}" came out as "${result.wrote}".`;
    case ErrorType.WRONG_CHARACTER:
      return `In "${expectedWord}" the letter "${result.want}" was written as `
           + `"${result.wrote}" — some dots were added and one was left out.`;
    case ErrorType.MISSING_CELL:
      return `A letter is missing from "${expectedWord}" — it was written as "${writtenWord}".`;
    case ErrorType.EXTRA_CELL:
      return `There is an extra letter in "${expectedWord}" — it was written as "${writtenWord}".`;
    default:
      return `"${expectedWord}" is correct.`;
  }
}

/** One practical suggestion the caregiver can act on this evening. */
export function suggestion(results, expectedWord) {
  const first = results.find((r) => r.type !== ErrorType.CORRECT);
  if (!first) return `Nothing to correct — "${expectedWord}" was written correctly.`;
  if (first.type === ErrorType.MISSING_CELL || first.type === ErrorType.EXTRA_CELL) {
    return `Read "${expectedWord}" aloud slowly and ask for one cell per letter, `
         + `counting the letters together before starting.`;
  }
  const want = (first.expected.match(/1/g) || []).length;
  const wrote = (first.submitted.match(/1/g) || []).length;

  /* When the counts match, the dots were in the wrong places rather than
     miscounted, and "it needs 3 dots, not 3" is nonsense. Placement is what
     needs practising, so the advice is about tracing the cell. */
  if (want === wrote) {
    return `Read the word "${expectedWord}" aloud and trace the "${first.want}" `
         + `together before punching — the right number of dots went in the wrong `
         + `places. ${describeDots(first.expected)}: left column first, then right.`;
  }

  return `Read the word "${expectedWord}" aloud and ask for the dots in the `
       + `"${first.want}" to be counted before punching — it needs ${want} `
       + `dot${want === 1 ? '' : 's'}, not ${wrote}.`;
}
