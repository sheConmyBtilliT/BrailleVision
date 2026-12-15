/**
 * Adapter for the BrailleVision recognition service (Tan Jun Yew's module).
 *
 * His FastAPI service returns a shape close to Table 3.1 but not identical to
 * the one assumed in recognition.js. The differences, confirmed against his
 * repository at commit time:
 *
 *   field            assumed in Table 3.1        actually returned
 *   ---------------  --------------------------  ----------------------------
 *   braille_matrix   [[ "110100", ... ]]         [ [1,1,0,1,0,0], ... ]
 *                    nested by word,             FLAT across the whole page,
 *                    patterns as strings         patterns as int arrays
 *   confidence       one per cell                one per cell  (matches)
 *   word boundaries  implied by nesting          zero cells "000000"
 *   line breaks      not represented             newlines in translated_text,
 *                                                and line/column in braille_cells
 *
 * Dot order agrees: his pattern index 0..5 is dot 1..6, derived from the
 * Unicode Braille Patterns codepoint, which is the same convention this
 * project uses. So the conversion is a join, not a re-ordering.
 *
 * He also runs an image-quality gate BEFORE recognition and may return
 * status "rescan" with machine-readable reasons. That is a separate and
 * earlier check than this project's confidence gate, and both are surfaced.
 */

/** Reasons his quality gate can return, mapped to something a learner can act on. */
export const QUALITY_REASONS = {
  image_too_small:        'The photo is too small. Move closer or use a higher resolution.',
  upright_crop_required:  'Turn the page upright so the lines run left to right.',
  braille_at_crop_edge:   'Part of the writing is cut off. Fit the whole page inside the guides.',
  excessive_skew:         'The page is tilted. Lay it flat and hold the camera square to it.',
  braille_layout_unclear: 'The rows could not be made out. Flatten the page and try again.',
  no_braille_dots:        'No Braille was found in this photo.',
  low_sharpness:          'The photo is blurry. Hold steady and take it again.',
};

/** Convert one of his int-array patterns to this project's CHAR(6) string. */
export function patternToString(pattern) {
  if (!Array.isArray(pattern) || pattern.length !== 6
      || !pattern.every((b) => b === 0 || b === 1)) {
    throw new Error(`Recognition returned a malformed cell: ${JSON.stringify(pattern)}`);
  }
  return pattern.join('');
}

/**
 * Split his flat cell list into words.
 * A zero cell is a word space; a change of line also ends a word.
 */
export function groupIntoWords(cells) {
  const words = [];
  let current = [];
  let line = cells.length ? cells[0].line : 1;

  for (const cell of cells) {
    if (cell.line !== line) {
      if (current.length) words.push(current);
      current = [];
      line = cell.line;
    }
    if (cell.pattern === '000000') {
      if (current.length) words.push(current);
      current = [];
      continue;
    }
    current.push(cell);
  }
  if (current.length) words.push(current);
  return words;
}

/**
 * Convert a response from his service into this project's internal shape,
 * the one normalise() in recognition.js produces.
 *
 * Returns either
 *   { rescan: true, reasons: [...], messages: [...], raw }
 * or
 *   { rescan: false, text, cells, words, overallConfidence, raw }
 */
export function adaptRecognitionResponse(body) {
  if (!body || typeof body !== 'object') {
    throw new Error('Recognition returned no payload');
  }

  if (body.rescan_required === true || body.status === 'rescan') {
    const reasons = body.quality_reasons ?? [];
    return {
      rescan: true,
      reasons,
      messages: reasons.map((r) => QUALITY_REASONS[r] ?? body.message ?? 'Take another photo.'),
      serviceMessage: body.message ?? null,
      raw: body,
    };
  }

  if (body.status !== 'success') {
    throw new Error(body.message ?? `Recognition returned status "${body.status}"`);
  }

  const matrix = body.braille_matrix ?? [];
  const conf = body.confidence ?? [];
  const detail = body.braille_cells ?? [];

  if (matrix.length !== conf.length) {
    throw new Error(
      `Recognition returned ${matrix.length} cells but ${conf.length} confidence values.`
    );
  }

  const cells = matrix.map((pattern, i) => ({
    index: i,
    pattern: patternToString(pattern),
    confidence: conf[i],
    line: detail[i]?.line ?? 1,
    column: detail[i]?.column ?? i + 1,
    character: detail[i]?.character ?? null,
  }));

  return {
    rescan: false,
    text: body.translated_text ?? '',
    cells,
    words: groupIntoWords(cells),
    overallConfidence: cells.length
      ? cells.reduce((s, c) => s + c.confidence, 0) / cells.length
      : 0,
    processingTimeMs: body.processing_time_ms ?? null,
    raw: body,
  };
}

/**
 * Pick out the cells of one target word from a whole-page read, so a
 * multi-line page can be marked one assignment word at a time.
 */
export function wordPatterns(adapted, wordIndex) {
  const word = adapted.words[wordIndex];
  if (!word) return null;
  return {
    patterns: word.map((c) => c.pattern),
    confidences: word.map((c) => c.confidence),
    text: word.map((c) => c.character ?? '').join(''),
  };
}
