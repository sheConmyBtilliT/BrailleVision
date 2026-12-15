/**
 * Recognition gateway (Section 3.1.3).
 *
 * This is the ONLY file that knows how to reach Tan Jun Yew's recognition
 * service. Everything above it works in terms of cells and confidences, so a
 * change on his side is absorbed here rather than spreading through the
 * marking code. That containment is what made the eventual live integration a
 * change of configuration rather than a rewrite.
 *
 * REQUIREMENTS SERVED
 *   FR 4.2  Every cell returned carries its recognition confidence, which the
 *           confidence policy then uses to decide whether it may be marked.
 *   FR 4.3  A photograph the service reports as unusable produces a retake
 *           prompt rather than a page full of invented mistakes.
 *
 * This is the ONLY module that talks to the BrailleVision Computer Vision
 * Module. Everything downstream depends on the shape defined here and not on
 * the recognition implementation, which satisfies the maintainability
 * requirement in Section 3.2.2 and lets the whole learning platform be built
 * and tested before the partner module is callable.
 *
 * The contract, as agreed in Table 3.1:
 *
 *   {
 *     translated_text: "braillf",
 *     confidence:      [0.97, 0.96, 0.99, 0.93, 0.95, 0.94, 0.61],
 *     braille_matrix:  [["110000","111010", ...]]      // word -> cells
 *   }
 *
 * confidence is 0..1, one value per cell, flattened in reading order.
 */

import { encodeWord, characterFor } from '../engine/braille.js';
import { adaptRecognitionResponse, groupIntoWords } from './adapter.js';

export const DEFAULT_THRESHOLD = 0.80;

/** Normalise whatever the recognition service returns into one internal shape. */
export function normalise(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Recognition returned no payload');

  const text = raw.translated_text ?? raw.translatedText ?? '';
  const matrix = raw.braille_matrix ?? raw.brailleMatrix ?? [];
  let conf = raw.confidence ?? raw.confidences ?? [];

  // Accept 0-100 as well as 0-1; the partner module has not fixed this yet.
  if (conf.some((c) => c > 1)) conf = conf.map((c) => c / 100);

  const cells = [];
  matrix.forEach((word, wordIndex) => {
    word.forEach((pattern, position) => {
      if (!/^[01]{6}$/.test(pattern)) {
        throw new Error(`Cell ${wordIndex}.${position} is not a 6-bit pattern: "${pattern}"`);
      }
      cells.push({ wordIndex, position, pattern, confidence: conf[cells.length] ?? 1 });
    });
  });

  return {
    text,
    cells,
    overallConfidence: cells.length
      ? cells.reduce((s, c) => s + c.confidence, 0) / cells.length
      : 0,
  };
}

/** Cells the marker must not score, because the camera was unsure. */
export function lowConfidenceCells(result, threshold = DEFAULT_THRESHOLD) {
  return result.cells.filter((c) => c.confidence < threshold);
}

/**
 * The confidence gate (Section 3.1.4). A submission that fails this is
 * returned for a retake and NO attempt record is written, so a misread cell
 * can never enter the learning record as a learner mistake.
 */
export function gate(result, threshold = DEFAULT_THRESHOLD) {
  const low = lowConfidenceCells(result, threshold);
  return {
    accepted: low.length === 0,
    lowConfidence: low,
    threshold,
    reason: low.length
      ? `${low.length} cell${low.length === 1 ? '' : 's'} read below the `
        + `${Math.round(threshold * 100)}% confidence threshold.`
      : null,
  };
}

/* ── Stub implementation ────────────────────────────────────────────────
 * Used until the partner module is callable. Set RECOGNITION_MODE=live and
 * RECOGNITION_URL to switch over; nothing else in the codebase changes.
 */

/** Build a stub payload from a word, optionally corrupting it. */
export function stubPayload(word, { substitute, drop, confidenceOverrides } = {}) {
  let text = word;
  if (substitute) {
    const [at, ch] = substitute;              // e.g. [6, 'f'] -> braille -> braillf
    text = word.slice(0, at) + ch + word.slice(at + 1);
  }
  if (typeof drop === 'number') {
    text = text.slice(0, drop) + text.slice(drop + 1);
  }
  const cells = encodeWord(text);
  const confidence = cells.map((_, i) => confidenceOverrides?.[i] ?? 0.93 + (i % 5) * 0.012);
  return {
    translated_text: text,
    confidence,
    braille_matrix: [cells],
  };
}

export class RecognitionGateway {
  constructor({ mode = process.env.RECOGNITION_MODE ?? 'stub',
                url = process.env.RECOGNITION_URL,
                threshold = Number(process.env.CONFIDENCE_THRESHOLD ?? DEFAULT_THRESHOLD),
                fixtures = {},
                replayDir = process.env.RECOGNITION_REPLAY_DIR } = {}) {
    this.mode = mode;
    this.url = url;
    this.threshold = threshold;
    this.fixtures = fixtures;
    this.replayDir = replayDir;
  }

  /**
   * @param {object} input  { imagePath, expectedWord }  expectedWord is used
   *                        only by the stub, to synthesise a plausible read.
   */
  async recognise(input) {
    const raw = this.mode === 'live'
      ? await this.#callLive(input)
      : this.#callStub(input);
    return normalise(raw);
  }

  #callStub({ expectedWord = 'braille', scenario }) {
    if (scenario && this.fixtures[scenario]) return this.fixtures[scenario];
    switch (scenario) {
      case 'perfect':
        return stubPayload(expectedWord);
      case 'substitution':            // the report's worked example
        return stubPayload(expectedWord, { substitute: [expectedWord.length - 1, 'f'] });
      case 'omission':
        return stubPayload(expectedWord, { drop: 2 });
      case 'low_confidence':
        return stubPayload(expectedWord, { confidenceOverrides: { 2: 0.61 } });
      default:
        return stubPayload(expectedWord);
    }
  }


  /**
   * The shape the marker and the confidence policy consume, in both modes.
   *
   * recognise() above returns the older normalised shape and is kept because
   * the gateway tests assert on it. This method is the one the submission flow
   * uses, and it is where the partner module's real response format is handled:
   * his service returns each cell as an array of six integers and reports
   * quality failures as a status other than "success", neither of which
   * normalise() understands. Routing both modes through the same adapted shape
   * means switching RECOGNITION_MODE changes nothing downstream.
   */
  async recogniseForMarking(input) {
    if (this.mode === 'live') {
      return adaptRecognitionResponse(await this.#callLive(input));
    }
    return adaptStub(this.#callStub(input));
  }

  /**
   * Call the partner recognition service.
   *
   * The contract is his, and it is a multipart file upload rather than a JSON
   * body: POST /api/v1/recognize with the photograph in a field named "image".
   * An earlier version of this method guessed at a JSON endpoint called
   * /recognise, which was wrong in the path, the spelling and the content
   * type — it had never been run against the real service.
   *
   * The image is streamed from disk rather than read into a string, because
   * a photograph of a Braille sheet is a few megabytes and the service
   * accepts up to twenty.
   */
  async #callLive({ imagePath }) {
    if (!this.url) throw new Error('RECOGNITION_URL is not set but mode is "live"');
    if (!imagePath) throw new Error('No image was supplied for a live recognition call.');

    const { openAsBlob } = await import('node:fs');
    const path = await import('node:path');

    let blob;
    try {
      blob = await openAsBlob(imagePath);
    } catch (err) {
      /* Say where it actually looked. A relative path means something
         different to this process than to whoever supplied it, and naming
         only the relative form sends people hunting in the wrong folder. */
      const { resolve } = await import('node:path');
      throw new Error(
        `Cannot read the submitted image at ${imagePath} `
        + `(looked in ${resolve(imagePath)}): ${err.message}`
      );
    }

    const form = new FormData();
    form.append('image', blob, path.basename(imagePath));

    const res = await fetch(`${this.url}/api/v1/recognize`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(this.timeoutMs ?? 30000),
    });

    /* A 4xx from his service carries a readable reason in the body; surfacing
       it beats reporting a bare status code to the learner. */
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(
        `Recognition service returned ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`
      );
    }
    return res.json();
  }

  /**
   * Recognise one whole submission, returning the cells for each expected word.
   *
   * This exists because the two modes read at different granularities, and
   * the difference is not cosmetic. The stub synthesises one word at a time
   * from the word it is told to expect. The real service is given a
   * photograph of an entire sheet and returns every cell on it at once — so
   * calling it once per word would send the same photograph three times and
   * compare all 102 cells against each single word.
   *
   * Live reads are therefore taken once and split into words by the blank
   * cells and line breaks the service reports, then matched to the answer key
   * by position. A learner who writes fewer words than the key leaves the
   * remainder empty, which the marker reports as missing rather than
   * silently passing.
   *
   * @returns { rescan, reasons, messages } when the photo must be retaken, or
   *          { rescan: false, words: Cell[][], overallConfidence, text, extraWords }
   */
  async recogniseSubmission({ expectedWords = [], scenario, imagePath, originalName }) {
    if (this.mode === 'live' || this.mode === 'replay') {
      const raw = this.mode === 'live'
        ? await this.#callLive({ imagePath })
        : await this.#callReplay({ imagePath, originalName });
      const adapted = adaptRecognitionResponse(raw);
      if (adapted.rescan) {
        return { rescan: true, reasons: adapted.reasons, messages: adapted.messages };
      }
      const read = adapted.words ?? [];
      return {
        rescan: false,
        words: expectedWords.map((_, i) => read[i] ?? []),
        extraWords: Math.max(0, read.length - expectedWords.length),
        overallConfidence: adapted.overallConfidence,
        text: adapted.text,
      };
    }

    /**
     * The simulated fault lands on one word, not on all of them.
     *
     * Applying it to every word made a three-word assignment score zero,
     * which is both unrealistic — a learner who can write "cab" can usually
     * write "dad" — and useless for showing partial credit and the per-word
     * feedback. The first word carries the fault; the rest are written
     * correctly. "perfect" is unaffected either way.
     */
    const faultAt = scenario && scenario !== 'perfect' ? 0 : -1;
    const words = expectedWords.map((expectedWord, i) =>
      adaptStub(this.#callStub({
        expectedWord,
        scenario: i === faultAt ? scenario : 'perfect',
      })).cells
    );
    const all = words.flat();
    return {
      rescan: false,
      words,
      extraWords: 0,
      overallConfidence: all.length
        ? all.reduce((sum, c) => sum + c.confidence, 0) / all.length
        : 0,
      text: words.map((w) => w.map((c) => c.character).join('')).join(' '),
    };
  }

  /**
   * Replay: answer from a response the partner service really produced.
   *
   * The recognition service needs PyTorch, torchvision, OpenCV and
   * Ultralytics — about 2.5 GB — which is a lot to install on a machine that
   * only needs to show the integration working. Replay removes that
   * requirement without faking anything: the files under calibration/replay
   * are verbatim responses captured from his service running against his own
   * photographs, and they travel the same adapter, the same confidence
   * policy and the same marker as a live call.
   *
   * What it does not do is run his detector. The photograph is matched to a
   * recorded response by filename; a photograph with no recorded response is
   * refused rather than answered with somebody else's reading, because
   * quietly returning the wrong sheet's cells would make the marking a lie.
   *
   * This is a demonstration and development aid. It is never a substitute
   * for the live service in an evaluation of recognition accuracy.
   */
  async #callReplay({ imagePath, originalName }) {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');

    /* fileURLToPath, not new URL(...).pathname.
     *
     * On Windows the pathname of a file URL is "/C:/FYP/..." — with a leading
     * slash — which is not a path Windows can open, and the failure reads as
     * "no recorded responses found at \C:\FYP\..." rather than as a bug.
     * On Linux the two happen to agree, which is why this survived testing. */
    const dir = this.replayDir
      ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..',
                   'calibration', 'replay');

    const name = path.basename(originalName ?? imagePath ?? '', path.extname(originalName ?? imagePath ?? ''));
    if (!name) throw new Error('Replay mode needs a photograph to match against.');

    let files;
    try {
      files = await fs.readdir(dir);
    } catch {
      throw new Error(`No recorded recognition responses found at ${dir}.`);
    }

    const match = files.find(
      (f) => f.toLowerCase() === `${name.toLowerCase()}.json`
    );
    if (!match) {
      const available = files.filter((f) => f.endsWith('.json'))
        .map((f) => f.replace(/\.json$/, '')).join(', ');
      throw new Error(
        `No recorded reading for "${name}". Recorded sheets: ${available || 'none'}. ` +
        `Use one of those photographs, or switch RECOGNITION_MODE to live.`
      );
    }

    return JSON.parse(await fs.readFile(path.join(dir, match), 'utf8'));
  }

  /** Is the partner service reachable? Used by the health endpoint. */
  async ping() {
    if (this.mode !== 'live') return { reachable: true, mode: this.mode };
    try {
      const res = await fetch(`${this.url}/health`, { signal: AbortSignal.timeout(5000) });
      return { reachable: res.ok, mode: 'live', url: this.url };
    } catch (err) {
      return { reachable: false, mode: 'live', url: this.url, error: err.message };
    }
  }
}

/**
 * Turn a stub payload into the same shape the adapter produces for the live
 * service, so the submission flow cannot tell the two apart.
 */
export function adaptStub(raw) {
  const patterns = (raw.braille_matrix ?? []).flat();
  const conf = raw.confidence ?? [];
  const cells = patterns.map((pattern, i) => ({
    index: i,
    pattern,
    confidence: conf[i] ?? 1,
    line: 1,
    column: i + 1,
    character: characterFor(pattern) ?? '?',
  }));
  return {
    rescan: false,
    text: raw.translated_text ?? '',
    cells,
    words: groupIntoWords(cells),
    overallConfidence: cells.length
      ? cells.reduce((s, c) => s + c.confidence, 0) / cells.length
      : 0,
    raw,
  };
}
