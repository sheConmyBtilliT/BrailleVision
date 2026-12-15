/**
 * Needleman-Wunsch global alignment over Braille cell sequences.
 *
 * Why alignment is needed at all (Section 3.1.5): if a learner omits one cell
 * mid-word, a naive position-by-position comparison reports every subsequent
 * cell as wrong. Aligning first means an omission is reported as one missing
 * cell, which is both the truthful diagnosis and the useful one.
 *
 * Scoring is dot-aware: two cells that differ by a single dot score better
 * than two unrelated cells, so the aligner prefers pairing a near-miss over
 * opening a gap. That is what keeps "braillf" aligned against "braille"
 * cell-for-cell instead of being torn apart into insertions and deletions.
 *
 * REQUIREMENTS SERVED
 *   FR 4.1  Compares the submitted Braille matrix against the stored answer
 *           key. This file performs the matching; compare.js then judges each
 *           matched pair.
 *   FR 4.5  The alignment is what gives every difference a position, because
 *           each pair it returns carries the index of the cell in the
 *           submission and the index of the cell in the key.
 */

const GAP = -4;

/** Similarity of two 6-bit cells: +3 identical, scaled down by dot distance. */
export function cellScore(a, b) {
  if (a === b) return 3;
  let diff = 0;
  for (let i = 0; i < 6; i++) if (a[i] !== b[i]) diff++;
  return 2 - diff * 2;           // 1 dot apart = 0, 2 apart = -2, 3 apart = -4
}

/**
 * Align submitted cells against the answer key.
 * Returns pairs of { submitted, expected, si, ki } where either side may be
 * null to represent a gap.
 */
export function align(submitted, expected) {
  const n = submitted.length, m = expected.length;
  const score = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  const back = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(''));

  for (let i = 1; i <= n; i++) { score[i][0] = i * GAP; back[i][0] = 'up'; }
  for (let j = 1; j <= m; j++) { score[0][j] = j * GAP; back[0][j] = 'left'; }

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const diag = score[i - 1][j - 1] + cellScore(submitted[i - 1], expected[j - 1]);
      const up   = score[i - 1][j] + GAP;     // submitted cell with no key cell
      const left = score[i][j - 1] + GAP;     // key cell with no submitted cell
      const best = Math.max(diag, up, left);
      score[i][j] = best;
      back[i][j] = best === diag ? 'diag' : best === up ? 'up' : 'left';
    }
  }

  const pairs = [];
  let i = n, j = m;
  while (i > 0 || j > 0) {
    const move = i === 0 ? 'left' : j === 0 ? 'up' : back[i][j];
    if (move === 'diag') {
      pairs.push({ submitted: submitted[i - 1], expected: expected[j - 1], si: i - 1, ki: j - 1 });
      i--; j--;
    } else if (move === 'up') {
      pairs.push({ submitted: submitted[i - 1], expected: null, si: i - 1, ki: null });
      i--;
    } else {
      pairs.push({ submitted: null, expected: expected[j - 1], si: null, ki: j - 1 });
      j--;
    }
  }
  return pairs.reverse();
}

/** Levenshtein edit distance over printed words, used at word level. */
export function editDistance(a, b) {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = cur;
  }
  return prev[n];
}
