# Important Code

A guide to the code worth showing during the FYP demonstration.

This is written for one purpose: when a supervisor or moderator says *"show me
where you did that"*, you can open the right file and say something true about
it in one sentence. Each entry gives the file path, what the code does, the
requirement it satisfies, and the one thing worth saying out loud.

Line numbers are correct for this build. If you change the code, the function
names will still find it — search for those rather than scrolling to a line.

**Read this first:** the single most important thing to be able to explain is
*why marking aligns before it compares* (Section 2) and *why recognition
confidence is treated as teaching information rather than a model detail*
(Section 4). Those two are what make this project more than a CRUD
application, and they are where the interesting questions will come from.

---

## 1. The Braille engine — the part with no dependencies

**`server/src/engine/braille.js`**

| | |
|---|---|
| **Function** | Encodes Grade 1 Unified English Braille. Converts a printed word into the dot patterns that form the answer key, and converts patterns back into characters. |
| **Key code** | `encodeWord()` at line 121; `describeDots()` at line 82 |
| **Requirements** | FR 3.2 (answer key generated automatically), FR 3.3 (teacher preview), FR 2.4 (tactile description) |

A cell is a six-character bit string where index 0–5 maps to dots 1–6, so the
letter `f` (dots 1, 2, 4) is `"110100"`.

**What to say:** "The teacher types the words in print and the Braille answer
key is generated from them. If the key were typed in Braille by hand, one
mistake in the key would be marked against every learner in the class."

**Expect a question about:** the number sign. Digits 1–0 share their dot
patterns with letters a–j, so ten of the forty-four characters are ambiguous
from the pattern alone. `encodeWord` emits a number sign (dots 3-4-5-6) before
a run of digits. This ambiguity caused a real defect — see Section 9.

---

## 2. Alignment — why a single omission does not cascade

**`server/src/engine/align.js`**

| | |
|---|---|
| **Function** | Needleman–Wunsch global alignment over cell sequences. Decides which submitted cell corresponds to which answer-key cell *before* anything is judged right or wrong. |
| **Key code** | `align()` at line 38 |
| **Requirements** | FR 4.1 (compare submission against key), FR 4.5 (position of each incorrect cell) |

**What to say:** "If a learner leaves out one cell in the middle of a word, a
straight position-by-position comparison reports every cell after it as wrong.
The learner made one mistake and would be told they made six. Aligning first
means an omission costs one error."

**Demonstrate it:** the word `gift` written as `git` is reported as one missing
cell, not three wrong ones. That is test case TC-09.

The scoring is dot-aware: two cells differing by one dot score better than two
unrelated cells, so the aligner prefers pairing a near-miss over opening a gap.
That is what keeps `braillf` matched against `braille` cell-for-cell instead of
being torn apart into insertions and deletions.

---

## 3. Classification and feedback — the pedagogical core

**`server/src/engine/compare.js`**

| | |
|---|---|
| **Function** | Compares two aligned cells dot by dot and classifies the difference into one of six types. |
| **Key code** | `classifyCell()` at line 60; `ErrorType` at line 29 |
| **Requirements** | FR 4.4 (classify each difference), FR 4.5 (identify position) |

The decision is made by separating dots that were punched and should not have
been from dots that should have been punched and were not:

| Error type | Condition |
|---|---|
| `missing_dot` | dots omitted, none added |
| `extra_dot` | dots added, none omitted |
| `wrong_dot_position` | equal numbers added and omitted |
| `wrong_character` | unequal numbers added and omitted |
| `missing_cell` / `extra_cell` | produced by the alignment, not this function |

**What to say:** "The difference between a wrong dot position and a wrong
character is not cosmetic. A learner who punched the right number of dots in
the wrong places has made a spatial error, and the advice they need is
different."

**`server/src/engine/feedback.js`**

| | |
|---|---|
| **Function** | Turns one classified error into two different explanations from a single source. |
| **Key code** | `learner()` at line 37; `caregiver()` at line 65 |
| **Requirements** | FR 4.6 (written explanation naming dots to add or remove), FR 4.7 (same text is read aloud) |

The same mistake, twice:

- **Learner:** `Cell 3: you wrote "f" but "b" was expected. Take out dot 4.`
- **Caregiver:** `In "cab" an extra dot was punched, which turns "b" into "f".`

**What to say:** "This is the feature that lets a parent who has never read
Braille take part in home practice. TC-15 fails the build if Braille
terminology ever appears in the caregiver wording, so it is enforced by test
rather than by my own discipline."

That is a strong answer. Be ready to open `server/test/engine.test.js` and show
TC-15.

---

## 4. Confidence policy — the part examiners find most interesting

**`server/src/gateway/confidencePolicy.js`**

| | |
|---|---|
| **Function** | Decides, for every cell the camera read, whether it may be marked, should be flagged for the teacher, or must not be marked at all. |
| **Key code** | `disposition()` at line 70; `applyPolicy()` at line 87 |
| **Requirements** | FR 4.2 (flag cells below threshold), FR 4.3 (prompt a retake) |

Three outcomes, not two:

| Confidence | Outcome | Meaning |
|---|---|---|
| below 0.70 | `UNREADABLE` | excluded from marking entirely — **not** marked wrong |
| 0.70 – 0.80 | `REVIEW` | marked, but flagged for the teacher to confirm |
| above 0.80 | `MARK` | marked without qualification |

**What to say:** "A camera misread is not a learner mistake. If a blurred cell
is recorded as an error, the learner is penalised for a photograph and the
mastery data that every other feature depends on is corrupted. So a cell below
the floor is excluded, not marked wrong."

**The strongest thing you can say in the whole demonstration:**

> "Tan Jun Yew's handoff proposed a single cutoff of 0.80. Rather than adopt
> it, I analysed three captures of sheet S014 — 306 cell readings, every one
> decoded correctly. A flat 0.80 would have rejected 10 correct cells. The
> 0.70 floor rejects none. The lowest correct reading, 0.7765, is held in the
> source as a constant and asserted by TC-61 to TC-63, so the threshold cannot
> later be raised past it without the test suite failing."

The file header records the full calibration data. The evidence is in
`calibration/` and plotted as Figure 5.3 in the report.

---

## 5. Integration with Tan Jun Yew's module

**`server/src/gateway/recognition.js`**

| | |
|---|---|
| **Function** | The only file that knows how to reach the recognition service. Supports three modes: `stub`, `replay` and `live`. |
| **Key code** | `recogniseSubmission()` at line 247; `#callLive()` performs the multipart POST |
| **Requirements** | FR 4.2, FR 4.3 |

| Mode | Behaviour | Use it when |
|---|---|---|
| `stub` | Simulates a reading, with selectable fault scenarios. No photograph needed. | Showing marking and feedback with no dependency on the other module |
| `replay` | Answers from a response the live service genuinely produced, matched to the uploaded photo by filename. | Showing the **real** integration on a machine with no Python |
| `live` | Calls the running service with the photograph. | Full end-to-end |

**What to say about replay:** "This is not a simulation. These are responses
his service really produced, byte for byte — I diffed replay output against
live output and they are identical. It means I can show the real integration
without needing PyTorch installed on the demonstration machine."

**`server/src/gateway/adapter.js`**

| | |
|---|---|
| **Function** | Normalises his response format into this project's. His module returns cells as integer arrays; this project uses six-character bit strings. Confidence has been observed on both a 0–1 and a 0–100 scale, so it is normalised too. |
| **Key code** | `adaptRecognitionResponse()` at line 82 |

**What to say:** "Rather than asking either side to change its format, I
absorbed the difference at the boundary. TC-24 and TC-25 fix the conversion, so
a change on either side of the contract is caught immediately."

---

## 6. Marking and drills

**`server/src/services/markingService.js`**

| | |
|---|---|
| **Function** | Drives the marking of a whole submission, records each mistake against the right character, and schedules follow-up practice. |
| **Key code** | `markSubmission()` at line 103; `scheduleNext()` at line 186 |
| **Requirements** | FR 4.1, FR 4.8 (record mistakes), FR 4.9 (generate drills), FR 4.10 (widening intervals) |

`scheduleNext()` is SM-2 spaced repetition. A failed character resets to one
day; a succeeding one moves 1 → 6 → interval × ease factor, with the ease
factor floored at 1.3 so a repeatedly failed character cannot crowd out
everything else.

**What to say:** "Drills are built from the characters this learner actually
keeps confusing, not from a fixed list, and they are spaced so a mastered
character stops consuming practice time."

---

## 7. Progression and unit gating

**`server/src/services/progressService.js`**

| | |
|---|---|
| **Function** | Works out which units are unlocked, what mastery state each character is in, and where a learner should resume. |
| **Key code** | `unlockedUnits()` at line 105 |
| **Requirements** | FR 2.x (lessons and progression) |

A unit opens at 80 per cent mastery of its predecessor. When it is locked, the
reason is stated in words rather than greyed out silently:

> *"Master 8 more characters in Letters A to J to open this unit."*

**What to say:** "Progression is gated so learners build on secure foundations,
and when something is locked the system says exactly what is needed to open
it."

---

## 8. Security and access control

**`server/src/services/authService.js`**

| | |
|---|---|
| **Function** | Sign-in, failed-attempt counting and account lockout. |
| **Key code** | `MAX_FAILED_ATTEMPTS = 3` (line 17), `LOCKOUT_MINUTES = 15` (line 18), lockout applied at line 59 |
| **Requirements** | FR 1.2 (log in) |

Passwords are hashed with bcrypt at 10 rounds and the hash is never returned to
the client. Three failed attempts lock the account for 15 minutes with HTTP
423. An unknown email is refused in the same shape as a wrong password, so the
response cannot be used to discover which accounts exist.

**`server/src/services/accessService.js`**

| | |
|---|---|
| **Function** | Decides who may see whose data. |
| **Key code** | `mayViewLearner()` at line 31; `mayManageClass()` at line 61 |

**What to say:** "Access is decided in the service layer, not in the interface.
A caregiver reaches only the learners they are linked to and a teacher only
their own classes, so hiding a button is not what keeps the data private."

**Be ready for this question — it is the honest weak point.** FR 1.3, log out,
is partial. The client discards the token, but a JSON Web Token is stateless,
so a copy captured beforehand stays valid until it expires (12 hours). Closing
it needs a server-side revocation list or short-lived tokens with refresh.
Say this plainly; it is in the report as the single partial requirement, and
a moderator who finds it after you claim 64 of 64 will trust nothing else.

---

## 9. Defects worth volunteering

Examiners respond well to a student who can explain a bug they found. Three are
worth having ready. All are in Table 5.25 of the report.

**The letter/digit collision.** Marking a letter credited mastery to the
Numbers unit. Cause: digits 1–0 share dot patterns with letters a–j, so
resolving the character from the pattern alone was ambiguous for ten of the
forty-four characters. Fix: the expected letter is carried through from the
answer key rather than re-derived. Migration `002` adds
`mistake.expected_letter`. Tests TC-116 to TC-119.

**The review queue that could never fill.** The teacher's review queue was
always empty. The column existed, the screen worked, the endpoint worked — but
no code path ever set `release_feedback` to false, so every result was released
the instant it was marked. All 216 tests passed throughout, because the
repository that writes submissions and the one that reads the queue are
separate in-memory test doubles that share no state.

> **What to say:** "A passing test suite is evidence about the code that was
> tested, not about the feature a user would try. I found this by following my
> own written test plan as a user, not by running the suite. It is why
> `npm run verify:review` exists — it drives that path against the real
> database, where the two repositories are the same database."

That answer is worth more than a clean result, because it shows you understand
the limits of your own testing.

**The vacuous feedback message.** Feedback once read *"it needs 3 dots, not
3"*. A wrong-position error has equal dot counts by definition, so a
count-based message was meaningless. Now wrong-position errors describe
placement instead. TC-120, TC-121.

---

## 10. Evidence you can run live

| Command | What it proves | Output |
|---|---|---|
| `npm test` | The engine, policy, scheduling and routes behave as specified | 216 passing |
| `npm run verify:step3` | Curriculum, locking and mastery against the real database | 20 checks |
| `npm run verify:step5` | Assignment → submission → marking → feedback → drill | 23 checks |
| `npm run verify:review` | Hold a result → review queue → correct → release → learner sees it | 15 checks |
| `npm run verify:live` | A real photograph through the recognition gateway | 7 checks |
| `npm run traceability` | Regenerates the requirement trace from the source | 63 of 64 |
| `npm run doctor` | Pre-flight: database, migrations, seed data, accounts | reports failures by name |

**Run `npm run doctor` before the demonstration.** It catches an unseeded
curriculum or a stopped database in two seconds, which is the difference
between a confident start and five minutes of silence.

---

## 11. Two traps that have already cost time

**The stale build.** Port 4000 serves the *compiled* client from
`client/dist`, which only changes when you run `npm run build`. Port 5173
serves live source. A feature you just added will appear to be missing on port
4000 until you rebuild. This has caused a false bug report once already — if
something looks older than it should, check the port before you debug.

**Test routes.** `ALLOW_TEST_ROUTES=true` enables a route that sets mastery
directly. It is useful for setting up a demonstration without working through
all 44 characters, and it lets any learner unlock every unit. It ships `false`
in `.env.example`. Turn it on for setup, turn it off before anyone else can
reach the machine.

---

## Suggested demonstration order

1. **Learner journey** — units, a locked unit and its stated reason, a
   character page with dots and tactile description.
2. **Teacher sets an assignment** — type words in print, show the generated
   answer key (FR 3.2). This is where the automation becomes visible.
3. **Learner submits** — in `replay` mode with a real photograph, so what
   follows is genuine recognition output.
4. **The marked result** — cell-level feedback, then switch to the caregiver
   view of the same mistake. This contrast lands well.
5. **Drills** — generated from that mistake.
6. **Teacher review** — hold a result, correct the mark, release it.
7. **Analytics** — class error rates and learners needing support.
8. **Evidence** — `npm test` and `npm run traceability` in a terminal.

Keep the confidence calibration story (Section 4) for the questions. It is the
best thing you have and it is wasted if you rush it during the walkthrough.
