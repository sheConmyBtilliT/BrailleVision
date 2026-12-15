/**
 * Confidence policy — calibrated against the S014 handoff (Tan Jun Yew, 13 Nov).
 *
 * WHAT THE DATA SHOWED
 * 306 cell occurrences across three photographs of one sheet, every one decoded
 * correctly. Their confidence ran from 0.7765 to 0.9217, median 0.8694, sd 0.028.
 * There is no low tail: on a usable photograph the score has almost no dynamic
 * range, and not one of the 708 individual dot detections fell below 0.78 — far
 * above the detector's own 0.25 cutoff. A flat 0.80 threshold flagged 10 correct
 * cells; 0.85 flagged 81; 0.90 flagged 281.
 *
 * TWO STRUCTURAL PROBLEMS WITH USING THIS SCORE AS A GATE
 *
 * 1. It is biased against dense cells. The score is the MINIMUM confidence among
 *    the dots accepted for that cell, so a cell with more dots is a minimum over
 *    more draws and scores lower for that reason alone. Measured on S014:
 *
 *        1 dot  median 0.9017      4 dots median 0.8581
 *        2 dots median 0.8796      5 dots median 0.8441
 *        3 dots median 0.8641
 *
 *    The lowest-scoring letters are exactly the dense ones — n, p, y, v, r.
 *    A flat threshold therefore sends a learner practising "y" back to
 *    re-photograph more often than one practising "a", for no pedagogical reason.
 *
 * 2. It cannot see the error that matters most. A dot that falls below the
 *    detector's 0.25 cutoff is never accepted, so it contributes nothing to the
 *    minimum. The cell simply has fewer dots, and its score is computed over the
 *    survivors — which can only be HIGHER than before. Of the 708 single-dot
 *    losses possible on S014, 53% produce another valid letter (f -> b, v -> u,
 *    f -> i), which is decoded confidently and wrongly. The remaining 47% produce
 *    an invalid pattern, which the decoder returns as "?" with confidence 0.
 *
 * WHAT THIS MODULE DOES INSTEAD
 * Three tiers, in order of how well founded each signal is:
 *
 *   RETAKE      rescan_required from the recognition service. Driven by measured
 *               image properties (sharpness, skew, framing), tested, and the only
 *               signal here that reliably separates usable from unusable input.
 *   UNREADABLE  a cell the decoder could not resolve, or one below the hard floor.
 *               It is NOT marked against the learner and NOT written to the
 *               mistake record. This is the actual protection for Section 3.1.4.
 *   REVIEW      a cell that marked normally but scored in the lowest band. Shown
 *               to the learner for confirmation and to the teacher during review.
 *               It never blocks submission.
 *
 * The hard floor is deliberately well below anything observed on a good
 * photograph, so that when it fires, something is genuinely wrong rather than
 * merely dense. Teacher override (FR 4.11) remains the real safeguard, which is
 * what the human-in-the-loop literature in Section 2.2.7 would predict.
 */

/** Observed on S014: 306 correct cells, none below this. */
export const S014_MINIMUM_CORRECT = 0.7765;

export const DEFAULT_POLICY = {
  /** Below this a cell is treated as unreadable and excluded from marking. */
  hardFloor: 0.70,
  /** Below this a cell is marked but flagged for confirmation. */
  reviewBand: 0.80,
};

export const CellDisposition = {
  MARK:       'mark',
  REVIEW:     'review',
  UNREADABLE: 'unreadable',
};

/** Decide how one recognised cell should be treated. */
export function disposition(cell, policy = DEFAULT_POLICY) {
  // The decoder could not resolve the pattern at all.
  if (cell.character === '?' || cell.confidence === 0) return CellDisposition.UNREADABLE;
  if (cell.confidence < policy.hardFloor) return CellDisposition.UNREADABLE;
  if (cell.confidence < policy.reviewBand) return CellDisposition.REVIEW;
  return CellDisposition.MARK;
}

/**
 * Apply the policy to an adapted recognition result.
 *
 * Returns what the submission flow needs:
 *   retake      the service asked for a new photograph; nothing is marked
 *   unreadable  cells excluded from marking, so a misread cannot be recorded
 *               as a learner mistake
 *   review      cells marked normally but worth a second look
 */
export function applyPolicy(adapted, policy = DEFAULT_POLICY) {
  if (adapted.rescan) {
    return {
      retake: true,
      reasons: adapted.reasons,
      messages: adapted.messages,
      unreadable: [], review: [], markable: [],
      policy,
    };
  }

  const unreadable = [], review = [], markable = [];
  for (const cell of adapted.cells) {
    const d = disposition(cell, policy);
    if (d === CellDisposition.UNREADABLE) unreadable.push(cell);
    else {
      markable.push(cell);
      if (d === CellDisposition.REVIEW) review.push(cell);
    }
  }

  return {
    retake: false,
    unreadable,
    review,
    markable,
    policy,
    /** Shown to the learner before submitting (Section 4.1.2, screen 08). */
    notice: unreadable.length
      ? `${unreadable.length} cell${unreadable.length === 1 ? '' : 's'} could not be read clearly. `
        + `${unreadable.length === 1 ? 'It' : 'They'} will not be marked — retake the photo to include `
        + `${unreadable.length === 1 ? 'it' : 'them'}.`
      : review.length
        ? `${review.length} cell${review.length === 1 ? '' : 's'} read less clearly than the rest. `
          + `Check ${review.length === 1 ? 'it' : 'them'} before sending.`
        : null,
  };
}

/**
 * Sweep a set of known-correct confidences against candidate thresholds, so the
 * false-flag rate can be reported rather than asserted (Section 3.1.10).
 */
export function falseFlagRate(correctConfidences, thresholds) {
  return thresholds.map((t) => {
    const flagged = correctConfidences.filter((c) => c < t).length;
    return {
      threshold: t,
      flagged,
      total: correctConfidences.length,
      rate: correctConfidences.length ? flagged / correctConfidences.length : 0,
    };
  });
}
