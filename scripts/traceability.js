/**
 * Builds docs/TRACEABILITY.md: every functional requirement against where it
 * is implemented and what proves it.
 *
 *     npm run traceability
 *
 * The requirement text comes from docs/frs.json, extracted from the report,
 * so the table cannot quietly disagree with Chapter 3. The status of each is
 * recorded below by hand — that is a judgement, not something a script can
 * infer, and claiming otherwise would make the table worthless.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const frs = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'frs.json'), 'utf8'));

/* status: done | partial | not-done */
const MAP = {
  '1.1':  ['done', 'routes/auth.js', 'TC-34–38'],
  '1.2':  ['done', 'routes/auth.js, services/authService.js', 'TC-39–45'],
  '1.3':  ['partial', 'routes/auth.js', 'TC-46 — the token is discarded by the client but stays valid until it expires, because JWTs are stateless'],
  '1.4':  ['done', 'services/resetService.js, routes/auth.js, pages/ForgotPassword.jsx', 'TC-168–178 — delivery by email is not implemented; see the note below'],
  '1.5':  ['done', 'routes/auth.js, pages/Settings.jsx', 'TC-47–48'],
  '1.6':  ['done', 'routes/users.js, pages/TeacherDashboard.jsx', 'TC-52–54'],
  '1.7':  ['done', 'routes/users.js, pages/CaregiverDashboard.jsx', 'TC-49–51'],
  '1.8':  ['done', 'auth.jsx, styles.css', 'TC-55, browser audit at 200%'],
  '1.9':  ['done', 'auth.jsx, styles.css', 'browser audit in high contrast'],
  '1.10': ['done', 'speech.js, pages/Settings.jsx', 'browser check — read-aloud controls on character, word list and result'],
  '1.11': ['done', 'speech.js, pages/Settings.jsx', 'Vibration API; silently does nothing on a device without a motor'],
  '1.12': ['done', 'auth.jsx', 'applied to the document root, so every screen inherits it'],

  '2.1':  ['done', 'routes/learning.js', 'TC-79–80'],
  '2.2':  ['done', 'routes/learning.js', 'TC-81–82'],
  '2.3':  ['done', 'components/BrailleCell.jsx', 'TC-84'],
  '2.4':  ['done', 'routes/learning.js, pages/Character.jsx', 'TC-82'],
  '2.5':  ['done', 'speech.js, pages/Character.jsx', 'synthesised rather than recorded audio; see the note below'],
  '2.6':  ['done', 'routes/learning.js, pages/Character.jsx', 'TC-200 — buttons and arrow keys'],
  '2.7':  ['done', 'routes/learning.js', 'TC-86'],
  '2.8':  ['done', 'services/progressService.js', 'TC-74–78, TC-89'],
  '2.9':  ['done', 'routes/learning.js, pages/Unit.jsx', 'TC-198–199'],

  '3.1':  ['done', 'routes/assignments.js', 'TC-105'],
  '3.2':  ['done', 'engine/braille.js', 'TC-105 — the key is generated, never typed'],
  '3.3':  ['done', 'routes/assignments.js, pages/TeacherDashboard.jsx', 'TC-179–180'],
  '3.4':  ['done', 'routes/assignments.js', 'TC-181–183'],
  '3.5':  ['done', 'routes/assignments.js', 'TC-107 — created as a draft, invisible to learners'],
  '3.6':  ['done', 'routes/assignments.js, repos/assignmentRepo.js, pages/TeacherDashboard.jsx', 'TC-108, TC-217–218 — published to a class, or to one named learner who is then the only one who sees it'],
  '3.7':  ['done', 'routes/assignments.js', 'TC-181'],
  '3.8':  ['done', 'routes/assignments.js, pages/TeacherDashboard.jsx', 'TC-184–185'],
  '3.9':  ['done', 'routes/assignments.js', 'TC-108'],
  '3.10': ['done', 'speech.js, pages/Assignment.jsx', 'browser check'],
  '3.11': ['done', 'gateway/recognition.js, pages/Assignment.jsx', 'TC-154–162; a real photograph marked end to end'],
  '3.12': ['done', 'routes/assignments.js, pages/Assignment.jsx', 'TC-186 — shows what was read, never the mark'],
  '3.13': ['done', 'pages/Assignment.jsx', 'TC-186 — the preview costs no attempt'],
  '3.14': ['done', 'routes/assignments.js', 'TC-115'],
  '3.15': ['done', 'repos/assignmentRepo.js', 'TC-187 — ties go to the earlier attempt'],
  '3.16': ['done', 'routes/assignments.js', 'TC-180 — the key is never sent to a learner'],

  '4.1':  ['done', 'services/markingService.js', 'TC-91–97'],
  '4.2':  ['done', 'gateway/confidencePolicy.js', 'TC-55–64, TC-159–160'],
  '4.3':  ['done', 'routes/assignments.js', 'TC-161 — and no attempt is recorded'],
  '4.4':  ['done', 'engine/compare.js', 'TC-92–94'],
  '4.5':  ['done', 'services/markingService.js', 'TC-92'],
  '4.6':  ['done', 'engine/feedback.js', 'TC-95, TC-120–121'],
  '4.7':  ['done', 'speech.js, components/MarkedResult.jsx', 'browser check — the result is spoken on arrival'],
  '4.8':  ['done', 'services/markingService.js', 'TC-98'],
  '4.9':  ['done', 'services/markingService.js', 'TC-99, TC-112, TC-118'],
  '4.10': ['done', 'services/markingService.js', 'TC-100–103, TC-113'],
  '4.11': ['done', 'routes/analytics.js, pages/ReviewQueue.jsx', 'who changed it is recorded, not just the new mark'],
  '4.12': ['done', 'routes/analytics.js, pages/ReviewQueue.jsx', 'browser check'],
  '4.13': ['done', 'routes/assignments.js, routes/analytics.js, pages/TeacherDashboard.jsx, pages/Assignment.jsx', 'TC-210–213, TC-216 and npm run verify:review — results held back, reviewed, then released'],

  '5.1':  ['done', 'services/analyticsService.js, components/Trend.jsx', 'TC-130–133'],
  '5.2':  ['done', 'services/progressService.js', 'TC-71–72, TC-140'],
  '5.3':  ['done', 'services/analyticsService.js', 'TC-188–189'],
  '5.4':  ['done', 'pages/Assignment.jsx, pages/Progress.jsx', 'TC-140'],
  '5.5':  ['done', 'services/analyticsService.js', 'TC-142, TC-145'],
  '5.6':  ['done', 'services/analyticsService.js', 'TC-128–129'],
  '5.7':  ['done', 'components/MarkedResult.jsx', 'expected beside written, both drawn and described'],
  '5.8':  ['done', 'services/analyticsService.js', 'TC-134–137, TC-151 — no dot numbers in the caregiver voice'],
  '5.9':  ['done', 'routes/users.js, pages/CaregiverDashboard.jsx, pages/Messages.jsx', 'TC-194–197'],
  '5.10': ['done', 'routes/analytics.js, pages/ReviewQueue.jsx', 'browser check'],
  '5.11': ['done', 'routes/analytics.js', 'TC-148'],
  '5.12': ['done', 'services/analyticsService.js', 'TC-190–191 — ranked by rate, not count'],
  '5.13': ['done', 'services/analyticsService.js', 'TC-192 — reasons, not a score'],
  '5.14': ['done', 'services/analyticsService.js', 'TC-193 — CSV'],
};

const MODULES = {
  '1': 'User and Profile Management',
  '2': 'Braille Lesson',
  '3': 'Practice and Assignment',
  '4': 'Automated Comparison and Adaptive Feedback',
  '5': 'Progress Tracking, Analytics and Dashboard',
};

const MARK = { done: 'Implemented', partial: 'Partial', 'not-done': 'Not implemented' };

const numbers = Object.keys(frs).sort((a, b) =>
  a.split('.').map(Number)[0] - b.split('.').map(Number)[0]
  || a.split('.').map(Number)[1] - b.split('.').map(Number)[1]);

const counts = { done: 0, partial: 0, 'not-done': 0 };
for (const n of numbers) counts[(MAP[n] ?? ['not-done'])[0]]++;

let out = `# Functional requirement traceability

Every requirement from Chapter 3 against where it is implemented and what
shows it works. Generated by \`npm run traceability\` from \`docs/frs.json\`,
which was extracted from the report, so the requirement text here cannot
drift from Chapter 3.

**${counts.done} implemented, ${counts.partial} partial, ${counts['not-done']} not implemented**, of ${numbers.length}.

Test case numbers refer to \`server/test/\`; run them with \`npm test\`.
"Browser check" means verified by driving the interface with Playwright
rather than by a unit test.

`;

for (const mod of Object.keys(MODULES)) {
  out += `\n## Module ${mod}.0 — ${MODULES[mod]}\n\n`;
  out += '| FR | Requirement | Status | Where | Evidence |\n|---|---|---|---|---|\n';
  for (const n of numbers.filter((x) => x.startsWith(`${mod}.`))) {
    const [status, where, evidence] = MAP[n] ?? ['not-done', '—', '—'];
    const text = frs[n].replace(/^The system shall /, '').replace(/\|/g, '\\|');
    out += `| ${n} | ${text} | ${MARK[status]} | \`${where}\` | ${evidence} |\n`;
  }
}

out += `

## Note on the partial item

**FR 1.3 — log out.** The client discards the token and the session ends from
the learner's point of view. The token itself stays valid until it expires,
because JSON Web Tokens are stateless and nothing on the server tracks them.
A copied token would keep working for up to twelve hours. Closing that needs
either a much shorter expiry or a server-side list of revoked tokens; the
expiry is a one-line change, the revocation list is a table and a check on
every request.

## Notes on how two requirements are met

**FR 1.4 — reset a password.** The token mechanism is complete: a random
32-byte token, stored only as a SHA-256 hash, expiring after thirty minutes,
single use, and invalidated when a newer one is requested. What is not
implemented is **delivery**. This system has no mail account, so with
\`RESET_TOKEN_IN_RESPONSE=true\` the token is returned by the API for local use.
That setting must be off anywhere else: with it on, anyone who can reach the
endpoint can reset anyone's password.

**FR 2.5, 3.10, 4.7 — audio.** Spoken output uses the browser's speech
synthesis rather than recorded audio files. Recorded audio would sound better,
but feedback sentences are generated at marking time from the learner's own
mistakes and cannot be recorded in advance at all, so synthesis is the only
thing that covers all three uniformly.

## Out of scope, and why

**Digits, punctuation and capitals end to end.** The curriculum contains all
44 characters and the marker handles them, but the partner recognition module
decodes lowercase a–z only. Units 4 and 5 work against the simulator and
cannot be demonstrated against the live service. This is a limitation of the
other half of the project, not of this one.
`;

fs.writeFileSync(path.join(ROOT, 'docs', 'TRACEABILITY.md'), out);
console.log(`docs/TRACEABILITY.md written: ${counts.done} implemented, `
  + `${counts.partial} partial, ${counts['not-done']} not implemented, of ${numbers.length}.`);
