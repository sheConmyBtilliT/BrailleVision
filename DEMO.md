# Demonstration scripts

Three versions, in order of how much has to work on the day.

| | Marks a photograph | Words nobody has photographed before | Needs his service running |
|---|---|---|---|
| **Demo A** — simulator | no | yes, but nothing is detected | no |
| **Demo B** — recorded readings | yes | **no** — four recorded sheets only | no |
| **Demo C** — live service | yes | **yes** | yes |

The middle column is the one that decides which to use. Only the live service
reads words it has not seen; replay answers from recordings matched to a
photograph by filename, and refuses anything else rather than guessing.

**Which to use.** Showing it to your supervisor or a moderator: **Demo B** —
the whole integration, a real photograph read by the recognition module and
marked by this one, with nothing to install. The reading is genuine, being
his service's own output captured by running it; what it skips is running the
detector at that moment.

Showing it to Tan Jun Yew, or demonstrating with freshly embossed words:
**Demo C**. He is the recognition half, and replay cannot show his detector
working on anything new.

Setup is the risky part, not the demonstration itself.

---

## Running order at a glance

Demo A, about 18 minutes. If you are cut short, the three steps in **bold**
are the ones that carry the project; drop the rest in the order listed.

| | Step | Time | What it shows |
|---|---|---|---|
| 1 | Frame it | 1 min | What the project is for |
| 2 | Say where the camera is | 30 s | Honesty about the simulator, before being asked |
| 3 | Lessons and the unlock rule | 2 min | Curriculum, 80% gating |
| **4** | **An assignment, marked** | **3 min** | **Alignment, dot-level feedback, two voices** |
| **4a** | **A cell the camera could not read** | **2 min** | **Confidence policy, and a bug your partner found** |
| 5 | Drills | 1 min | SM-2 spaced repetition |
| 6 | Progress and the three roles | 3 min | Analytics, access control |
| **6a** | **What the teacher controls** | **3 min** | **Drafts, one-learner work, hold and release** |
| 6b | On a phone | 1 min | Optional; the device it is really for |
| 7 | Accessibility | 1 min | Text size, contrast, vibration test |
| 8 | Close | 1 min | 223 tests, 63 of 64 requirements, and the gaps |

**If you have five minutes only:** step 4, then step 4a. That is the marking
engine and the confidence policy — the two things in this project that are
not standard web development.

**The one thing to rehearse out loud:** step 4a. It is the only part where
you explain a defect rather than a feature, and it is the part most likely
to be remembered.

---

# Demo A — without the recognition module

This is a complete demonstration. The only thing it cannot show is a real
photograph being read, and there is a good answer for that (see step 2).

## Before the room — 15 minutes

**1. Start both halves.**

```
npm run dev          # terminal 1 — must print "Recognition mode: stub"
npm run client       # terminal 2
```

**2. Prove it works before you trust it.**

```
npm run doctor           # database, migrations, curriculum, accounts
npm run reset:progress
npm run reset:attempts
npm run verify:step3     # 20 checks — lessons and unlocking
npm run reset:progress
npm run verify:step5     # 23 checks — marking, feedback, drills
npm run verify:review    # 15 checks — hold, review, release
```

Both scripts need a clean state, and `verify:step3` fails if the learner
already has progress — so reset before each. If you see 17 passed and 3
failed on step 3, that is the cause, not a fault.

`verify:step3` also needs `ALLOW_TEST_ROUTES=true` in `.env`. It ships
`false`, because the route it uses lets any learner unlock every unit. Turn
it on now and **turn it off before anyone else can reach the machine**.

**Which port.** Use **5173** for the demonstration. Port 4000 serves the
compiled copy in `client/dist`, which only changes when you run
`npm run build` — if a screen looks older than it should, that is why.

**3. Reset once more, then set up the assignments.** Sign in as
`teacher@demo.my` and go to the class dashboard. Create three things, in
this order — they set up steps 4, 5 and 6 of the script:

| Title | Words | Settings |
|---|---|---|
| `Week 1 — short words` | `cab, dad, bed` | leave everything default, **Create and publish** |
| `Week 2 — just for Aisyah` | `fig, hat` | under **Who is this for?** choose *Aisyah Rahman only*, then **Create and publish** |
| `Week 3 — checked first` | `cab, dad, bed` | tick **Hold results for me to review before the learner sees them**, then **Create and publish** |

Then fill in a fourth and press **Save as draft** instead: title
`Week 4 — not ready yet`, words `sun, map`. Leave it unpublished.

Sign out.

**4. Leave the browser on the sign-in page**, signed out, with the learner's
password ready to type.

## The demonstration

### 1. Frame it — 1 minute

Two modules, two students. Tan Jun Yew's reads Braille from a photograph.
Mine is everything else: the lessons, the assignments, the marking, the
feedback, the drills, and the dashboards for the three kinds of user.

### 2. Say where the camera is — 30 seconds

Say it now rather than being asked later.

The recognition module is a separate service. This system reaches it through
a single file, `gateway/recognition.js`, and nothing else in the codebase is
permitted to call it. That boundary is why the whole platform could be built
and tested for months before his service existed, and why switching between
the simulator and the real thing is one line in a configuration file.

Today you are seeing it on the simulator. The integration itself is written
and tested, and its tests run against responses captured from his service
actually running.

### 3. Lessons and the unlock rule — 2 minutes

Sign in as `aisyah@demo.my` / `braillevision`.

The unit list: unit one open, the rest locked. Read out what the locked unit
says — *"Master 8 more characters in Letters A to J to open this unit."*
Point out that it says what would open it rather than just "locked". That is
feed-forward from Hattie and Timperley: a learner needs to know what closes
the gap.

The rule is Bloom's mastery learning, gated at 80%, and the threshold is
stored per unit so it can be changed without touching code.

Open unit one and a character. Show the dot numbers and the tactile
description. Then the part that matters: every Braille cell on every screen
carries a text alternative naming its raised dots — "the letter c, dots 1 and
4" — because the learners are blind. A screen reader says something useful
instead of reading out six circles.

### 4. An assignment, marked — 3 minutes

This is the core of the project. Take your time here.

Open Assignments, then "Week 1 — short words". Show the three words.

Submit **"Written correctly"** first. Three of three.

Then submit **"One letter written wrongly"**. Two of three, and "cab" is
marked wrong. Read the feedback aloud:

- *"Cell 3: you wrote "f" but "b" was expected. Take out dot 4."*
- The written and expected cells are drawn side by side.
- *"Read the word "cab" aloud and ask for the dots in the "b" to be counted
  before punching — it needs 2 dots, not 3."*

Make the point that one classification produces two voices. The learner is
told which cell and which dot. A caregiver, who often cannot read Braille, is
told *"In "cab" an extra dot was punched, which turns "b" into "f"."* — no dot
numbers, because a dot number is not something they can act on.

Then submit **"A letter left out"**. Two of three again, and this is the one
to dwell on: **exactly one cell is reported missing, not three.** Without
sequence alignment, dropping a letter shifts everything after it and every
following cell is marked wrong. The marker uses Needleman–Wunsch so an
omission costs one error, not a cascade. That is the piece of the project
most worth a supervisor's attention.

### 4a. A cell the camera could not read — 2 minutes

**This is the strongest two minutes in the demonstration. Do not skip it.**

Submit the fourth option, **"A blurred cell the camera is unsure of"**.

Nothing is marked wrong. The reply says:

> *"cab" could not be read clearly enough to mark. It has not been counted
> against you. Your teacher will check it.*

Say what is happening and why it matters:

- The camera read that cell at 0.69 confidence, below the floor of 0.70.
- The word is **set aside**, not marked. The score is **2 of 2, not 2 of 3**
  — the unread word leaves the denominator entirely.
- No mistake is recorded against any character, and no drill is generated. A
  camera failure must not pollute the mastery record that every other
  feature reads from.
- The result is **held for the teacher** regardless of that assignment's own
  setting, because a reading the system could not complete needs a person.

Then say where it came from, because this is the part that lands:

> "My partner tested the integration and found this. His module read 'bank'
> correctly, but the 'b' came back at 0.694 confidence. My code dropped the
> cell and marked what was left, so 'bank' became 'ank' and the learner lost
> a mark for a photograph. The gap it left was indistinguishable from a
> letter they never wrote. It is fixed, it is in the report as defect 14,
> and five test cases hold it down."

An examiner who hears a student explain a bug a teammate found, say plainly
why it was wrong, and show the test that prevents it, has learned more about
the student than any feature tour.

### 5. Drills — 1 minute

Go to Drills. A drill has been generated from the letters that were actually
missed, ordered by how often each went wrong. Rate one "Easy" and show that
it is rescheduled with a date — SM-2 spaced repetition, so a character comes
back on a widening interval rather than every session.

### 6. Progress and the three roles — 3 minutes

Progress: the learner's own score history, average, and the characters worth
practising. Mastery was written by the marker, never by the learner — the
route that sets it directly is closed unless a test flag is on, because
otherwise a learner could unlock the whole curriculum with one request.

Sign out, sign in as `caregiver@demo.my`. The same figures, in sentences:
what the child has done, what is going wrong, what to practise. No dot
numbers anywhere.

Point out the restraint: below three attempts it refuses to report a trend at
all, and a series that swings about is reported as swinging rather than given
a direction. Scores of 0, 0, 100, 0 average out to "improving" while the most
recent attempt scored nothing, and telling a parent that under a 0% result is
misleading them with arithmetic.

Sign out, sign in as `teacher@demo.my`. One row per learner, with learners
who have done nothing still listed and marked "Not started" rather than 0% —
a teacher most needs to see the child who has not begun.

Then the access rule, which is the security point: a role grants nothing on
its own. A teacher reaches the learners in their own classes and no others; a
caregiver only those they are linked to. One file decides it, and the tests
include reintroducing the bug deliberately to prove they catch it.

### 6a. What the teacher controls — 3 minutes

Still signed in as the teacher, on the class dashboard. Three things, quickly.

**Drafts.** `Week 4 — not ready yet` sits in the table as a **draft** with a
**Publish** button beside it. Sign in as a learner in another tab: it is not
there. Publish it, reload the learner: now it is. Work can be prepared ahead
of the lesson without learners seeing it.

**One learner only.** `Week 2 — just for Aisyah` is marked *Aisyah Rahman
only*. Sign in as `aisyah@demo.my` — she sees it. Sign in as
`daniel@demo.my`, in the same class — he does not. Worth saying: the rule is
enforced in the database query, not by hiding a button, so it holds even if
somebody calls the API directly.

**Holding results back.** Open **Review**. Waiting there is the attempt on
`Week 3 — checked first`, plus the blurred one from step 4a.

Pick one. Change the score to something impossible — type `99` and save: it
refuses with *"The score must be a whole number between 0 and 3."* Set a
sensible mark, add a note, and press **Release**.

Then switch to that learner: the mark and the note are now there. Before you
released it, they were not — and nor was the figure on the caregiver's
dashboard or the learner's own Progress page.

That last point is worth one extra sentence, because it was a real bug:

> "Holding worked on the assignment page but the score still reached the
> caregiver through the dashboard, which defeats the point — a parent who
> can see the mark just tells the child. It is defect 13 in the report."

### 6b. If you have a phone to hand — 1 minute

Optional, and only if the laptop and phone are on the same network. Run
`npm run client:lan`, open the printed address on the phone, and sign in as
a learner. Every screen reflows to a phone; the camera option appears on the
submission page because a phone has one. This is the device the system is
actually for — a learner photographs their own sheet.

### 7. Accessibility — 1 minute

Go to Accessibility. Set text size to 200% and tick high contrast. The whole
interface rescales and recolours.

The detail worth saying: these are stored on the account, not in the browser,
so they follow a child to a shared machine at school. Sign out and back in to
show they persist.

Press **Test vibration now**. On a desktop it reports that the browser
accepted it and the machine has no motor. Worth one sentence: it used to say
*"this device cannot vibrate"*, which was a claim the page could not support
— all it can see is whether the browser offers the feature. It now reports
what actually happened, which separates a browser limitation from a fault.
Firefox, for instance, has withdrawn vibration support entirely.

### 8. Close — 1 minute

```
npm test            # 223 tests, no database and no recognition service needed
npm run traceability   # regenerates the requirement trace from the source
```

223 automated tests, each mapping to a test case in Chapter 5, plus 65
scripted end-to-end checks across the four `verify:` commands. The
traceability matrix is generated from the code rather than maintained by
hand, so it cannot drift: **63 of 64 functional requirements implemented**.

Then state the gaps before being asked. Doing this unprompted is worth more
than hoping nobody looks:

- **FR 1.3, log out, is partial.** The client discards the token, but a JSON
  Web Token is stateless, so a copy captured beforehand stays valid until it
  expires. Closing it needs server-side revocation or short-lived tokens.
- **Password reset works except delivery.** Tokens are generated, hashed,
  expired after 30 minutes and consumed once — but no mail server is
  configured, so the link is returned by the API instead of emailed.
- **Digits, punctuation and capitals cannot be read end to end**, because
  the partner decoder handles lowercase a–z. The curriculum and the marking
  engine handle all 44 characters; the limit is on the recognition side.
- **The accessibility result is automated only.** Zero violations from
  axe-core across 17 screens in all three roles is a necessary condition,
  not a sufficient one. No screen-reader user has tested it.
- **No blind or low-vision learner has used the system.** The pedagogy is
  argued from the literature in Chapter 2, not demonstrated in use.

## If something fails

**The unit list shows everything unlocked, or the locked-unit moment falls
flat.** The learner has progress from an earlier run. `npm run reset:progress`
and reload.

**The assignment has no attempts left.** `npm run reset:attempts`, then
recreate the assignment as the teacher.

**A dashboard is empty.** The caregiver is linked to Aisyah only, by design.
Signed in as the caregiver you see Aisyah; Daniel returns a refusal, which is
the access rule working.

**Nothing loads at all.** Check both terminals are running and that MySQL is
started. `npm run doctor` names whatever is missing in two seconds.

**A feature you know exists is not on screen.** You are on port 4000, which
serves the compiled copy. Either run `npm run build` and reload, or switch
to port 5173.

**`verify:step3` fails every check.** Either the accounts are missing — run
`npm run seed:users` — or `ALLOW_TEST_ROUTES` is not `true` in `.env`.

**The Review queue is empty when you expect something.** Only work from an
assignment you ticked *Hold results* reaches it, plus anything with an
unread cell. An ordinary assignment releases its marks immediately, which is
correct behaviour rather than a fault.

**The whole thing goes wrong five minutes before you start.** Run these in
order and you are back to the state the script assumes:

```
npm run reset:progress
npm run reset:attempts
npm run seed:curriculum
npm run seed:users
npm run doctor
```

Then recreate the four assignments from the table in setup step 3.

---

# Demo B — a real photograph, without the partner service

Identical to Demo A up to the assignment, then the marking is driven by a
photograph instead of a chosen scenario.

## Before the room — 15 minutes

**1. Set the mode.** In `.env`:

```
RECOGNITION_MODE=replay
```

Nothing else. No Python, no partner service.

**2. Start both halves.** `npm run dev` must print `Recognition mode: replay`.

**3. Reset and set up the assignment.** As `teacher@demo.my`, create one
titled "Sheet S014 — line one" with the words `five, ducks, swim, by, the,
bank`. Those are the words actually written on the sheet you will upload;
if they do not match, the marker reports mistakes that are not there.

**4. Find the photographs.** They are in `calibration/replay/sheets/`.
`S014_C01.jpg` is a clean sheet, `blurry image.jpg` is one the quality check
rejects.

## What changes in the script

Run Demo A's steps 1 to 3 unchanged, then:

### 4. An assignment, marked from a photograph — 4 minutes

Open the assignment. The page offers a file picker rather than a list of
scenarios — it asks the server which mode it is in.

Say what is on screen before anyone reads it aloud: the page states that this
is a recorded reading, that the recognition service is not running, and that
everything after the reading is live. Say the same in your own words. Being
the one to point it out is worth more than being asked about it.

Then upload `S014_C01.jpg`. About a second later: **6 of 6 words correct,
85.8% average confidence.**

- That confidence is his detector's figure, carried through unchanged.
- The notice says seventeen more words were found than the assignment asked
  for. The sheet holds twenty-three; it marked the six requested and said so.
- Those six words were read from a photograph, with no hand correction.

Then upload `blurry image.jpg`: *"Part of the writing is cut off. Fit the
whole page inside the guides."* His service returned the code
`braille_at_crop_edge` and the learner never sees it. **No attempt was
recorded** — refresh and show the count unchanged. A camera failure must not
consume one of a learner's three attempts.

### 4b. Checking the photograph before spending an attempt — 2 minutes

Choose `S014_C01.jpg` again but press **Check the photo first** instead of
Send. A table appears showing what the camera read, word by word, with a
**Clear?** column.

This is where the confidence policy becomes visible rather than theoretical:

- A cell the camera could not read is shown **in place** as a red underlined
  `?`, not as a count buried in a summary.
- A cell it read less confidently is underlined with a dotted rule.
- Neither relies on colour alone — a question mark and an underline carry
  the same information, because a learner with limited colour vision has to
  be able to act on it too.

Say why it exists: a doubtful cell is exactly the thing a better photograph
fixes, and finding out after marking is too late. Nothing is recorded by a
preview and no attempt is consumed.

If a phone is to hand, this is also the moment for one more sentence: a
photograph taken on a phone is saved in the browser the instant it is
chosen, so it survives the page reloading when the camera app closes —
which Android does routinely.

### The question you will get

*"How do I know this is real and not hard-coded?"*

Three answers, in increasing strength. The responses in
`calibration/replay/` are verbatim JSON from his service, including fields
this system never reads. The gateway refuses a photograph it has no recording
for rather than returning another sheet's cells — upload any other image and
watch it refuse. And tests TC-163 to TC-166 assert that replay and live
produce the same marking from the same photograph, which is checked by
running both.

Then continue with Demo A's steps 5 to 8.

---

# Demo C — with the live recognition service

This is the only mode that marks **words nobody has photographed before**. The
simulator invents a read; replay answers from four recorded sheets. Only the
live service reads whatever is actually on the paper.

## Before the day — do this first, not on the morning

**Install his service.** See `INTEGRATION.md`. It needs PyTorch, torchvision,
OpenCV and Ultralytics — about 2.5 GB — and it is far and away the most
likely thing to eat the session if left until the last moment. His trained
weights are already in his repository, so there is nothing to train.

His repository stays in **its own folder**, not inside this one. It is a
separate service you start on port 8000; this system talks to it over HTTP.

Do a complete dry run by yourself before anyone is watching.

## Before the room — 20 minutes

**1. Start the recognition service.** In his `Development` folder, with the
virtual environment active, from `scripts`:

```
python -m uvicorn recognition_api:app --host 127.0.0.1 --port 8000
```

Wait for `Application startup complete`, then check
`http://127.0.0.1:8000/health` says ok.

**2. Warm the detector. Do not skip this.** The first recognition after
startup takes about **17 seconds** — the model loads lazily on the first
image. Every call after takes about **0.6 seconds**. If the first photograph
of your demonstration is also the first the service has ever seen, you will
stand in silence for seventeen seconds and it will look broken.

Warm it by sending one photograph and throwing the result away, through his
own demo page at `http://127.0.0.1:8000/` or by running `verify:live` below.

**3. Switch this system over.** In `.env`, change the mode — you are probably
on `replay`:

```
RECOGNITION_MODE=live
RECOGNITION_URL=http://127.0.0.1:8000
```

Restart `npm run dev`. It must print `Recognition mode: live`.

**4. Check everything at once.**

```
npm run doctor
```

Then the live path end to end. The sample sheets ship with this repository in
`calibration/replay/sheets/`, so you do not need his folder for this:

```
npm run verify:live -- "calibration/replay/sheets/S014_C01.jpg" "calibration/replay/sheets/blurry image.jpg"
```

Seven checks should pass.

> `npm run verify:step5` reports **10 checks in live mode, not 23**. The
> thirteen it skips cover mistakes, feedback and drills, and they cannot run
> against a photograph of correctly written Braille — there is no mistake in
> it. That is expected, not a failure.

**5. Reset to a clean state.**

```
npm run reset:attempts
npm run reset:progress
```

**6. Set the assignment.** The words must match what is written on the sheet
you will photograph. For `S014_C01.jpg` the first line reads *five ducks swim
by the bank*. Create it as the teacher, publish it, and have the page open
before you begin.

**7. Have the fallback ready.** If the service dies, `RECOGNITION_MODE=replay`
and a restart puts you back on the recorded sheets with nothing else changed;
`stub` gets you arbitrary words without a photograph. Know where `.env` is.

## Setting words nobody has photographed before

This is the thing only live mode can do, and the part with a constraint that
is not software: **somebody has to emboss the words first.** A slate, a
stylus, a fresh sheet. The system cannot conjure a photograph of "cat mouse";
it needs paper with "cat mouse" on it.

Three rules about that paper, each of which will spoil the demonstration if
missed:

- **Lowercase a to z only.** His decoder does not read digits, capitals or
  punctuation, so units 4 and 5 cannot go live.
- **The assignment's words must be the sheet's words, in the same order,
  starting from the first word on the page.** The mapping is by position: the
  first word read is marked against the first word set. A heading, a
  different order or a skipped word shifts everything, and the result looks
  like a marking failure when it is a mismatch.
- **More words on the page than the assignment asks for is fine** — the
  extras are reported and ignored. Fewer is fine too; the missing ones mark
  as missing.

**To show drills, the sheet needs a deliberate mistake in it.** Drills are
built from characters actually got wrong, so a correctly written sheet
produces none — correctly, but it looks like an empty feature. Emboss one
word with a wrong letter on purpose, or show drills from stub mode instead.

---

## The demonstration

### 1. Frame it — 1 minute

Two modules, two students. His reads Braille from a photograph. Mine is
everything else: lessons, assignments, marking, feedback, drills, and the
dashboards for the three kinds of user. What you are about to see is the two
joined.

Say plainly that this is the first time the two halves are being shown
together, and that until last week this system ran against a stub. That is
worth saying rather than hiding — it leads directly into the architecture
point, which is the strongest thing you have.

### 2. Show the two services — 1 minute

Put his terminal and yours side by side. His prints a line per request;
yours printed `Recognition mode: live` at startup.

The point to make: **nothing in my system calls his service except one file.**
`gateway/recognition.js` is the only module permitted to. That is why the
whole platform could be built and tested for weeks before his service was
ever available, and why switching between the two is one line in a
configuration file.

### 3. The learner submits a photograph — 3 minutes

Sign in as `aisyah@demo.my`, open the assignment, and show the words.

Point out that the page is offering a file picker. In stub mode this same
page offers a list of simulated scenarios instead; the page asks the server
which mode it is in and changes accordingly.

Choose the photograph and send. About a second later: **6 of 6 words correct,
85.8% average confidence.**

Three things to draw attention to:

- The confidence figure is his detector's, carried through unchanged.
- The notice saying seventeen more words were found on the page than the
  assignment asked for. The sheet holds twenty-three words; the assignment
  asked for six. It marked the six and said so rather than failing or
  silently marking the wrong thing.
- Every word was read correctly from a photograph, with no hand correction.

### 4. The retake path — 2 minutes

This is the part a supervisor is most likely to probe, so show it rather than
describe it.

Submit the blurry photograph. It comes back: *"Part of the writing is cut
off. Fit the whole page inside the guides."*

Then make the real point. His service returned the machine-readable reason
`braille_at_crop_edge`; the learner is never shown that. And **no attempt was
recorded.** A learner gets three attempts at an assignment, and a camera
failure must never consume one, nor appear in their history as a mistake they
made. Refresh the page and show the attempt count unchanged.

That rule is enforced on the server, not in the interface.

### 5. The threshold decision — 2 minutes

This is your strongest technical story, because it is a judgement you made
against real evidence rather than a feature you implemented.

He proposed a confidence cutoff of 0.80. Working from the confidence arrays
he sent for sheet S014, two things became clear. His score is the minimum
across a cell's accepted dots, so it is biased against denser cells — a
one-dot cell scores around 0.90 where a five-dot cell scores around 0.84,
even when both are read correctly. And on that sheet every one of 102 cells
was decoded correctly, yet a 0.80 cutoff would have flagged cells in all
three photographs.

So the floor sits at 0.70, with a review band above it, and the lowest
correctly-read cell on that sheet was 0.7765 — a margin of about 0.077.

If asked to prove it: test TC-160 asserts that at 0.80 some cells of a
perfectly decoded sheet are thrown away. The decision is evidence in the
repository, not a sentence in the report.

**Then tell the second half of the story, because it is the better half.**
Having set the floor at 0.70, a cell below it was dropped from the sequence
and the remaining cells were marked as they stood. Tan Jun Yew found what
that meant in practice: his module read "bank" correctly, the "b" came back
at 0.694, and my marker scored it "ank" — a missing cell, and the learner
lost a mark for a photograph. The gap left by the dropped cell was
indistinguishable from a letter never written.

A word holding an unreadable cell is now set aside: not marked, removed from
the denominator, and held for the teacher to confirm. "bank" scores 5 of 5,
not 5 of 6. It is defect 14 in Chapter 5, and TC-221 to TC-225 hold it down.

If he is in the room, say that he found it. It costs nothing and it is true.

### 6. Where it does not reach — 1 minute

Say this before you are asked.

His decoder handles lowercase a to z. No digits, no punctuation, no capitals.
Units 4 and 5 exist in the curriculum and work against the stub, but cannot be
demonstrated end to end against the live module. Live assignments are
lowercase words.

The photograph here is one of his test sheets rather than a learner's. The
pipeline does not care, but it is honest to say so.

### 7. Close — 2 minutes

`npm test` — 162 tests, no database and no recognition service needed. Eight
of them (TC-154 to TC-162) exercise the live path against responses captured
from his running service, so the integration stays covered whether or not his
service is up.

---

## If something fails

**The first photo hangs.** Cold start. Wait it out, say what is happening,
and warm the detector next time.

**His service is unreachable.** The error names the URL it tried. Set
`RECOGNITION_MODE=replay` to fall back to the recorded sheets, or `stub` for
arbitrary words without a photograph. Restart after either; nothing else
changes.

**A submission is refused for having no photograph.** The server is in live
mode and received no file. Check that the page is showing a file picker
rather than the scenario list; if it is not, the client did not see the mode
and a refresh fixes it.

**Words come back wrong.** Check the assignment's words actually match the
sheet being photographed, **in the same order and starting from the first
word on the page**. The mapping is positional, so one extra word at the start
shifts every comparison. This looks exactly like a recognition failure and
almost never is one.

**"No recorded reading for ..."** You are still in `replay`, not `live`.
Replay only answers for the four recorded sheets. Check `.env` and that
`npm run dev` printed `Recognition mode: live`.

**Drills are empty after a live submission.** Expected: the sheet was written
correctly, so there was no mistake to drill. Use a sheet with a deliberate
error, or show drills from stub mode.

---

## Questions likely to be asked

**"What happens when the camera is wrong rather than the learner?"**
Three tiers. Above the review band a cell is marked normally. Between the
floor and the band it is marked but flagged for confirmation. Below the floor
it is not marked at all — it is reported, never guessed. And a photograph his
quality check rejects is not an attempt.

**"Why not just trust his confidence score?"**
Because it is structurally blind to a missed dot. If the detector misses one
dot of a cell, the remaining dots may still form a valid letter, and the
score is computed over the dots it did accept — so a cell that lost a dot can
report *higher* confidence than one that did not. The score is useful for
ranking, not for deciding correctness on its own. That is why the policy has
three tiers rather than one cutoff.

**"Did you write the computer vision?"**
No. That is his module and his training. Mine is the application: the Braille
engine, the marking, the feedback, the data model and the three interfaces,
plus the integration you have just seen.

**"How much of this is finished?"**
The learner path, the marking and feedback, the three dashboards and the live
integration all work. Not done: password reset, which needs an email channel;
the accessibility audit; and digits, punctuation and capitals end to end,
which wait on his decoder.
