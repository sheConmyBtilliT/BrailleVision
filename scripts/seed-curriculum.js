/**
 * Loads the units and characters into the database.
 *
 *     npm run seed:curriculum
 *
 * Does the same job as running db/seeds/001_units_and_characters.sql by hand in
 * MySQL Workbench, but from the terminal, so re-seeding after a schema reload
 * is one command rather than a trip through another application.
 *
 * Safe to run more than once: the SQL file clears both tables before inserting.
 */

import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../server/src/env.js';
import { createScriptConnection } from '../server/src/db.js';

const FILE = path.join(REPO_ROOT, 'db', 'seeds', '001_units_and_characters.sql');

if (!fs.existsSync(FILE)) {
  console.error(`Cannot find the seed file at ${FILE}`);
  process.exit(1);
}

/* The seed file is a script rather than a single statement, so this needs a
   connection with multipleStatements enabled. */
let connection;
try {
  connection = await createScriptConnection();
} catch (err) {
  console.error(`Could not reach MySQL: ${err.message}`);
  console.error('Check DB_* in .env, and that 001_schema.sql has been loaded.');
  process.exit(1);
}

try {
  await connection.query(fs.readFileSync(FILE, 'utf8'));

  const [[units]] = await connection.query('SELECT COUNT(*) AS n FROM unit');
  const [[chars]] = await connection.query('SELECT COUNT(*) AS n FROM braille_character');

  console.log(`Seeded ${units.n} unit(s) and ${chars.n} character(s).`);

  if (units.n !== 5 || chars.n !== 44) {
    console.warn('Expected 5 units and 44 characters — check the seed file.');
    process.exitCode = 1;
  }
} catch (err) {
  console.error(`Seeding failed: ${err.message}`);
  if (err.code === 'ER_NO_SUCH_TABLE') {
    console.error('The tables do not exist yet. Load db/migrations/001_schema.sql first.');
  }
  process.exitCode = 1;
} finally {
  await connection.end();
}
