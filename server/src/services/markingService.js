/**
 * Marking a submission against an answer key (Section 3.1.5).
 *
 * REQUIREMENTS SERVED
 *   FR 4.1   Drives the comparison of a whole submission, word by word.
 *   FR 4.8   mistakeRows() records every classified mistake against the
 *            character concerned. The expected letter is carried through from
 *            the answer key rather than re-derived from the dot pattern,
 *            because ten of the forty-four characters are ambiguous by
 *            pattern alone: digits 1 to 0 share their patterns with letters
 *            a to j. Re-deriving it credited mastery to the wrong unit
 *            (see TC-116 to TC-119).
 *   FR 4.9   drillCharacters() builds a drill from the characters a learner
 *            actually keeps getting wrong.
 *   FR 4.10  scheduleNext() spaces those drills at widening intervals using
 *            SM-2, so a mastered character stops consuming practice time
 *            while a failed one returns tomorrow.
 *
 * The pipeline, per word:
 *
 *   align()        Needleman-Wunsch, so an omitted or inserted cell shifts the
 *                  rest of the word into place instead of marking every
 *                  following cell wrong.
 *   compareCells() classifies each aligned pair into one of the error types.
 *   feedback       turns each classification into a learner sentence and a
 *                  caregiver sentence.
 *
 * Everything here is pure. The marking of a word depends only on the cells
 * submitted and the cells expected, never on the database, the clock, or who
 * is logged in — which is what makes the accuracy of the marker measurable
 * independently of the recognition module.
 */

import { align } from '../engine/align.js';
import { compareCells, isError, ErrorType } from '../engine/compare.js';
import { learner, caregiver, suggestion } from '../engine/feedback.js';
import { decodeCells } from '../engine/braille.js';

/**
 * Mark one word.
 *
 * A word scores only if every cell is correct. Partial credit within a word
 * was considered and rejected: a Braille word with one wrong letter is a
 * different word, and telling a learner they scored "most of" a word teaches
 * the wrong lesson. The detailed feedback carries the nuance instead.
 */
export function markWord({ expectedWord, expectedCells, submittedCells }) {
  const pairs = align(submittedCells ?? [], expectedCells);
  const results = compareCells(pairs);
  const errors = results.filter(isError);
  const writtenWord = decodeCells(submittedCells ?? []);

  /**
   * Which letter each cell of the key belongs to.
   *
   * A dot pattern alone cannot identify a character: in Grade 1 Braille the
   * digits 1 to 0 are the same cells as the letters a to j, distinguished only
   * by a preceding number indicator. Looking a cell up by its pattern
   * therefore matched whichever of the pair happened to be stored last, and
   * credited the wrong unit. The key's own letters resolve it.
   *
   * The mapping holds when the key has one cell per letter, which is the case
   * for the lowercase words this module marks. Where it does not — a word
   * carrying an indicator cell — the letter is left null and the caller falls
   * back to the pattern rather than guessing.
   */
  const oneCellPerLetter = expectedCells.length === expectedWord.length;

  return {
    expectedWord,
    writtenWord,
    correct: errors.length === 0,
    cells: results.map((r, i) => {
      const keyIndex = pairs[i]?.ki;
      return {
        position: i,
        type: r.type,
        expected: r.expected,
        expectedLetter:
          oneCellPerLetter && keyIndex !== null && keyIndex !== undefined
            ? expectedWord[keyIndex] ?? null
            : null,
        submitted: r.submitted,
        added: r.added ?? [],
        omitted: r.omitted ?? [],
        learnerMessage: learner(r, i),
        caregiverMessage: caregiver(r, expectedWord, writtenWord),
      };
    }),
    errors: errors.length,
    suggestion: suggestion(results, expectedWord),
  };
}

/**
 * Mark a whole submission.
 *
 * `words` is the answer key in order. `submittedByIndex` maps a word index to
 * the cells recognised for it. A word with no cells at all is marked as
 * missing rather than skipped, so a learner who stops halfway does not quietly
 * score 100% on what they did finish.
 */
export function markSubmission(words, submittedByIndex, unreadIndexes = new Set()) {
  const marked = words.map((w, index) => {
    const expectedWord = w.word_text ?? w.expectedWord;

    /**
     * A word the camera could not read is not a word the learner got wrong.
     *
     * Before this, a cell below the confidence floor was removed from the
     * sequence and the remaining cells were marked as they stood. The gap
     * then looked exactly like an omission: "bank" photographed with the "b"
     * at 0.694 confidence was marked as "ank", a missing cell, and the word
     * was counted wrong. The learner lost a mark because of the photograph.
     *
     * Such a word is now set aside instead. It is neither correct nor
     * incorrect, it is excluded from the score and from the total, and the
     * submission is held for the teacher to confirm. Excluding it from the
     * total matters: scoring 5 out of 5 with one word unread is honest,
     * whereas 5 out of 6 silently charges the learner for a camera failure.
     */
    if (unreadIndexes.has(index)) {
      return {
        expectedWord,
        writtenWord: null,
        correct: false,
        unread: true,
        cells: [],
        learnerMessage: `"${expectedWord}" could not be read clearly enough to mark. `
          + 'It has not been counted against you. Your teacher will check it.',
      };
    }

    return markWord({
      expectedWord,
      expectedCells: w.cells ?? w.expectedCells,
      submittedCells: submittedByIndex.get(index) ?? [],
    });
  });

  const markable = marked.filter((w) => !w.unread);
  const scoreAwarded = markable.filter((w) => w.correct).length;
  return {
    scoreAwarded,
    /* The denominator is what was actually marked. Every percentage in the
       analytics divides by this, so an unread word must not inflate it. */
    totalWords: markable.length,
    wordsUnread: marked.length - markable.length,
    wordsAsked: marked.length,
    percent: markable.length ? Math.round((scoreAwarded / markable.length) * 100) : 0,
    words: marked,
  };
}

/**
 * The mistake rows to store for one marked submission.
 *
 * Only genuine errors are stored. Correct cells are not written, because the
 * table exists to drive drills and the caregiver report, and a row per correct
 * cell would be several thousand rows per class per week for no benefit.
 */
export function mistakeRows(marked) {
  const rows = [];
  marked.words.forEach((word, wordIndex) => {
    word.cells.forEach((cell) => {
      if (cell.type === ErrorType.CORRECT) return;
      rows.push({
        wordIndex,
        cellPosition: cell.position,
        errorType: cell.type,
        /* Stored alongside the pattern because a pattern alone cannot name a
           character — a to j share their cells with the digits 1 to 0. */
        expectedLetter: cell.expectedLetter ?? null,
        expectedPattern: cell.expected,
        writtenPattern: cell.submitted,
        explanation: cell.learnerMessage,
      });
    });
  });
  return rows;
}

/**
 * Which characters a learner should drill next.
 *
 * Ordered by how often each was got wrong, so the drill is spent on the
 * character causing the most trouble rather than on whichever happened to come
 * last. Ties break alphabetically, so the order is stable and a test can
 * assert on it.
 */
export function drillCharacters(marked, limit = 5) {
  const counts = new Map();
  for (const word of marked.words) {
    for (const cell of word.cells) {
      if (cell.type === ErrorType.CORRECT || !cell.expected) continue;
      /* Keyed by letter where it is known, because a pattern is ambiguous
         between a letter and a digit. */
      const key = cell.expectedLetter ?? cell.expected;
      const entry = counts.get(key) ?? { times: 0, letter: cell.expectedLetter, pattern: cell.expected };
      entry.times++;
      counts.set(key, entry);
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.times - a.times || String(a.letter ?? a.pattern).localeCompare(String(b.letter ?? b.pattern)))
    .slice(0, limit);
}

/**
 * SM-2 scheduling (Section 3.1.7).
 *
 * `quality` is 0-5 as in the original algorithm. Below 3 the item is treated
 * as forgotten: the repetition count resets and the item comes back tomorrow.
 * The ease factor is floored at 1.3, which is the standard floor — without it,
 * a repeatedly failed item drives the interval toward zero and the learner
 * sees the same character every session forever.
 */
export const MIN_EASE = 1.3;

export function scheduleNext({ repetition = 0, intervalDays = 1, easeFactor = 2.5 }, quality) {
  const q = Math.max(0, Math.min(5, quality));

  let ease = easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  if (ease < MIN_EASE) ease = MIN_EASE;

  if (q < 3) {
    return { repetition: 0, intervalDays: 1, easeFactor: ease };
  }

  const nextRepetition = repetition + 1;
  const nextInterval =
    nextRepetition === 1 ? 1
    : nextRepetition === 2 ? 6
    : Math.round(intervalDays * ease);

  return {
    repetition: nextRepetition,
    intervalDays: nextInterval,
    easeFactor: Math.round(ease * 100) / 100,
  };
}

/** The date an interval lands on, as YYYY-MM-DD. */
export function dueDate(intervalDays, from = new Date()) {
  const d = new Date(from);
  d.setDate(d.getDate() + intervalDays);
  return d.toISOString().slice(0, 10);
}
