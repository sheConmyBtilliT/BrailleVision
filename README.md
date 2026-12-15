# BrailleVision — Learning, Practice Assignment and Adaptive Feedback Module

BMCS 3403 Project 2 · Melvin Wong Ka Kian · Supervisor: Mr. Ten Shai Cheong

The learning half of BrailleVision. It consumes the output of the partner
Computer Vision module (Tan Jun Yew) — translated text, per-cell confidence
scores and a structured Braille matrix — and turns it into lessons, marked
assignments, adaptive feedback and analytics.

---

## First-time setup

**Prerequisites:** Node.js 22 or newer, MySQL 8.

### 1. Create the database

Open `db/migrations/001_schema.sql` in MySQL Workbench and run it. It creates
the `braillevision` database itself, so there is nothing to create beforehand.
You should end with **18 tables**.

Then run `db/migrations/002_mistake_letter.sql` and
`db/migrations/003_reset_and_messages.sql`, in that order. Both are safe on a
populated database and safe to run twice. **Run them after 001 every time** —
re-running 001 drops every table and takes 002 and 003 with it.

> Do not try `mysql -u root -p < file.sql` in PowerShell. `<` is a reserved
> operator there and the command fails. Use Workbench, or
> `cmd /c "mysql -u root -p < db\migrations\001_schema.sql"`.

### 2. Configure

Copy `.env.example` to `.env` and edit two lines:

```
DB_PASSWORD=your_mysql_root_password
JWT_SECRET=anything-of-your-own
```

The server refuses to start while `JWT_SECRET` is still the placeholder. Create
the file in VS Code or PowerShell, not File Explorer — Explorer hides
extensions and will silently produce `.env.txt`.

### 3. Install and seed

```
npm install
npm run seed:curriculum
npm run seed:users
```

### 4. Run

You need **two terminals**. First:

```
npm run dev              # API on http://localhost:4000
```

Second:

```
npm run client           # web app on http://localhost:5173
```

Then open <http://localhost:5173> and sign in as `aisyah@demo.my` /
`braillevision`.

The web app calls `/api/...` on its own origin; Vite proxies that to port 4000,
so there is no CORS to configure and the same URLs work in a production build.

**Checks:**

```
npm test                 # 200 unit tests, no database needed
npm run verify:step3     # 20 API checks  — lessons and unlocking
npm run verify:step5     # 23 API checks  — assignments, marking, drills
npm run verify:review    # 15 API checks  — holding a result back, then releasing it
                         #   (10 in replay or live mode: a correctly written
                         #    sheet has no mistake to demonstrate, so the
                         #    marking checks need RECOGNITION_MODE=stub)
```

The two verify scripts need the API running.

---

## Recovery guide

**Start here.** Before working through the symptoms below, run:

```
npm run doctor
```

It checks the `.env`, the dependencies, every migration, the seed data and
both servers in one pass, and prints the command that fixes anything missing.
Most of the symptoms in this section are things it now catches directly.

Everything below is safe to re-run. None of it costs you data you cannot
regenerate, except where noted.

### The commands

| Command | What it does |
|---|---|
| `npm run seed:curriculum` | Loads the 5 units and 44 characters. Clears both tables first, so it is idempotent. |
| `npm run seed:users` | Creates the 6 demo accounts and Class 3B. Leaves existing accounts alone. |
| `npm run reset:progress` | Clears **every** learner's mastery and lesson progress. |
| `npm run reset:progress <email>` | Clears one learner's progress only. |
| `npm run reset:attempts` | Clears assignments, submissions, results, mistakes and drills. |
| `npm run verify:step3` | End-to-end check of lessons, units and unlock gating. |
| `npm run verify:step5` | End-to-end check of marking, feedback and drills. |
| `npm run verify:review` | Hold a result, find it in the review queue, correct it, release it, confirm the learner then sees it. Needs the server running. Covers ground `npm test` cannot: the queue is read through the analytics repository while submissions are written through the assignment one, and the in-memory doubles used by the unit tests share no state. |
| `npm run verify:live` | End-to-end check against the real recognition service. |
| `npm run traceability` | Regenerates `docs/TRACEABILITY.md` from the requirement list. |
| `npm run doctor` | Checks every prerequisite at once and names the fix for each. |
| `npm run client:lan` | Dev server reachable from a phone on the same Wi-Fi. |
| `npm run build` + `npm run serve` | Everything on one port, for a tunnel or a deployment. |
| `npm test` | Unit tests. Never touches the database. |

### Symptom → cause → fix

**`verify:step3` says "the curriculum is empty - no units were returned"**

Re-running `001_schema.sql` drops all 18 tables, which wipes the units and
characters along with everything else. The seed has to follow the schema, every
time.

```
npm run seed:curriculum
```

**Login fails with "Invalid email or password" for a demo account**

The accounts were wiped by a schema reload.

```
npm run seed:users
```

All six use the password `braillevision`:
`aisyah@demo.my`, `daniel@demo.my`, `nurul@demo.my`, `kumar@demo.my` (learners),
`caregiver@demo.my`, `teacher@demo.my`.

**Account locked after failed logins**

Three failures locks an account for 15 minutes. Either wait, or clear it:

```sql
UPDATE `user` SET failed_attempts = 0, locked_until = NULL WHERE email = 'aisyah@demo.my';
```

**The caregiver report is empty, or a dashboard shows nothing**

The demo data links Puan Siti to Aisyah only, and Class 3B holds all four
learners. A caregiver who is not linked gets 403 by design. Check with:

```sql
SELECT * FROM caregiver_link;
SELECT * FROM enrolment;
```

**`Unknown column 'expected_letter'`**

Migration 002 has not been run since the last time 001 was run.

**`Table 'braillevision.password_reset' doesn't exist`, or messaging fails**

Migration 003 has not been run since the last time 001 was run.

**`verify:step5` fails on "three attempts remain" or cannot find a form**

A previous run used up the attempts on the assignment it created.

```
npm run reset:attempts
```

**`verify:step3` fails on the unlock checks but `npm test` passes**

The learner already has progress, so the starting state is not clean.

```
npm run reset:progress aisyah@demo.my
```

The split is diagnostic: `npm test` uses an in-memory store and never touches
MySQL, so **unit tests failing means the logic is wrong, while only
`verify:step3` failing means the database or its data is wrong.**

**`Cannot find package 'dotenv'` or any `ERR_MODULE_NOT_FOUND` for a package**

Dependencies are not installed. They live under `server/node_modules`; the root
`postinstall` script installs them for you.

```
npm install
```

**`Could not reach MySQL: ECONNREFUSED`**

The MySQL service is not running. Start it from Services, or
`net start MySQL80` in an administrator terminal.

**`Set JWT_SECRET in .env to something of your own before running`**

Either `.env` does not exist, is named `.env.txt`, or `JWT_SECRET` is still the
placeholder. See step 2 above.

**`Error Code: 1067. Invalid default value for ...`**

An out-of-date copy of `001_schema.sql`. Four columns were widened from
`VARCHAR(12)` to `VARCHAR(20)` because their defaults did not fit. Tests TC-65
to TC-70 now catch this class of error statically.

**PowerShell: "running scripts is disabled on this system"**

```
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
```

**`npm` or `mysql` not recognised**

VS Code is holding a stale `PATH`. Restart VS Code. For `mysql`, add
`C:\Program Files\MySQL\MySQL Server 8.0\bin` to `PATH` and restart again.

### Full rebuild from nothing

If the database is in an unknown state and you want a clean start:

```
# 1. Run db/migrations/001_schema.sql in Workbench   (drops and recreates all 18 tables)
npm run seed:curriculum
npm run seed:users
npm test
npm run dev
npm run verify:step3        # second terminal
```

This loses all learner progress and any assignments. It does not lose anything
that cannot be regenerated from the repository.

---

## What is built so far

| Area | State |
|---|---|
| Grade 1 Braille table | Done — 44 characters, verified against the structural rules of the alphabet |
| Database schema | Done — 18 tables, matches report Figures 4.26–4.27 |
| Seed data | Done — generated from the engine, never hand-edited |
| Marking engine | Done — alignment, comparison, classification, feedback |
| Recognition gateway + stub | Done — build and test without the partner module |
| Confidence policy | Done — three-tier, calibrated against the partner module's S014 data |
| Accounts and roles | Done — register, log in, profile, preferences, caregiver links, classes |
| Lessons and units | Done — unit list, unlock gating, character views, lesson progress |
| Web client (learner) | Done — sign in, units, characters, progress, accessibility settings |
| Assignments and answer keys | Done — teacher creates and publishes; keys generated by the engine |
| Marking and feedback | Done — alignment, classification, learner and caregiver voices |
| Drills | Done — generated from mistakes, scheduled by SM-2 |
| Dashboards | Done — learner analytics, caregiver report, teacher class view |
| Web client (teacher, caregiver) | Done — class dashboard, assignment creation, caregiver report |
| Live recognition integration | Done — real photographs marked end to end; see INTEGRATION.md |
| Recorded-reading mode | Done — the same integration with no Python install; see DEMO.md |

## The dashboards

Three views over the same figures, each shaped for who is reading:

- **Learner** — their own score history, average, and the characters worth
  practising.
- **Caregiver** — plain sentences, no dot numbers. A caregiver supporting a
  blind child often cannot read Braille themselves, so "dot 4 is missing" is
  not something they can act on.
- **Teacher** — one row per learner in a class, with learners who have done
  nothing still listed. A teacher most needs to see the child who has not
  started, so an empty row reads "Not started" rather than 0%.

Two restraints are deliberate. Below three attempts no trend is reported at
all. Above that, a series that swings about is reported as swinging rather
than given a direction: scores of 0, 0, 100, 0 produce a +50 "improving" under
a halves comparison while the most recent attempt scored nothing, and a
caregiver reading that under a 0% result is being misled by arithmetic.

## The marking path

```
capture -> recognition gateway -> confidence policy -> marking -> feedback
```

Two rules are enforced on the server, because they are the safety properties
the project claims:

1. **A submission sent back for a retake writes no attempt record.** A camera
   failure must never enter a learner's history as a learner mistake.
2. **Cells the policy judges unreadable are not marked at all.** They are
   reported to the learner, not guessed at.

Marking is per word: a word scores only if every cell is right. Partial credit
within a word was considered and rejected — a Braille word with one wrong
letter is a different word. The nuance lives in the feedback instead.

Mastery is written by the marker, never by the learner. `PUT
/api/characters/:letter/mastery` sets a figure directly and is therefore gated
behind `ALLOW_TEST_ROUTES`; left open, a learner could unlock the whole
curriculum with one request. `GET /api/health` reports whether it is open.

**Known gaps, recorded for Chapter 5:** FR 1.4 (password reset) is not
implemented — it needs an email channel. Logout discards the token client-side
but does not invalidate it server-side, since JWTs are stateless; tokens expire
after 12 hours.

## Documentation

| File | What it is |
|---|---|
| `docs/TRACEABILITY.md` | Every requirement against its implementation and evidence |
| `docs/USER-GUIDE.md` | How to use the system, one guide per role |
| `DEMO.md` | Three demonstration scripts |
| `INTEGRATION.md` | Running the partner recognition service |

## Layout

```
db/migrations/001_schema.sql      18 tables, FK-complete
db/seeds/generate.js              regenerates the seed from the engine
scripts/seed-curriculum.js        loads units and characters
scripts/reset-progress.js         clears mastery and lesson progress
scripts/verify-step3.js           end-to-end check of the lesson module
server/src/engine/
  braille.js                      encoding, lookup, word <-> cells
  align.js                        Needleman-Wunsch, Levenshtein
  compare.js                      Hamming distance, error classification
  feedback.js                     learner and caregiver voices
server/src/gateway/
  recognition.js                  the only module that talks to the CV service
  adapter.js                      converts the partner module's response shape
  confidencePolicy.js             three-tier accept / review / reject
server/src/services/
  authService.js                  hashing, tokens, lockout
  progressService.js              mastery states and unit unlocking
  markingService.js               marking, mistake rows, drills, SM-2
  accessService.js                who may see whose record
  analyticsService.js             dashboard figures and the caregiver voice
server/src/repos/                 data access, each with an in-memory double
server/src/routes/                auth, users, learning, assignments, analytics
server/test/                      200 tests, each mapped to a Chapter 5 test case
client/src/
  api.js                          the only place the client calls the server
  auth.jsx                        session and accessibility preferences
  components/BrailleCell.jsx      one cell, drawn and described for screen readers
  components/MarkedResult.jsx     one submission's score, mistakes and advice
  components/Trend.jsx            accuracy over time, with the figures as a table
  pages/                          Login, Units, Unit, Character, Progress,
                                  Settings, Assignments, Assignment, Drills,
                                  TeacherDashboard, CaregiverDashboard
  styles.css                      WCAG 2.2 AA; light and high-contrast themes
```

## Opening it on a phone, or from another machine

**Same Wi-Fi.** `npm run client:lan` prints a second address —
`Network: http://192.168.x.x:5173/` — which a phone on the same network can
open. Only that port needs to be reachable; the API stays on localhost
because the dev server proxies `/api` from this machine.

Note the plain `npm run client -- --host` does **not** work: npm swallows the
flag before it reaches Vite, and the server quietly stays on localhost. That
is what `client:lan` exists for.

If the address refuses the connection, it is almost always Windows Firewall —
allow Node.js on **Private** networks. The phone must also be on the ordinary
network, not a guest one, since many routers isolate guest devices.

**One port, for a tunnel or a deployment.**

```
npm run build
npm run serve
```

`npm run build` produces `client/dist`, and from then on the API server
answers for both the pages and `/api` on port 4000 — one origin, no proxy, no
CORS. Deep links work: a reload of `/units` or a shared `/assignments/7` is
answered with the app, which then routes it. The static serving only switches
on when `client/dist` exists, so a checkout without a build is unaffected.

Then point a tunnel at 4000:

```
cloudflared tunnel --url http://localhost:4000
```

That prints a public `https://…trycloudflare.com` address. **Everything the
tunnel exposes is live**, so before opening one: set `ALLOW_TEST_ROUTES` and
`RESET_TOKEN_IN_RESPONSE` to anything but `true`, give `JWT_SECRET` a real
value, and remember the demo accounts all share one password. Close the
tunnel when you are done. There is no rate limiting on sign-in beyond the
per-account lockout.

A tunnel is for showing someone the system for an hour. It is not a
deployment, and real learners' photographs should not travel through one.

## Accessibility

Audited with axe-core across **17 screens in all three roles**: zero
violations against WCAG 2.0 A/AA, 2.1 A/AA and 2.2 AA. Re-checked at 200%
text with high contrast on (zero violations) and at 320px in every role (no
horizontal page scrolling).

The interface targets **WCAG 2.2 Level AA**, which for this project is a
requirement rather than a nicety — the learners are blind or partially sighted.

- Every Braille cell is one image with a text alternative naming its raised
  dots ("the letter r, dots 1, 2, 3 and 5"), so a screen reader says something
  useful instead of reading out six circles.
- Text scale (up to 200%) and high contrast are stored on the account, not in
  the browser, so they follow a learner to a shared machine (1.4.4).
- Mastery and lock states are carried in text, never by colour alone (1.4.1).
- Usable at 320px with no horizontal scrolling (1.4.10); verified at exactly
  320px.
- A skip link is the first tab stop; focus indicators are never removed (2.4.1,
  2.4.7); every control is at least 2.75rem, well over the 24px minimum (2.5.8).
- Errors are announced with `role="alert"`, saves with `role="status"` (3.3.1).
- Lessons, assignment word lists and marked feedback can be spoken, and
  results can be felt as a vibration (FR 1.10, 1.11, 2.5, 3.10, 4.7).
- A wide data table scrolls inside itself rather than widening the page, and
  its wrapper is focusable so it can be scrolled without a mouse (1.4.10,
  2.1.1).

Two findings came out of the audit and are fixed: a Braille cell used as
decoration carried `role="img"` with an empty name, and a visually hidden
label inside a table escaped its scroll container and added 62px of page
scroll at 320px.

## Three rules worth keeping

**The engine is the source of truth for Braille patterns.** `db/seeds/generate.js`
produces the seed SQL from `server/src/engine/braille.js`. Never hand-edit the
generated seed — change the engine and regenerate, so the database and the code
cannot disagree about what a character's dots are.

**Nothing except the gateway may import the recognition service.** That is what
lets the whole platform be developed against the stub and switched to the live
module by changing one environment variable.

**Every repository has an in-memory double.** Route tests run with no database,
which is what makes `npm test` a test of the logic rather than of the
developer's MySQL configuration. The doubles enforce the schema's NOT NULL
columns, because a field that was silently `undefined` in memory failed only
against a real database.

**A role grants nothing on its own.** `accessService.js` is the only place
that decides who may read whose record. A teacher reaches the learners in
their own classes and no others; a caregiver reaches the learners they are
linked to and no others. Every dashboard route goes through it.

**The API speaks camelCase.** Returning raw database rows from some endpoints
and shaped objects from others left the client guessing at field names, and a
wrong guess failed silently rather than loudly. TC-152 pins it.

**A dot pattern does not identify a character.** In Grade 1 Braille the digits
1 to 0 are the same cells as the letters a to j; ten of the forty-four
characters are ambiguous by pattern alone. Anything that attributes work to a
character resolves it by letter, and falls back to the pattern only with a
preference for letters.

## Three recognition modes

`RECOGNITION_MODE` in `.env` decides where a reading comes from. Nothing
downstream changes: the adapter, the confidence policy, the marker and the
feedback are the same in all three.

| Mode | Reading from | Needs the partner service |
|---|---|---|
| `stub` | a simulated read of the expected word | no |
| `replay` | a response his service really produced, matched by filename | no |
| `live` | his service, called with the photograph | yes |

`replay` exists because his service needs about 2.5 GB of Python
dependencies, which is a lot to install on a machine that only needs to show
the integration working. The recordings in `calibration/replay/` are verbatim
output from his service; tests TC-163 to TC-166 assert that replay and live
mark the same photograph identically. It will not answer for a photograph it
has no recording of — it refuses rather than returning another sheet's cells
— and it is never evidence about recognition accuracy. For that, run live.

## Switching to the live recognition module

Set `RECOGNITION_MODE=live` and `RECOGNITION_URL` in `.env`, then
`npm run verify:live -- "<path to a photo>"`. **See INTEGRATION.md** for how
to install and start the partner service, what its contract is, and what its
limits are.

This has been run end to end: a photograph of Braille sheet S014 went through
his detector, this gateway and the marker, and scored 6 of 6 in about 600 ms.
A photograph his quality check rejects comes back as a retake with no attempt
recorded against the learner.

In live mode the learner photographs their work: the assignment page asks the
server which mode it is in and shows a file picker instead of the stub's
scenario list. The photograph is written to the system temporary directory,
passed to the service, and deleted when the response goes out — learners'
photographs are not kept.

Nine tests (TC-154 to TC-162) exercise the live path against responses
captured from his running service, so the integration stays covered whether or
not the service is up.

**See DEMO.md** for a step-by-step demonstration script, including the cold
start warning that will otherwise cost you seventeen seconds in front of an
audience.

The partner decoder handles **lowercase a–z only** — no digits, punctuation or
capitals. Units 4 and 5 exist in the curriculum but cannot be demonstrated
end-to-end against the live module.
