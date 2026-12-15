/**
 * Clears one learner's progress, or everyone's, so a demo or a verification
 * run can start from a known state.
 *
 *     npm run reset:progress                 -- every learner
 *     npm run reset:progress aisyah@demo.my  -- just this one
 *
 * Only character_mastery and lesson_progress are touched. Accounts, units and
 * characters are left alone, so this never costs you a re-seed.
 */

import '../server/src/env.js';
import { createPool } from '../server/src/db.js';

const email = process.argv[2] ?? null;
const pool = createPool();

try {
  await pool.query('SELECT 1');
} catch (err) {
  console.error(`Could not reach MySQL: ${err.message}`);
  console.error('Check DB_* in .env, and that the schema has been loaded.');
  process.exit(1);
}

try {
  let learnerId = null;

  if (email) {
    const [rows] = await pool.query(
      'SELECT user_id, name FROM `user` WHERE email = ?', [email]
    );
    if (!rows.length) {
      console.error(`No account with the email ${email}.`);
      process.exit(1);
    }
    learnerId = rows[0].user_id;
    console.log(`Resetting progress for ${rows[0].name} <${email}>`);
  } else {
    console.log('Resetting progress for every learner.');
  }

  const where = learnerId ? ' WHERE learner_id = ?' : '';
  const args = learnerId ? [learnerId] : [];

  const [mastery] = await pool.query(`DELETE FROM character_mastery${where}`, args);
  const [progress] = await pool.query(`DELETE FROM lesson_progress${where}`, args);

  console.log(`  character_mastery: ${mastery.affectedRows} row(s) removed`);
  console.log(`  lesson_progress:   ${progress.affectedRows} row(s) removed`);
  console.log('\nDone. Units are locked again from unit two onwards.');
} finally {
  await pool.end();
}
