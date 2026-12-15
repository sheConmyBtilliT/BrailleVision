/**
 * Checks that everything this system needs is actually in place.
 *
 *     npm run doctor
 *
 * Written after a test run where the curriculum had not been seeded: the
 * first symptom was a verification script reporting a failed login, three
 * stages and several minutes away from the actual cause. This looks at every
 * prerequisite in one pass and names the command that fixes each one.
 *
 * Safe to run at any time. It reads; it changes nothing.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../server/src/env.js';
import { createScriptConnection } from '../server/src/db.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

let problems = 0;
const ok   = (m)       => console.log(`  ok    ${m}`);
const bad  = (m, fix)  => { console.log(`  FAIL  ${m}`); if (fix) console.log(`        fix:  ${fix}`); problems++; };
const warn = (m, note) => { console.log(`  note  ${m}`); if (note) console.log(`        ${note}`); };

console.log('\n=== 1. Configuration ===');
const envPath = path.join(ROOT, '.env');
if (!fs.existsSync(envPath)) {
  bad('.env is missing', 'copy .env.example to .env and set DB_PASSWORD and JWT_SECRET');
} else {
  ok('.env exists');
  const env = fs.readFileSync(envPath, 'utf8');
  const example = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
  const keys = (t) => new Set([...t.matchAll(/^([A-Z_]+)=/gm)].map((m) => m[1]));
  const missing = [...keys(example)].filter((k) => !keys(env).has(k));
  if (missing.length) {
    /* The common way this breaks: an .env kept from an older version, so a
       setting added since is silently absent and the feature using it looks
       broken rather than unconfigured. */
    warn(`.env is missing settings that .env.example has: ${missing.join(', ')}`,
      'add them from .env.example — a setting absent here falls back to a default');
  } else {
    ok('.env has every setting .env.example does');
  }
  if (!process.env.JWT_SECRET || /change-this/.test(process.env.JWT_SECRET)) {
    bad('JWT_SECRET is unset or still the placeholder', 'set it to anything of your own in .env');
  } else {
    ok('JWT_SECRET is set');
  }
  if (process.env.RESET_TOKEN_IN_RESPONSE === 'true') {
    warn('RESET_TOKEN_IN_RESPONSE is on',
      'fine on your own machine; anywhere else it lets anyone reset anyone’s password');
  }
  ok(`recognition mode: ${process.env.RECOGNITION_MODE ?? 'stub'}`);
}

console.log('\n=== 2. Dependencies ===');
for (const [name, where] of [['server', 'server/node_modules'], ['client', 'client/node_modules']]) {
  fs.existsSync(path.join(ROOT, where))
    ? ok(`${name} dependencies installed`)
    : bad(`${name} dependencies are not installed`, 'npm install');
}

console.log('\n=== 3. Database ===');
let conn;
try {
  conn = await createScriptConnection();
  await conn.query('SELECT 1');
  ok(`connected to ${process.env.DB_NAME ?? 'braillevision'} as ${process.env.DB_USER ?? 'root'}`);
} catch (err) {
  bad(`cannot reach MySQL: ${err.message}`,
    'check DB_* in .env, and that the MySQL service is running');
  console.log(`\n${problems} problem(s). Fix the above and run this again.\n`);
  process.exit(1);
}

const schema = process.env.DB_NAME ?? 'braillevision';
const [tables] = await conn.query(
  'SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ?', [schema]);
const have = new Set(tables.map((r) => r.t ?? r.TABLE_NAME));

const CORE = ['user', 'unit', 'braille_character', 'character_mastery', 'lesson_progress',
  'assignment', 'answer_key_word', 'answer_key_cell', 'submission', 'recognised_cell',
  'mark_result', 'mistake', 'drill', 'drill_character', 'class', 'enrolment',
  'caregiver_link', 'accessibility_preference'];
const missingCore = CORE.filter((t) => !have.has(t));
missingCore.length
  ? bad(`migration 001 incomplete, missing: ${missingCore.join(', ')}`,
      'run db/migrations/001_schema.sql in MySQL Workbench')
  : ok(`all ${CORE.length} core tables present`);

const [[letterCol]] = await conn.query(
  `SELECT COUNT(*) AS n FROM information_schema.columns
    WHERE table_schema = ? AND table_name = 'mistake' AND column_name = 'expected_letter'`, [schema]);
Number(letterCol.n)
  ? ok('migration 002 applied (mistake.expected_letter)')
  : bad('migration 002 has not been run', 'run db/migrations/002_mistake_letter.sql');

const [[learnerCol]] = await conn.query(
  `SELECT COUNT(*) AS n FROM information_schema.columns
    WHERE table_schema = ? AND table_name = 'assignment' AND column_name = 'learner_id'`, [schema]);
const has003 = have.has('password_reset') && have.has('message') && Number(learnerCol.n);
has003
  ? ok('migration 003 applied (password_reset, message, assignment.learner_id)')
  : bad('migration 003 has not been run', 'run db/migrations/003_reset_and_messages.sql');

console.log('\n=== 4. Data ===');
if (have.has('unit') && have.has('braille_character')) {
  const [[u]] = await conn.query('SELECT COUNT(*) AS n FROM unit');
  const [[c]] = await conn.query('SELECT COUNT(*) AS n FROM braille_character');
  Number(u.n) === 5 && Number(c.n) === 44
    ? ok(`curriculum seeded: ${u.n} units, ${c.n} characters`)
    : bad(`curriculum is ${Number(u.n) ? 'incomplete' : 'empty'}: ${u.n} units, ${c.n} characters`,
        'npm run seed:curriculum');
}
if (have.has('user')) {
  const [[n]] = await conn.query("SELECT COUNT(*) AS n FROM `user` WHERE email LIKE '%@demo.my'");
  Number(n.n) >= 6
    ? ok(`${n.n} demo accounts present`)
    : bad(`only ${n.n} demo accounts found, expected 6`, 'npm run seed:users');

  const [[locked]] = await conn.query(
    'SELECT COUNT(*) AS n FROM `user` WHERE locked_until IS NOT NULL AND locked_until > NOW()');
  if (Number(locked.n)) {
    warn(`${locked.n} account(s) locked after failed sign-ins`,
      'they unlock themselves after 15 minutes, or reset the password');
  }
}
if (have.has('class') && have.has('enrolment')) {
  const [[e]] = await conn.query('SELECT COUNT(*) AS n FROM enrolment');
  Number(e.n)
    ? ok(`${e.n} learner(s) enrolled in a class`)
    : warn('no learners are enrolled in any class',
        'the teacher dashboard will be empty — npm run seed:users sets this up');
}
await conn.end();

console.log('\n=== 5. Servers ===');
const port = process.env.PORT ?? 4000;
try {
  const r = await fetch(`http://localhost:${port}/api/health`, { signal: AbortSignal.timeout(3000) });
  const h = await r.json();
  ok(`API answering on ${port} — recognition: ${h.recognition}`);
  if (h.testRoutes) warn('test routes are open (ALLOW_TEST_ROUTES=true)', 'local use only');
} catch {
  warn(`no API on port ${port}`, 'start it with: npm run dev');
}
try {
  await fetch('http://localhost:5173/', { signal: AbortSignal.timeout(3000) });
  ok('web app answering on 5173');
} catch {
  warn('no web app on port 5173', 'start it with: npm run client');
}

console.log(
  problems === 0
    ? '\nNothing wrong that this can see. Notes above are for information.\n'
    : `\n${problems} problem(s) to fix. Each has its command above.\n`
);
process.exitCode = problems ? 1 : 0;
