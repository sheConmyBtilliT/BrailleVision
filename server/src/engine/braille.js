/**
 * Grade 1 (uncontracted) Unified English Braille — encoding and lookup.
 *
 * A cell is stored as a CHAR(6) bit-string. Index 0..5 maps to dot 1..6,
 * following the ISO/TR 11548-1 / Unicode Braille Patterns convention used in
 * Section 3.1.2 of the report: dots 1-2-3 run down the left column and dots
 * 4-5-6 down the right column.
 *
 *      1 o o 4
 *      2 o o 5
 *      3 o o 6
 *
 * So the letter 'f' (dots 1, 2, 4) is "110100".
 *
 * REQUIREMENTS SERVED
 *   FR 3.2  The Braille answer key is generated automatically from the words
 *           the teacher types in print (encodeWord). Generating the key rather
 *           than having it typed in Braille removes a whole class of marking
 *           error: a mistake in a hand-entered key would be marked against
 *           every learner in the class.
 *   FR 3.3  The same encoder backs the teacher's answer-key preview.
 *   FR 2.4  describeDots() produces the tactile description shown on each
 *           character page.
 *
 * This module is the single source of truth. The database seed in
 * db/seeds/generate.js is produced from it, so the table and the code can
 * never drift apart.
 */

/** Dot numbers for each Grade 1 character, as written in UEB. */
export const DOTS = {
  // Line 1: a-j use the top four dots only.
  a: '1',      b: '12',     c: '14',     d: '145',    e: '15',
  f: '124',    g: '1245',   h: '125',    i: '24',     j: '245',
  // Line 2: a-j plus dot 3.
  k: '13',     l: '123',    m: '134',    n: '1345',   o: '135',
  p: '1234',   q: '12345',  r: '1235',   s: '234',    t: '2345',
  // Line 3: a-e plus dots 3 and 6 (w is the exception — French had no w).
  u: '136',    v: '1236',   w: '2456',   x: '1346',   y: '13456', z: '1356',
};

/** Punctuation and indicators within the project scope. */
export const PUNCTUATION = {
  ',': '2',
  ';': '23',
  ':': '25',
  '.': '256',
  '!': '235',
  "'": '3',
  '-': '36',
  '?': '236',
};

/** Indicators that modify the cell that follows them. */
export const INDICATORS = {
  NUMBER: '3456',  // numeric indicator; a-j then read as 1-9, 0
  CAPITAL: '6',    // capital letter indicator
};

/** Digits are the letters a-j preceded by the numeric indicator. */
export const DIGIT_LETTER = {
  1: 'a', 2: 'b', 3: 'c', 4: 'd', 5: 'e',
  6: 'f', 7: 'g', 8: 'h', 9: 'i', 0: 'j',
};

/** Convert dot numbers ("124") to the CHAR(6) bit-string ("110100"). */
export function dotsToPattern(dots) {
  const set = new Set(String(dots).split(''));
  let out = '';
  for (let d = 1; d <= 6; d++) out += set.has(String(d)) ? '1' : '0';
  return out;
}

/** Convert a CHAR(6) bit-string back to dot numbers ("110100" -> [1,2,4]). */
export function patternToDots(pattern) {
  const out = [];
  for (let i = 0; i < 6; i++) if (pattern[i] === '1') out.push(i + 1);
  return out;
}

/** Human-readable dot list: [1,2,4] -> "dots 1, 2 and 4". */
export function describeDots(pattern) {
  const d = patternToDots(pattern);
  if (d.length === 0) return 'no dots';
  if (d.length === 1) return `dot ${d[0]}`;
  return `dots ${d.slice(0, -1).join(', ')} and ${d[d.length - 1]}`;
}

/** Pattern lookup for a single character. Returns null if out of scope. */
export function patternFor(ch) {
  const lower = String(ch).toLowerCase();
  if (DOTS[lower]) return dotsToPattern(DOTS[lower]);
  if (PUNCTUATION[lower]) return dotsToPattern(PUNCTUATION[lower]);
  return null;
}

/** Reverse lookup: which character does this pattern represent? */
const BY_PATTERN = (() => {
  const map = new Map();
  for (const [ch, dots] of Object.entries(DOTS)) map.set(dotsToPattern(dots), ch);
  for (const [ch, dots] of Object.entries(PUNCTUATION)) {
    const p = dotsToPattern(dots);
    if (!map.has(p)) map.set(p, ch);      // '?' and opening quote collide in UEB
  }
  map.set(dotsToPattern(INDICATORS.NUMBER), '#');
  map.set(dotsToPattern(INDICATORS.CAPITAL), '^');
  map.set('000000', ' ');
  return map;
})();

export function characterFor(pattern) {
  return BY_PATTERN.get(pattern) ?? '?';
}

/**
 * Encode a printed word as the sequence of cells a learner should write.
 * This is what turns a teacher's typed word into a digital answer key
 * (Section 3.1.2). Throws on any character outside Grade 1 scope so that a
 * bad assignment is rejected at creation time rather than at marking time.
 */
export function encodeWord(word) {
  const cells = [];
  let inNumberRun = false;

  for (const raw of String(word)) {
    if (raw === ' ') {
      cells.push('000000');
      inNumberRun = false;
      continue;
    }
    if (raw >= '0' && raw <= '9') {
      if (!inNumberRun) {
        cells.push(dotsToPattern(INDICATORS.NUMBER));
        inNumberRun = true;
      }
      cells.push(dotsToPattern(DOTS[DIGIT_LETTER[Number(raw)]]));
      continue;
    }
    inNumberRun = false;

    if (raw >= 'A' && raw <= 'Z') {
      cells.push(dotsToPattern(INDICATORS.CAPITAL));
      cells.push(dotsToPattern(DOTS[raw.toLowerCase()]));
      continue;
    }
    const p = patternFor(raw);
    if (!p) {
      throw new Error(
        `"${raw}" is not part of Grade 1 English Braille as scoped for this project.`
      );
    }
    cells.push(p);
  }
  return cells;
}

/** Decode a cell sequence back to print, resolving the two indicators. */
export function decodeCells(cells) {
  let out = '';
  let capitalNext = false;
  let inNumberRun = false;
  const NUM = dotsToPattern(INDICATORS.NUMBER);
  const CAP = dotsToPattern(INDICATORS.CAPITAL);

  for (const cell of cells) {
    if (cell === CAP) { capitalNext = true; continue; }
    if (cell === NUM) { inNumberRun = true; continue; }
    if (cell === '000000') { out += ' '; inNumberRun = false; continue; }

    const ch = characterFor(cell);
    if (inNumberRun && DOTS[ch]) {
      const digit = Object.entries(DIGIT_LETTER).find(([, l]) => l === ch);
      out += digit ? digit[0] : ch;
      continue;
    }
    out += capitalNext ? ch.toUpperCase() : ch;
    capitalNext = false;
  }
  return out;
}

/** Every in-scope character, for seeding braille_character. */
export function allCharacters() {
  const rows = [];
  for (const [letter, dots] of Object.entries(DOTS)) {
    rows.push({ letter, dots, pattern: dotsToPattern(dots), kind: 'letter' });
  }
  for (const [d, letter] of Object.entries(DIGIT_LETTER)) {
    rows.push({
      letter: String(d), dots: DOTS[letter],
      pattern: dotsToPattern(DOTS[letter]), kind: 'digit',
    });
  }
  for (const [mark, dots] of Object.entries(PUNCTUATION)) {
    rows.push({ letter: mark, dots, pattern: dotsToPattern(dots), kind: 'punctuation' });
  }
  return rows;
}
