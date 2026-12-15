# BrailleVision — user guide

Three guides, one for each kind of account. Start with the one that matches
how you sign in.

Everyone signs in at the same place. If you have forgotten your password,
choose **I have forgotten my password** on the sign-in page.

---

# For learners

## Finding your way around

The links along the top are Units, Assignments, Drills, Progress and
Accessibility. Every screen has a **Skip to main content** link as the first
thing you reach with the Tab key, so you do not have to tab through the menu
each time.

## Setting the system up for yourself

Open **Accessibility** first. You can make the text up to twice its normal
size, turn on high contrast, have lessons and feedback read aloud, and turn
on vibration for right and wrong answers.

These are saved to your account, not to the computer. If you sign in on a
different machine — at school, say — your settings come with you.

## Learning the characters

**Units** lists the five units. Unit 1 is open from the start. A locked unit
tells you what would open it, for example "Master 8 more characters in
Letters A to J to open this unit". You need 80% of a unit's characters before
the next one opens.

Open a unit and you get every character in it. A unit you have already
started offers **Carry on from** the last character you worked on.

On a character's page you get:

- the cell drawn large with its dots numbered
- which dots are raised, in words — "dots 1, 4 and 5"
- how the character should feel under your finger
- **Read this aloud**, if you would rather hear it

Dots 1, 2 and 3 run down the left of the cell, and 4, 5 and 6 down the right.

Move between characters with the **Previous** and **Next** buttons or with
the left and right arrow keys. **Mark as learned** when you are done with one;
it stays marked when you come back.

Two different things are tracked for each character, and the unit grid shows
both. **Mastered, Learning, Needs work** or **Not started** is earned from how
you actually write the character in assignments. A green **✓ learned** is you
saying you have studied it. Ticking one does not change the other.

## Assignments

**Assignments** lists the work your teacher has set, with how many attempts
you have left.

Open one and you get the words to write. **Read the word list aloud** reads
them out. Write them on your slate, then photograph your work and attach the
photograph.

**Check the photo first** is worth using. It shows you what the camera read
without marking anything and without using up an attempt. If it has misread
your work, take the photograph again before sending.

If the photograph cannot be read at all — a page cut off at the edge, say —
you are asked to take it again, and **that does not count as an attempt**. A
camera problem is never counted against you.

## Your result

You get your score, then for each word you got wrong: which cell, what you
wrote, what was expected, and what to change. For example *"Cell 3: you wrote
'f' but 'b' was expected. Take out dot 4."* Both cells are drawn side by side,
and **Read my result aloud** reads the whole thing.

A word counts only if every cell in it is right.

## Drills

When you get characters wrong, a drill is made from them — the ones you got
wrong most often, first. After each drill say how it went. A character you
found easy comes back in a few days; one you got wrong comes back tomorrow.

## Progress

Your scores over time, how many characters you have mastered, your practice
streak, and which characters are worth working on.

---

# For parents and caregivers

Sign in and you land on your learner's page.

## What you see

A few sentences in plain language: how much work they have sent in, how the
most recent piece went, how many characters they have learned, and whether
their accuracy is going up, going down, holding steady, or swinging about.

If there is not enough work yet to tell, it says so rather than guessing.

**You do not need to read Braille to use this page.** Nothing here mentions
dot numbers. Instead of "dot 4 is missing" you are told *"an extra dot was
punched, which turns 'b' into 'f'"*.

**What to practise** lists the few characters giving the most trouble.
Working on those three is far more use than going over the whole alphabet.

**Accuracy so far** is a chart, with the same figures in a table underneath
for anyone using a screen reader.

## Writing to the teacher

**Write to the teacher** sends a message to the teacher of your learner's
class. You can see what you have sent and whether it has been read.

## Adding another learner

**Link another learner** adds a second child by their email address.

---

# For teachers

Sign in and you land on the class dashboard.

## The class

One row per learner: characters mastered, attempts made, average accuracy.
A learner who has not started shows **Not started** rather than 0%, so you
can tell the difference between a bad score and no score.

**Learners who may need help** lists anyone who has not started, whose
average has fallen below 50%, or who has sent nothing for a fortnight — with
the reason, because each needs a different response.

**Hardest characters for this class** ranks characters by error *rate*, not
by how many mistakes there were. A character that appears in every assignment
collects the most mistakes just by being common; the rate finds the ones that
are actually difficult. Characters tried fewer than five times are left out.

**Download class report (CSV)** gives you the table as a spreadsheet.

## Adding learners

**Add a learner to this class** takes the learner's email address. They must
already have an account.

## Setting work

**Set an assignment** takes a title and the words, separated by commas. You do
not type any Braille — the answer key is generated from the words, which is
why it cannot disagree with what the lessons teach.

Use lowercase letters only. The recognition module does not read digits,
punctuation or capitals yet.

**Answer key** against any assignment shows the key spelled out in dot
numbers, so you can check it without reading Braille.

**Delete** removes an assignment. If learners have already answered it you
are told how many and asked again, because deleting takes their work and
marks with it.

## Marking

Work is marked automatically and released to the learner straight away.

**Review** lists anything not yet released. For each one you can change the
mark, add a note, and release it. A changed mark records who changed it.

## Messages

**Messages** holds what caregivers have written to you, with the learner each
one is about.

---

# When something goes wrong

**"That reset link has expired."** Reset links last thirty minutes and work
once. Ask for another.

**Your account is locked.** Three wrong passwords locks an account for
fifteen minutes. Wait, or reset your password — a reset clears the lock.

**A photograph will not read.** Fit the whole page in the frame, keep it flat,
and avoid shadows across the paper. A rejected photograph never costs you an
attempt.

**A unit will not open.** Read what the locked unit says — it tells you how
many more characters you need in the unit before it.

**The page will not load at all.** Both halves of the system have to be
running: the API and the web app. Ask whoever set it up, or see `README.md`.
