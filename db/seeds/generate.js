/**
 * Generates db/seeds/001_units_and_characters.sql from the engine's Braille
 * table. The seed is never hand-edited: regenerate it with
 *
 *     node db/seeds/generate.js
 *
 * so that the database and server/src/engine/braille.js can never disagree
 * about what a character's dot pattern is.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOTS, PUNCTUATION, DIGIT_LETTER, dotsToPattern, patternToDots }
  from '../../server/src/engine/braille.js';

const DOT_POSITION = {
  1: 'top left', 2: 'middle left', 3: 'bottom left',
  4: 'top right', 5: 'middle right', 6: 'bottom right',
};

/** A description a learner can follow with a fingertip. */
function tactile(pattern) {
  const dots = patternToDots(pattern);
  const names = dots.map((d) => DOT_POSITION[d]);
  const joined = names.length === 1
    ? names[0]
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const count = dots.length === 1 ? 'One raised dot' : `${dots.length} raised dots`;
  return `${count}: ${joined}. Trace down the left column first, then the right.`;
}

const UNITS = [
  { code: 'U1', title: 'Letters A to J',    seq: 1, threshold: 80 },
  { code: 'U2', title: 'Letters K to T',    seq: 2, threshold: 80 },
  { code: 'U3', title: 'Letters U to Z',    seq: 3, threshold: 80 },
  { code: 'U4', title: 'Numbers',           seq: 4, threshold: 80 },
  { code: 'U5', title: 'Punctuation',       seq: 5, threshold: 80 },
];

function unitFor(letter, kind) {
  if (kind === 'digit') return 'U4';
  if (kind === 'punctuation') return 'U5';
  if (letter <= 'j') return 'U1';
  if (letter <= 't') return 'U2';
  return 'U3';
}

const rows = [];
let seq = 0;
for (const [letter, dots] of Object.entries(DOTS)) {
  rows.push({ letter, pattern: dotsToPattern(dots), unit: unitFor(letter, 'letter'), seq: ++seq });
}
seq = 0;
for (const [digit, letter] of Object.entries(DIGIT_LETTER)) {
  rows.push({ letter: digit, pattern: dotsToPattern(DOTS[letter]), unit: 'U4', seq: ++seq });
}
seq = 0;
for (const [mark, dots] of Object.entries(PUNCTUATION)) {
  rows.push({ letter: mark, pattern: dotsToPattern(dots), unit: 'U5', seq: ++seq });
}

const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "''");

const sql = `-- GENERATED FILE — do not edit by hand.
-- Produced by db/seeds/generate.js from server/src/engine/braille.js
-- ${rows.length} characters across ${UNITS.length} units.

USE braillevision;

DELETE FROM braille_character;
DELETE FROM unit;

INSERT INTO unit (unit_code, title, sequence_no, unlock_threshold) VALUES
${UNITS.map((u) => `  ('${u.code}', '${esc(u.title)}', ${u.seq}, ${u.threshold}.00)`).join(',\n')};

INSERT INTO braille_character
  (unit_id, letter, dot_pattern, tactile_description, audio_path, sequence_no)
VALUES
${rows.map((r) => `  ((SELECT unit_id FROM unit WHERE unit_code='${r.unit}'), '${esc(r.letter)}', '${r.pattern}', '${esc(tactile(r.pattern))}', NULL, ${r.seq})`).join(',\n')};
`;

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '001_units_and_characters.sql');
fs.writeFileSync(out, sql);
console.log(`wrote ${out}`);
console.log(`${rows.length} characters, ${UNITS.length} units`);

// Guard: the digit rows deliberately reuse the a-j patterns, but no two
// characters of the same kind may share a pattern.
const letters = rows.filter((r) => r.unit !== 'U4');
const seen = new Map();
let clash = 0;
for (const r of letters) {
  if (seen.has(r.pattern)) {
    clash++;
    console.error(`PATTERN CLASH: '${r.letter}' and '${seen.get(r.pattern)}' both ${r.pattern}`);
  } else seen.set(r.pattern, r.letter);
}
if (clash) process.exitCode = 1;
else console.log('no pattern clashes among letters and punctuation');
