/**
 * Removes assignments, submissions, results, mistakes and drills, so a demo
 * or a verification run can start clean.
 *
 *     npm run reset:attempts
 *
 * Accounts, units, characters and lesson progress are left alone.
 */

import '../server/src/env.js';
import { createPool } from '../server/src/db.js';

const pool = createPool();
try {
  await pool.query('SELECT 1');
} catch (err) {
  console.error(`Could not reach MySQL: ${err.message}`);
  process.exit(1);
}

try {
  /* Order matters: children before parents, because the foreign keys that are
     not ON DELETE CASCADE would otherwise refuse. */
  const tables = [
    'drill_character', 'drill', 'mistake', 'mark_result',
    'recognised_cell', 'submission', 'answer_key_cell', 'answer_key_word', 'assignment',
  ];
  for (const t of tables) {
    const [r] = await pool.query(`DELETE FROM \`${t}\``);
    console.log(`  ${t.padEnd(18)} ${r.affectedRows} row(s) removed`);
  }
  console.log('\nDone. Lesson progress and accounts are untouched.');
} finally {
  await pool.end();
}
