/**
 * Creates the demo accounts used for development and for the viva.
 *
 *     node db/seeds/002_demo_users.js
 *
 * Safe to run more than once: existing accounts are left alone.
 * These passwords are deliberately obvious. Change them before any
 * deployment that is not a local demo.
 */

import '../../server/src/env.js';
import { createPool } from '../../server/src/db.js';
import { createUserRepo } from '../../server/src/repos/userRepo.js';
import { hashPassword } from '../../server/src/services/authService.js';

const PASSWORD = 'braillevision';

const PEOPLE = [
  { name: 'Mr. Ten Shai Cheong', email: 'teacher@demo.my',   role: 'teacher'   },
  { name: 'Aisyah Rahman',       email: 'aisyah@demo.my',    role: 'learner'   },
  { name: 'Daniel Lim',          email: 'daniel@demo.my',    role: 'learner'   },
  { name: 'Nurul Farhana',       email: 'nurul@demo.my',     role: 'learner'   },
  { name: 'Kumar Selvam',        email: 'kumar@demo.my',     role: 'learner'   },
  { name: 'Puan Siti',           email: 'caregiver@demo.my', role: 'caregiver' },
];

const pool = createPool();
try {
  await pool.query('SELECT 1');
} catch (err) {
  console.error(`Could not reach MySQL: ${err.message}`);
  process.exit(1);
}

const users = createUserRepo(pool);
const hash = await hashPassword(PASSWORD);
const made = {};

for (const person of PEOPLE) {
  const existing = await users.findByEmail(person.email);
  if (existing) {
    made[person.email] = existing;
    console.log(`kept    ${person.email}`);
    continue;
  }
  made[person.email] = await users.create({ ...person, hash });
  console.log(`created ${person.email}  (${person.role})`);
}

// One class, taught by the teacher, with the four learners enrolled.
const teacher = made['teacher@demo.my'];
const [classes] = await pool.query(
  'SELECT * FROM `class` WHERE teacher_id = ? AND class_name = ?',
  [teacher.user_id, 'Class 3B']
);
let classId = classes[0]?.class_id;
if (!classId) {
  const [res] = await pool.query(
    'INSERT INTO `class` (teacher_id, class_name, academic_year) VALUES (?, ?, ?)',
    [teacher.user_id, 'Class 3B', '2026/2027']
  );
  classId = res.insertId;
  console.log('created Class 3B');
}

for (const email of ['aisyah@demo.my', 'daniel@demo.my', 'nurul@demo.my', 'kumar@demo.my']) {
  await users.enrol(classId, made[email].user_id);
}

// The caregiver is linked to one learner only, so the access rule is visible.
await users.linkCaregiver(
  made['caregiver@demo.my'].user_id, made['aisyah@demo.my'].user_id, 'mother'
);

console.log(`\nAll demo accounts use the password: ${PASSWORD}`);
console.log('Puan Siti is linked to Aisyah only — the other learners are not visible to her.');
await pool.end();
