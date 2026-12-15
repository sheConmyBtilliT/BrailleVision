# Manual test plan

A full pass over the system by hand, in the three roles, in all three
recognition modes. Written to be worked through in order: later sections
depend on data earlier ones create.

Allow about 90 minutes for a complete pass, or 30 for Part A and B alone.

Every expected result below was taken from the running system, not from the
specification — so where a message is quoted, that is the exact text.

---

## How to record results

Put a date and a tester name at the top of a copy of this file, then mark
each step **pass**, **fail** or **n/a**, and write what you actually saw
beside anything that is not a pass. "Looks wrong" is a useful result; say
what you expected instead.

Note that **learner user IDs are not stable** — re-seeding changes them. Sign
in by email throughout, and never trust an ID from a previous run.

---

## Part 0 — Preparation

| | Step | Expected |
|---|---|---|
| 0.1 | `npm run doctor` | Every line `ok`. Anything `FAIL` names its fix; do that first and run again. |
| 0.2 | `npm test` | `# pass 209`, `# fail 0` |
| 0.3 | Set `RECOGNITION_MODE=stub` in `.env` | — |
| 0.4 | `npm run dev` (terminal 1) | prints `Recognition mode: stub` |
| 0.5 | `npm run client` (terminal 2) | Vite on 5173 |
| 0.6 | `npm run reset:progress` then `npm run reset:attempts` (terminal 3) | row counts printed |

**The accounts.** All six use the password `braillevision`.

| Email | Role | Notes |
|---|---|---|
| `aisyah@demo.my` | learner | in Class 3B; Puan Siti is linked to her |
| `daniel@demo.my` | learner | in Class 3B |
| `nurul@demo.my` | learner | in Class 3B |
| `kumar@demo.my` | learner | in Class 3B |
| `caregiver@demo.my` | caregiver | Puan Siti, linked to Aisyah **only** |
| `teacher@demo.my` | teacher | Mr. Ten, owns Class 3B |

**The curriculum.** U1 Letters A to J (10), U2 Letters K to T (10),
U3 Letters U to Z (6), U4 Numbers (10), U5 Punctuation (8). Every unit
unlocks at 80%.

---

## Part A — Signing in and accounts

| | Step | Expected |
|---|---|---|
| A1 | Open the app signed out | Sign-in page, with a "I have forgotten my password" link |
| A2 | Press Tab once | Focus lands on **Skip to main content**, visibly |
| A3 | Sign in as `aisyah@demo.my` with `wrongpassword`, three times | Each is refused; the third locks the account |
| A4 | Try the correct password now | Refused: *"Too many failed attempts. Try again in 15 minutes."* |
| A5 | **Forgotten password** → enter `aisyah@demo.my` | "If that email address has an account, a reset link has been created for it." Plus, because `RESET_TOKEN_IN_RESPONSE=true`, a warning and a **Continue to set a new password** link |
| A6 | Enter an address with no account | **Identical** message, and **no** link. If the two replies differ, that is a fail: it would let someone discover which children have accounts |
| A7 | Follow the link, set `a-new-password` twice | "Your password has been changed", then it returns you to sign in |
| A8 | Sign in with `a-new-password` | Works — and the lockout from A3 is gone |
| A9 | Go back and re-use the same reset link | "That reset link has already been used." |
| A10 | Reset again back to `braillevision` | Works. Leave it on this for the rest of the plan |

---

## Part B — Learner: lessons

Signed in as **Aisyah**.

| | Step | Expected |
|---|---|---|
| B1 | Units | Five units. U1 open; U2–U5 locked |
| B2 | Read the U2 lock text | Exactly: *"Master 8 more characters in Letters A to J to open this unit."* |
| B2a | Read the U4 lock text | *"Master 5 more characters in Letters U to Z…"* — U3 holds only 6 characters, and 80% of 6 rounds up to 5. A different number here means the threshold arithmetic has changed |
| B3 | Press the disabled **Locked** button on U2 | Nothing happens |
| B4 | Open U1 | 10 tiles, a–j, each with its Braille cell and a state |
| B5 | Check the resume button | **Start with "a"** — nothing has been done yet |
| B6 | Open "c" | Heading *The letter c*; dots spelled out; "How it feels"; large cell with numbered dots |
| B7 | Confirm the dots for "c" | **dots 1 and 4** — the top row, both columns |
| B8 | Press the **right arrow key** | Moves to "d" |
| B9 | Press the **left arrow key** twice | Back through "c" to "b" |
| B10 | On "a", check Previous | Disabled — nothing precedes it |
| B11 | On "j", check Next | Disabled — nothing follows it |
| B12 | On "b", press **Mark as learned** | The sentence changes to "You have marked this one as learned", the button disables and reads **Marked as learned** |
| B13 | Go to U1, then back into "b" | **Still marked.** If it has reverted, that is the bug fixed on 10 December returning |
| B14 | Look at "b" in the U1 grid | Shows its mastery state **and** a green **✓ learned** beneath. Mastery must not be replaced by the word "Learned" |
| B15 | Back on U1, check the resume button | Now **Carry on with "a"** — the first character not finished |
| B16 | Mark a, b, c as learned, then check again | **Carry on with "d"** — it moves |
| B17 | Try to open U2 directly by typing `/units/U2` in the address bar | Refused with the lock reason. The server enforces this, not just the interface |

---

## Part C — Learner: assignment, marking, drills (stub mode)

Sign in as **the teacher** in a second browser, or sign out and back in.

| | Step | Expected |
|---|---|---|
| C1 | Teacher → Set an assignment: title `Week 1 test`, words `cab, dad, bed` | "…published with 3 words" |
| C2 | Try to create one with the word `café` | Refused: *"café" contains a character the curriculum does not cover.* |
| C3 | Teacher → **Answer key** against Week 1 test | Three words, each with its dots spelled out in words |
| C4 | Sign in as **Aisyah** → Assignments | Week 1 test, with attempts remaining |
| C5 | Open it | The three words listed, and a **Read the word list aloud** button |
| C6 | Choose **Written correctly**, send | **3 of 3 words correct** |
| C7 | Choose **One letter written wrongly**, send | **2 of 3.** "cab" wrong, the other two right. If you get 0 of 3, you are on an old build |
| C8 | Read the learner message | Exactly: *Cell 3: you wrote "f" but "b" was expected. Take out dot 4.* |
| C9 | Read the suggestion | *…it needs 2 dots, not 3.* If it says "needs 3 dots, not 3", that is a regression |
| C10 | Look at the two cells drawn | Written and expected, side by side |
| C11 | Choose **A letter left out**, send | 2 of 3, and **exactly one cell reported missing** — not three. This is the sequence alignment; a cascade of three is a fail |
| C12 | Choose **A blurred cell the camera is unsure of**, send | Accepted, with a notice about a cell the camera was unsure of |
| C13 | Drills | At least one drill, naming the letters actually missed |
| C14 | Judge the drill list | **Two wrong submissions produce two separate drills for the same letter.** Decide whether that is acceptable; it is arguably noise. Record your view |
| C15 | Rate a drill **Easy** | "Saved. This comes back on <date>." — tomorrow's date |
| C16 | Rate one **I got it wrong** | Also reschedules, to tomorrow |
| C17 | Progress | Characters mastered, average, a chart, and the figures repeated in a table underneath |
| C18 | Keep submitting until attempts run out | The form is replaced by "You have used all N attempts" |

---

## Part D — Caregiver

Signed in as **Puan Siti** (`caregiver@demo.my`).

| | Step | Expected |
|---|---|---|
| D1 | After signing in | Lands on **My learners**, showing Aisyah |
| D2 | Read the report | Plain sentences: work sent in, most recent score, characters learned, direction of travel |
| D3 | **Search the whole page for the text "dot"** | Should not appear with a number. A caregiver who cannot read Braille cannot act on "dot 4" |
| D4 | Check the trend wording | With few attempts it should say there is not enough work yet, rather than claiming a direction |
| D5 | What to practise | The few characters giving most trouble |
| D6 | The chart | Also present as a table beneath it |
| D7 | Write to the teacher, send | "Sent to Mr. Ten Shai Cheong." |
| D8 | Look at "What you have sent" | Your message, with "not read yet" |
| D9 | **Try to reach Daniel.** In the address bar: `/learners/<Daniel's id>` is not a page, so instead confirm the dashboard offers **only Aisyah** | Daniel must not be reachable. Puan Siti is linked to Aisyah only |
| D10 | **Link another learner** → `daniel@demo.my` | Succeeds; Daniel now appears in the chooser. Undo afterwards if you want a clean state |

---

## Part E — Teacher

Signed in as **Mr. Ten**.

| | Step | Expected |
|---|---|---|
| E1 | After signing in | Lands on **Class dashboard**, not Units |
| E2 | Check the navigation | Class, Review, Messages, Accessibility. **No** Units, Assignments or Drills |
| E3 | The class table | Four learners: Aisyah, Daniel, Nurul, Kumar |
| E4 | Learners who have done nothing | Show **Not started**, not 0% |
| E5 | Learners who may need help | Lists those not started, below 50%, or silent for a fortnight — each **with a reason** |
| E6 | Hardest characters for this class | Ranked by error **rate**. Characters tried fewer than five times are excluded |
| E7 | **Download class report (CSV)** | A file downloads; open it. One row per learner, commas inside names quoted |
| E8 | **Add a learner to this class** → an email with no account | *"No learner account was found for that email."* |
| E9 | Messages | Puan Siti's message, naming Aisyah |
| E10 | **Mark as read** | The state changes |
**Before E11, create something to review.** The Review queue only ever holds
work the teacher chose to check first. An ordinary assignment releases its
marks the moment they are computed, so the queue stays empty — that is correct
behaviour, not a fault.

| | Step | Expected |
|---|---|---|
| E11a | Set an assignment of three words. Tick **Hold results for me to review before the learner sees them**, then **Create and publish** | The confirmation ends *"Results will wait in Review."* and the row in **Your assignments** reads *published / results held for review* |
| E11b | Sign in as a learner, open it, send an attempt | *"Your work has been sent — your teacher is checking it."* **No score anywhere**, and **Past attempts** shows *"Waiting for your teacher"* |
| E11c | Back as the teacher, open **Review** | The learner's attempt is listed, with the mark the system gave it |
| E12 | Change a mark and save | Accepted; the new mark is recorded against you |
| E13 | Try a mark above the total | *"The score must be a whole number between 0 and 3."* |
| E14 | Add a note and **Release** | Confirmed. The queue empties, and the learner now sees the mark and the note |
| E15 | **Delete** an assignment with submissions | Warns how many submissions would be lost and asks again |
| E16 | Confirm the deletion | Deleted, and gone from the list |
| E17a | Fill the form in and press **Save as draft** | *"… saved as a draft. Learners cannot see it until you publish it."* The table shows it as **draft** with a **Publish** button |
| E17b | Sign in as a learner | The draft must **not** appear |
| E17c | As the teacher, press **Publish** on that row | Confirmed. The learner, on reloading, now sees it |

| E18a | Set an assignment, and under **Who is this for?** choose one learner instead of *Everyone in this class* | The confirmation names that learner, and the row in **Your assignments** reads *that learner only* |
| E18b | Sign in as the learner you chose | They see it |
| E18c | Sign in as a different learner **in the same class** | They must **not** see it |

If you would rather check the whole hold-and-release path without clicking
through it, `npm run verify:review` drives it end to end against the database
and prints 15 checks.

---

## Part F — The partner recognition module

### F1 — Replay (no Python needed)

Set `RECOGNITION_MODE=replay`, restart `npm run dev`.

| | Step | Expected |
|---|---|---|
| F1.1 | Teacher: assignment `S014` with words `five, ducks, swim, by, the, bank` | published |
| F1.2 | Learner opens it | A **file picker**, not the scenario list, plus a "Recorded reading" note |
| F1.3 | **Check the photo first** with `calibration/replay/sheets/S014_C01.jpg` | Lists what was read. **No score anywhere** |
| F1.4 | Confirm attempts | Unchanged — a preview must not cost an attempt |
| F1.5 | Send the same photograph | **6 of 6**, around 85.8% average confidence |
| F1.6 | Read the notice | 17 more words were on the page than the assignment asked for |
| F1.7 | Send `blurry image.jpg` | Exactly: *"Part of the writing is cut off. Fit the whole page inside the guides."* |
| F1.8 | Check attempts after the blurry one | **Unchanged.** A camera failure must never cost a learner an attempt. This is the single most important check in Part F |
| F1.9 | Send any other image, e.g. a screenshot | Refused by name: *No recorded reading for "…". Recorded sheets: S014_C01, S014_C02, S014_C03, blurry image.* It must never answer with another sheet's cells |

### F2 — Live (needs his service)

Follow `INTEGRATION.md` to install, then `DEMO.md` Demo C.

| | Step | Expected |
|---|---|---|
| F2.1 | Start his service, wait for `Application startup complete` | `http://127.0.0.1:8000/health` says ok |
| F2.2 | **Send one throwaway photograph to warm it** | First call ~17 s; every one after ~0.6 s |
| F2.3 | Set `RECOGNITION_MODE=live`, restart | prints `Recognition mode: live` |
| F2.4 | `npm run verify:live -- "calibration/replay/sheets/S014_C01.jpg" "calibration/replay/sheets/blurry image.jpg"` | 7 passed. Run it **from the project root**; relative paths are resolved from where you run it, and the script says which path it tried if it cannot find the file. It also accepts `RECOGNITION_MODE=replay`, so you can run this check without starting the Python service |
| F2.5 | Repeat F1.5 through F1.8 through the interface | Same results, now computed live |
| F2.6 | **A sheet nobody has photographed.** Emboss new lowercase words, set an assignment with exactly those words in that order, photograph and send | Marked correctly. This is the only mode that can do this |
| F2.7 | Deliberately set the assignment words in the wrong order | Marked wrong. Confirms the mapping is positional — useful to have seen once, so you recognise it in the room |
| F2.8 | `npm run verify:step5` in live mode | **10 checks, not 23.** Expected: the skipped ones need a mistake, and a correct sheet has none |

---

## Part G — Accessibility, speech and haptics

| | Step | Expected |
|---|---|---|
| G1 | Accessibility → text size **200%** | The whole interface scales |
| G2 | Tick **high contrast** | Dark background, light text, throughout |
| G3 | Visit four or five screens at that setting | Nothing clipped, overlapping or unreadable |
| G4 | Sign out and back in | **Both settings persist** — they are on the account, not the browser |
| G5 | Reset both to normal | — |
| G6 | Tick **Read lessons and feedback aloud**, open a character | It is spoken on arrival |
| G7 | Press **Read this aloud** | Speaks: letter, dots, how it feels |
| G8 | On an assignment, **Read the word list aloud** | Reads the words in order |
| G9 | Submit something wrong, press **Read my result aloud** | Reads the score and the mistakes — **not** the correct words |
| G10 | Tick **Vibrate on right and wrong answers** on a **desktop** | Nothing happens. Expected — no motor. It must not error |
| G10a | On a **phone**, press **Test vibration now** under that tick box | One of three answers, and each means something different — see below |

**Reading the result of G10a.** The page cannot feel the phone, so the button
reports only what the browser told it. The three answers are:

| What it says | What it means | What to do |
|---|---|---|
| *This browser does not offer vibration at all* | The browser has no Vibration API. Every browser on iPhone and iPad is in this group, and some privacy-focused Android browsers remove it | Try Chrome on the same phone. If Chrome buzzes, the first browser removed the feature and there is nothing to fix in the system |
| *The browser has vibration but refused this request* | Chrome requires you to have tapped the page before it will vibrate | Tap the page, press the button again |
| *The browser accepted it* and you still feel nothing | The browser did its part; the phone silenced it | Check Do Not Disturb, battery saver, and the phone's own touch-feedback strength — on many Android phones that slider is separate from the ringtone one and can sit at zero |

Only the middle one would be a fault in this project.

> **If you cannot see that tick box at all**, you are looking at a stale build,
> not a missing feature. Port 4000 serves the *compiled* copy in `client/dist`,
> which only changes when you run `npm run build`. Port 5173 serves the source
> and updates as you save. So either run `npm run build` and reload port 4000,
> or use port 5173 while testing. This catches people out more than once — if
> any screen below looks older than it should, check the port first.

| | Step | Expected |
|---|---|---|
| G11 | The same on an **Android phone** | A short buzz on marking something learned. If nothing is felt, run **G10a** before recording a defect — it says whether the browser or the phone stopped it |
| G12 | The same on an **iPhone** | Nothing. No browser on iOS offers the Vibration API, because they all use WebKit underneath. Record it; do not treat it as a defect to fix |
| G13 | Narrow the browser to about **320px** | No sideways scrolling of the page on any screen |
| G14 | The teacher class table at 320px | The **table** scrolls sideways, the page does not |
| G15 | Tab through a whole screen | Focus always visible; nothing reachable only by mouse |

### G16 — On a real phone

`npm run client:lan`, then open the `Network:` address it prints.

| | Step | Expected |
|---|---|---|
| G16.1 | The sign-in page on the phone | Readable without zooming |
| G16.2 | Open an assignment in replay or live mode, tap the photo field | **The camera opens**, not a file browser |
| G16.3 | Photograph a Braille sheet and send | Marked. Note how long the upload took |
| G16.3b | Submit work in which the camera reads a cell below the confidence floor (stub mode: choose the **low_confidence** scenario) | The word holding that cell is **not** marked wrong. The reply says it could not be read clearly, names the word, confirms it is not counted against you, and states the attempts remaining. The score denominator excludes it |
| G16.3c | As the teacher, open **Review** | That submission is waiting, even though the assignment was not set to hold results. A reading the system could not complete is always confirmed by a person |
| G16.3d | Before submitting, press **Check the photo first** | Doubtful cells are shown in place: a cell below the floor appears as a red, underlined **?**, a cell in the review band is underlined with a dotted rule, and a "Clear?" column counts them per word |
| G16.3a | Photograph a sheet, and if the page reloads on returning from the camera | The photograph is still attached, labelled *"kept from before the page reloaded"*. Send it as normal |
| G16.4 | Units, Progress, Drills | Usable one-handed; every button comfortably tappable |

**Why G16.3a exists.** On a phone the camera app takes the whole screen, and
the page is left in the background. Coming back, it is sometimes reloaded
rather than resumed: Android reclaims memory from backgrounded tabs, and the
Vite development server refreshes a page whose connection to it dropped while
the tab was away. The page cannot prevent either, so instead the photograph is
written to the browser's own storage the moment it is chosen, and put back
after a reload.

If you are testing over the development server on port 5173 and see frequent
reloads, try the built copy on port 4000 as well — the development server adds
a live-reload channel that the built copy does not have. A photograph should
survive either way, but it is worth knowing which one you were on.

---

## Part H — Things that should fail

Confirming the guards work is as important as confirming the features do.

| | Step | Expected |
|---|---|---|
| H1 | As a learner, open `/class` | Bounced to your own home page |
| H2 | As a learner, open `/review` | Bounced |
| H3 | As a caregiver, open `/class` | Bounced |
| H4 | Stop `npm run dev`, leave the page open, click about | "Cannot reach the server. Is it running?" — not a blank screen |
| H5 | Restart it and reload | Everything works again, still signed in |
| H6 | In replay mode, send a sheet with the wrong assignment words | Everything marked wrong. Expected, and worth seeing once so you can tell it apart from a recognition failure |

---

## After the pass

Run `npm run reset:progress` and `npm run reset:attempts` to put the demo
data back to a clean state. If you deleted assignments or changed passwords,
`npm run seed:users` restores the accounts.

**Anything that failed**, write down: which step, what you expected, what you
saw, and the exact error text or a screenshot. The step number is the most
useful part — Part C failing means something different from Part F failing.
