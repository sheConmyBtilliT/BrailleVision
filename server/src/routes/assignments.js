/**
 * Assignment, submission and marking routes (Modules 3 and 4).
 *
 * The submission path is the one that matters:
 *
 *   capture -> recognition gateway -> confidence policy -> marking -> feedback
 *
 * Two rules are enforced here rather than in the client, because they are the
 * safety properties the project claims:
 *
 *  1. A submission the confidence policy sends back for a retake writes NO
 *     attempt record. A camera failure must never enter a learner's history
 *     as a learner mistake.
 *
 *  2. Cells the policy judges unreadable are not marked at all. They are
 *     reported to the learner, not guessed at.
 */

import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { requireAuth, requireRole, wrap } from '../middleware/auth.js';
import { encodeWord, describeDots } from '../engine/braille.js';
import { applyPolicy, disposition, DEFAULT_POLICY } from '../gateway/confidencePolicy.js';
import {
  markSubmission, mistakeRows, drillCharacters, scheduleNext, dueDate,
} from '../services/markingService.js';
import { masteryStateFor } from '../services/progressService.js';

/**
 * Where an uploaded photograph is put before it is recognised.
 *
 * The temporary directory, not the project folder: the file is needed only
 * for the length of one recognition call and is deleted afterwards. Keeping
 * learners' photographs on disk would be storing pictures of children's
 * schoolwork for no reason.
 */
const upload = multer({
  dest: path.join(os.tmpdir(), 'braillevision-uploads'),
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    cb(null, /^image\/(jpe?g|png|webp|bmp)$/i.test(file.mimetype));
  },
});

/* Accepts either a photograph or a JSON body, so the same route serves the
   live service and the stub without the client needing two code paths. */
const acceptImage = (req, res, next) =>
  upload.single('image')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'That photo is larger than 20 MB. Try a smaller one.' });
    }
    return res.status(400).json({ error: `The photo could not be read: ${err.message}` });
  });

const policyFromEnv = () => ({
  hardFloor: Number(process.env.CONFIDENCE_HARD_FLOOR ?? DEFAULT_POLICY.hardFloor),
  reviewBand: Number(process.env.CONFIDENCE_REVIEW_BAND ?? DEFAULT_POLICY.reviewBand),
});

export function assignmentRoutes({ assignments, learning, recognition, secret }) {
  const router = Router();
  const auth = requireAuth(secret);

  /* ── Teacher: create and publish ──────────────────────────────────── */

  /* FR 3.1-3.3 — create an assignment with its answer key. The key cells are
     generated from the engine, never typed in, so the answer key and the
     lesson can never disagree about a letter's dots. */
  router.post('/assignments', auth, requireRole('teacher'), wrap(async (req, res) => {
    const { title, words, classId = null, unitId = null, dueDate: due = null,
            maxAttempts = 3, releaseFeedback = true, publish = false,
            learnerId = null } = req.body ?? {};

    if (!title || String(title).trim().length < 2) {
      return res.status(400).json({ error: 'Give the assignment a title.' });
    }
    if (!Array.isArray(words) || words.length === 0) {
      return res.status(400).json({ error: 'Add at least one word.' });
    }

    const cleaned = [];
    for (const raw of words) {
      const word = String(raw ?? '').trim().toLowerCase();
      if (!word) return res.status(400).json({ error: 'A word cannot be blank.' });
      let cells;
      try {
        cells = encodeWord(word);
      } catch {
        return res.status(400).json({
          error: `"${word}" contains a character the curriculum does not cover.`,
        });
      }
      cleaned.push({ word, cells });
    }

    const assignmentId = await assignments.create({
      classId, createdBy: req.user.userId, unitId, title: String(title).trim(),
      dueDate: due, maxAttempts, status: 'draft',
      /* FR 4.13 — a teacher can hold results back for review rather than
         letting them go straight to the learner. Without this the review
         queue could never contain anything, because every result was
         released the instant it was marked. */
      releaseFeedback,
      /* FR 3.6 — null means the whole class; an id means this learner only. */
      learnerId: learnerId ? Number(learnerId) : null,
    });
    for (const [i, w] of cleaned.entries()) {
      await assignments.addWord(assignmentId, w.word, i, w.cells);
    }
    if (publish) await assignments.publish(assignmentId);

    res.status(201).json({
      assignmentId, words: cleaned.map((w) => w.word),
      status: publish ? 'published' : 'draft',
      releaseFeedback: releaseFeedback !== false,
      learnerId: learnerId ? Number(learnerId) : null,
    });
  }));

  router.post('/assignments/:id/publish', auth, requireRole('teacher'), wrap(async (req, res) => {
    const a = await assignments.byId(Number(req.params.id));
    if (!a) return res.status(404).json({ error: 'No such assignment.' });
    if (Number(a.created_by) !== Number(req.user.userId)) {
      return res.status(403).json({ error: 'That is not your assignment.' });
    }
    await assignments.publish(a.assignment_id);
    res.json({ ok: true, status: 'published' });
  }));

  router.get('/assignments/mine', auth, requireRole('teacher'), wrap(async (req, res) => {
    const rows = await assignments.createdBy(req.user.userId);
    res.json({
      assignments: rows.map((a) => ({
        assignmentId: a.assignment_id,
        title: a.title,
        status: a.status,
        classId: a.class_id,
        dueDate: a.due_date,
        maxAttempts: a.max_attempts,
        releaseFeedback: a.release_feedback !== 0,
        learnerId: a.learner_id ?? null,
      })),
    });
  }));

  /* ── Learner: see and submit ──────────────────────────────────────── */

  router.get('/assignments', auth, wrap(async (req, res) => {
    const rows = await assignments.publishedFor(req.user.userId);
    res.json({
      assignments: rows.map((a) => ({
        assignmentId: a.assignment_id,
        title: a.title,
        dueDate: a.due_date,
        maxAttempts: a.max_attempts,
        attempts: Number(a.attempts ?? 0),
        attemptsLeft: Math.max(0, a.max_attempts - Number(a.attempts ?? 0)),
      })),
    });
  }));

  router.get('/assignments/:id', auth, wrap(async (req, res) => {
    const id = Number(req.params.id);
    const a = await assignments.byId(id);
    if (!a || a.status !== 'published') {
      return res.status(404).json({ error: 'No such assignment.' });
    }
    const key = await assignments.answerKey(id);
    const past = await assignments.submissionsFor(id, req.user.userId);
    res.json({
      assignment: {
        assignmentId: a.assignment_id, title: a.title,
        dueDate: a.due_date, maxAttempts: a.max_attempts,
      },
      /* The words are shown — this is a transcription exercise, not a spelling
         test. The learner knows what to write; the skill is writing it. */
      words: key.map((w) => w.word_text),
      /* FR 4.13 — an unreleased result shows no score here either. The row
         itself stays, so the learner can see the attempt was received and
         how many they have left; only the mark waits. */
      attempts: past.map((s) => {
        const held = s.released === 0 || s.released === false;
        return {
          submissionId: s.submission_id,
          attemptNo: s.attempt_no,
          held,
          score: held ? null : (s.score_awarded ?? null),
          totalWords: held ? null : (s.total_words ?? null),
        };
      }),
    });
  }));

  /**
   * FR 3.6-3.9, 4.1-4.6 — submit an attempt and mark it.
   *
   * `scenario` drives the stub while the partner module is unavailable:
   * perfect, substitution, omission, low_confidence. With RECOGNITION_MODE=live
   * it is ignored and the real service is called with imagePath.
   */
  router.post('/assignments/:id/submissions', auth, acceptImage, wrap(async (req, res) => {
    const id = Number(req.params.id);
    const { scenario = 'perfect' } = req.body ?? {};
    /* An uploaded file wins; imagePath is kept for the verification scripts,
       which point at photographs already on disk. */
    const uploaded = req.file?.path ?? null;
    const imagePath = uploaded ?? req.body?.imagePath ?? null;

    /* Delete the uploaded photograph once the response has gone out, whatever
       the outcome. Hung on the response rather than placed after the route:
       Express does not run later middleware once a handler has replied, so a
       cleanup step put there would never have fired and every submitted photo
       would have stayed in the temp directory. */
    if (uploaded) {
      res.on('finish', () => { fs.unlink(uploaded).catch(() => {}); });
      res.on('close', () => { fs.unlink(uploaded).catch(() => {}); });
    }

    /* A clear refusal beats a 500. Live mode needs a photograph, and the
       commonest way to meet this is a client still sending stub scenarios. */
    const needsPhoto = recognition.mode === 'live' || recognition.mode === 'replay';
    if (needsPhoto && !imagePath) {
      return res.status(400).json({
        error: 'This assignment is marked from a photograph. Attach one and send again.',
      });
    }

    const a = await assignments.byId(id);
    if (!a || a.status !== 'published') {
      return res.status(404).json({ error: 'No such assignment.' });
    }

    const attemptNo = await assignments.nextAttemptNo(id, req.user.userId);
    if (attemptNo > a.max_attempts) {
      return res.status(409).json({
        error: `You have used all ${a.max_attempts} attempts for this assignment.`,
      });
    }

    const key = await assignments.answerKey(id);
    if (!key.length) return res.status(409).json({ error: 'This assignment has no answer key.' });

    /* One recognition call for the whole submission. The gateway hides the
       difference between a stub that synthesises a word at a time and a real
       service that reads an entire photographed sheet at once. */
    let read;
    try {
      read = await recognition.recogniseSubmission({
        expectedWords: key.map((w) => w.word_text), scenario, imagePath,
        /* Replay matches on the name the learner's file had, not the random
           name multer gave it on disk. */
        originalName: req.file?.originalname ?? imagePath,
      });
    } catch (err) {
      /* A recognition failure is not a server fault, and the learner needs to
         know which it was: an unreadable photo, or the service being down. */
      return res.status(502).json({ error: err.message });
    }

    if (read.rescan) {
      /* Rule 1: nothing is written. The attempt did not happen. */
      return res.status(422).json({
        retake: true,
        error: read.messages?.[0] ?? 'The photo could not be read. Please take it again.',
        reasons: read.reasons ?? [],
      });
    }

    const submittedByIndex = new Map();
    const allCells = [];
    const notices = [];
    let confidenceSum = 0, confidenceCount = 0;

    if (read.extraWords) {
      notices.push(
        `${read.extraWords} more word${read.extraWords === 1 ? ' was' : 's were'} found on the ` +
        `page than this assignment asks for. Only the first ${key.length} ` +
        `${key.length === 1 ? 'was' : 'were'} marked.`
      );
    }

    /* Words holding a cell the camera could not read. These are set aside
       rather than marked, because dropping the cell and marking what is left
       turns a camera failure into a learner mistake. */
    const unreadIndexes = new Set();

    for (const [index, word] of key.entries()) {
      const policy = applyPolicy({ rescan: false, cells: read.words[index] ?? [] }, policyFromEnv());

      if (policy.unreadable.length > 0) {
        unreadIndexes.add(index);
        const n = policy.unreadable.length;
        notices.push(
          `"${word.word_text}": ${n} cell${n === 1 ? '' : 's'} could not be read clearly, `
          + 'so this word has not been marked. It is not counted against you.'
        );
        continue;
      }

      if (policy.notice) notices.push(`${word.word_text}: ${policy.notice}`);

      const cells = policy.markable;
      submittedByIndex.set(index, cells.map((c) => c.pattern));

      /* The position stored is the cell's place within THIS word, which is its
         index in the markable list. The adapter's own `index` and `column` are
         positions on the whole sheet and would not line up with the answer
         key once an unreadable cell has been dropped. */
      cells.forEach((c, position) => {
        allCells.push({ wordIndex: index, position, pattern: c.pattern,
          confidence: c.confidence });
        confidenceSum += c.confidence;
        confidenceCount++;
      });
    }

    const marked = markSubmission(key, submittedByIndex, unreadIndexes);
    const overall = confidenceCount ? confidenceSum / confidenceCount : 0;

    const submissionId = await assignments.createSubmission({
      assignmentId: id, learnerId: req.user.userId, attemptNo, imagePath,
      overallConfidence: Math.round(overall * 10000) / 100,
    });
    await assignments.addRecognisedCells(submissionId, allCells);

    /**
     * A result with an unread word waits for the teacher, whatever the
     * assignment says.
     *
     * The teacher's "hold for review" setting is a choice about this
     * assignment. An unread word is different: the system is saying it could
     * not read part of the page, so somebody has to look before the mark
     * stands. Releasing it automatically would publish a score computed from
     * an incomplete reading. This is the confirmation step rather than a
     * retake, because the rest of the page was read perfectly well and making
     * the learner photograph it again would throw that away.
     */
    const heldForUnread = marked.wordsUnread > 0;
    const released = a.release_feedback !== 0 && !heldForUnread;

    const resultId = await assignments.createResult({
      submissionId, scoreAwarded: marked.scoreAwarded,
      totalWords: marked.totalWords, released,
    });
    await assignments.addMistakes(resultId, mistakeRows(marked));

    /* FR 3.15 — recompute which attempt counts. Ties go to the earlier one:
       a learner who scored 3 of 3 on attempt one and again on attempt three
       should be credited with having got it right the first time. */
    await assignments.refreshBestAttempt(id, req.user.userId);

    /* Mastery: a character the learner wrote correctly moves toward mastered,
       one they got wrong moves back. Driven by the marking, never by the
       learner — which is why the self-set mastery route is gone. */
    await updateMastery(learning, req.user.userId, marked);

    /* A drill is generated only when there is something to drill. */
    let drillId = null;
    const toDrill = drillCharacters(marked);
    if (toDrill.length) {
      const index = await characterIndex(learning);
      const ids = toDrill.map((d) => index.resolve(d.letter, d.pattern)?.character_id).filter(Boolean);
      if (ids.length) {
        drillId = await assignments.createDrill(req.user.userId, ids,
          { nextDueAt: dueDate(1), intervalDays: 1 });
      }
    }

    /* FR 4.13 — when the teacher has chosen to check results first, the
       marking is stored but NOT sent back. Spreading `marked` here would
       have handed the learner the score and every per-word comment at the
       moment of submitting, which is exactly what holding is meant to
       prevent; GET /submissions/:id already refuses an unreleased result,
       so this closes the other door. The drill id is withheld for the same
       reason: being pushed straight into a drill tells the learner they got
       something wrong before the teacher has looked. */
    if (a.release_feedback === 0 || heldForUnread) {
      return res.status(201).json({
        submissionId, attemptNo, held: true, notices,
        /* Why it is being held, so the learner is not left guessing. An
           unread word is the system's failure to read the page, not a
           decision the teacher made about this assignment, and saying so is
           the difference between "your teacher is checking" and "the camera
           missed a letter, so your teacher is checking". */
        heldReason: heldForUnread ? 'unread' : 'teacher',
        wordsUnread: marked.wordsUnread,
        unreadWords: marked.words.filter((w) => w.unread).map((w) => w.expectedWord),
        totalWords: marked.totalWords,
        attemptsLeft: Math.max(0, (a.max_attempts ?? 3) - attemptNo),
        overallConfidence: Math.round(overall * 1000) / 10,
      });
    }

    res.status(201).json({
      submissionId, attemptNo, drillId, held: false,
      notices,
      overallConfidence: Math.round(overall * 1000) / 10,
      ...marked,
    });
  }));


  router.get('/submissions/:id', auth, wrap(async (req, res) => {
    const detail = await assignments.resultDetail(Number(req.params.id));
    if (!detail) return res.status(404).json({ error: 'No such submission.' });
    if (!detail.result.released) {
      return res.status(403).json({
        error: 'Your teacher is checking this work. The result will appear once it is released.',
      });
    }
    res.json(detail);
  }));

  /* ── Drills (FR 5.x) ──────────────────────────────────────────────── */

  router.get('/drills', auth, wrap(async (req, res) => {
    res.json({ drills: await assignments.drillsFor(req.user.userId) });
  }));

  /** Record how a drill went; SM-2 decides when it comes back. */
  router.post('/drills/:id/review', auth, wrap(async (req, res) => {
    const { quality } = req.body ?? {};
    const q = Number(quality);
    if (!Number.isInteger(q) || q < 0 || q > 5) {
      return res.status(400).json({ error: 'quality must be a whole number from 0 to 5.' });
    }
    const drill = await assignments.drillById(Number(req.params.id));
    if (!drill) return res.status(404).json({ error: 'No such drill.' });
    if (Number(drill.learner_id) !== Number(req.user.userId)) {
      return res.status(403).json({ error: 'That is not your drill.' });
    }

    const next = scheduleNext({
      repetition: drill.repetition, intervalDays: drill.interval_days,
      easeFactor: Number(drill.ease_factor),
    }, q);

    await assignments.updateDrill(drill.drill_id, {
      ...next, nextDueAt: dueDate(next.intervalDays),
      status: q < 3 ? 'pending' : 'completed',
    });
    res.json({ ok: true, ...next, nextDueAt: dueDate(next.intervalDays) });
  }));


  /* ── FR 3.3-3.8: managing an assignment before and after publishing ── */

  /** FR 3.3 — preview the generated answer key. */
  router.get('/assignments/:id/answer-key', auth, requireRole('teacher'), wrap(async (req, res) => {
    const a = await assignments.byId(Number(req.params.id));
    if (!a) return res.status(404).json({ error: 'No such assignment.' });
    if (Number(a.created_by) !== Number(req.user.userId)) {
      return res.status(403).json({ error: 'That is not your assignment.' });
    }
    const key = await assignments.answerKey(a.assignment_id);
    res.json({
      words: key.map((w) => ({
        word: w.word_text,
        cells: w.cells,
        /* Spelled out so a sighted teacher can check the key without being
           able to read Braille. */
        dots: w.cells.map((pattern) => describeDots(pattern)),
      })),
    });
  }));

  /** FR 3.4, 3.5, 3.7 — edit a draft: title, words, due date, attempts. */
  router.patch('/assignments/:id', auth, requireRole('teacher'), wrap(async (req, res) => {
    const a = await assignments.byId(Number(req.params.id));
    if (!a) return res.status(404).json({ error: 'No such assignment.' });
    if (Number(a.created_by) !== Number(req.user.userId)) {
      return res.status(403).json({ error: 'That is not your assignment.' });
    }
    /* Published work is not edited. Learners may already have submitted
       against the old answer key, and changing it would re-mark their work
       against words they were never set. */
    if (a.status !== 'draft') {
      return res.status(409).json({
        error: 'This assignment has been published. Learners may already have answered it, '
             + 'so its words cannot be changed.',
      });
    }

    const patch = {};
    if (req.body?.title !== undefined) {
      const t = String(req.body.title).trim();
      if (t.length < 2) return res.status(400).json({ error: 'Give the assignment a title.' });
      patch.title = t;
    }
    if (req.body?.dueDate !== undefined) patch.dueDate = req.body.dueDate || null;
    if (req.body?.releaseFeedback !== undefined) {
      patch.releaseFeedback = Boolean(req.body.releaseFeedback);
    }
    if (req.body?.maxAttempts !== undefined) {
      const n = Number(req.body.maxAttempts);
      if (!Number.isInteger(n) || n < 1 || n > 10) {
        return res.status(400).json({ error: 'Attempts must be a whole number from 1 to 10.' });
      }
      patch.maxAttempts = n;
    }

    let words = null;
    if (Array.isArray(req.body?.words)) {
      if (!req.body.words.length) return res.status(400).json({ error: 'Add at least one word.' });
      words = [];
      for (const raw of req.body.words) {
        const word = String(raw ?? '').trim().toLowerCase();
        if (!word) return res.status(400).json({ error: 'A word cannot be blank.' });
        try {
          words.push({ word, cells: encodeWord(word) });
        } catch {
          return res.status(400).json({
            error: `"${word}" contains a character the curriculum does not cover.`,
          });
        }
      }
    }

    await assignments.update(a.assignment_id, patch, words);
    res.json({ ok: true, ...(words ? { words: words.map((w) => w.word) } : {}) });
  }));

  /** FR 3.8 — delete an assignment. */
  router.delete('/assignments/:id', auth, requireRole('teacher'), wrap(async (req, res) => {
    const a = await assignments.byId(Number(req.params.id));
    if (!a) return res.status(404).json({ error: 'No such assignment.' });
    if (Number(a.created_by) !== Number(req.user.userId)) {
      return res.status(403).json({ error: 'That is not your assignment.' });
    }
    const submissions = await assignments.submissionCount(a.assignment_id);
    if (submissions > 0 && req.query.force !== 'true') {
      return res.status(409).json({
        error: `${submissions} learner submission${submissions === 1 ? ' has' : 's have'} been `
             + 'made against this assignment. Deleting it removes their work and marks too. '
             + 'Send force=true if that is what you want.',
        submissions,
      });
    }
    await assignments.remove(a.assignment_id);
    res.json({ ok: true, deleted: a.assignment_id, submissionsRemoved: submissions });
  }));

  /** FR 3.12, 3.13 — read the photograph back without committing an attempt. */
  router.post('/assignments/:id/preview', auth, acceptImage, wrap(async (req, res) => {
    const a = await assignments.byId(Number(req.params.id));
    if (!a || a.status !== 'published') {
      return res.status(404).json({ error: 'No such assignment.' });
    }
    const uploaded = req.file?.path ?? null;
    const imagePath = uploaded ?? req.body?.imagePath ?? null;
    if (uploaded) {
      res.on('finish', () => { fs.unlink(uploaded).catch(() => {}); });
      res.on('close', () => { fs.unlink(uploaded).catch(() => {}); });
    }

    const needsPhoto = recognition.mode === 'live' || recognition.mode === 'replay';
    if (needsPhoto && !imagePath) {
      return res.status(400).json({ error: 'Attach a photograph to check it.' });
    }

    const key = await assignments.answerKey(a.assignment_id);
    let read;
    try {
      read = await recognition.recogniseSubmission({
        expectedWords: key.map((w) => w.word_text),
        scenario: req.body?.scenario ?? 'perfect',
        imagePath,
        originalName: req.file?.originalname ?? imagePath,
      });
    } catch (err) {
      return res.status(502).json({ error: err.message });
    }

    if (read.rescan) {
      return res.status(422).json({
        retake: true,
        error: read.messages?.[0] ?? 'The photo could not be read. Please take it again.',
        reasons: read.reasons ?? [],
      });
    }

    /* What was read, and nothing about whether it is right. Showing the mark
       here would turn the preview into a free attempt, and a learner could
       retake until the system agreed with them. */
    /* Apply the same confidence policy the marking would, so the learner can
       see which cells are doubtful BEFORE spending an attempt. This is the
       whole point of a preview: a cell the camera is unsure of is exactly the
       thing a better photograph fixes, and finding out afterwards is too
       late. */
    const policyNow = policyFromEnv();
    let anyUnreadable = 0, anyDoubtful = 0;

    const words = key.map((w, i) => {
      const cells = read.words[i] ?? [];
      const verdict = applyPolicy({ rescan: false, cells }, policyNow);
      anyUnreadable += verdict.unreadable.length;
      anyDoubtful += verdict.review.length;
      return {
        expected: w.word_text,
        read: cells.map((c) => c.character ?? '?').join(''),
        cells: cells.length,
        unreadable: verdict.unreadable.length,
        doubtful: verdict.review.length,
        /* Per cell, so the interface can mark the doubtful ones in place
           rather than only counting them. */
        detail: cells.map((c, position) => ({
          position,
          character: c.character ?? '?',
          confidence: Math.round((c.confidence ?? 0) * 1000) / 10,
          status: disposition(c, policyNow),
        })),
      };
    });

    res.json({
      preview: true,
      words,
      unreadableCells: anyUnreadable,
      doubtfulCells: anyDoubtful,
      overallConfidence: Math.round((read.overallConfidence ?? 0) * 1000) / 10,
      advice: anyUnreadable
        ? `${anyUnreadable} cell${anyUnreadable === 1 ? '' : 's'} cannot be read `
          + 'clearly. Take the photograph again with more light and the whole page '
          + 'flat, or send it as it is: unreadable words will not be marked, and '
          + 'your teacher will check them.'
        : anyDoubtful
          ? `${anyDoubtful} cell${anyDoubtful === 1 ? '' : 's'} read less clearly `
            + 'than the rest. They will be marked, but checked by your teacher.'
          : 'Every cell was read clearly.',
      note: 'This is what the camera read. Nothing has been marked or recorded yet.',
    });
  }));

  return router;
}

/**
 * Move each character's mastery after a marked attempt.
 *
 * Accuracy is the share of that character's cells written correctly in this
 * submission. It replaces rather than averages the stored figure, because a
 * learner's current competence is what gates the next unit — an average would
 * let early failures hold back someone who has since learned the letter.
 */
async function updateMastery(learning, learnerId, marked) {
  const tally = new Map(); // key -> { right, total, letter, pattern }
  for (const word of marked.words) {
    for (const cell of word.cells) {
      if (!cell.expected) continue;
      const key = cell.expectedLetter ?? cell.expected;
      const t = tally.get(key)
        ?? { right: 0, total: 0, letter: cell.expectedLetter, pattern: cell.expected };
      t.total++;
      if (cell.type === 'correct') t.right++;
      tally.set(key, t);
    }
  }
  if (!tally.size) return;

  const index = await characterIndex(learning);

  for (const t of tally.values()) {
    const character = index.resolve(t.letter, t.pattern);
    if (!character) continue;
    const accuracy = Math.round((t.right / t.total) * 10000) / 100;
    await learning.recordMastery(learnerId, character.character_id, {
      state: masteryStateFor(accuracy, t.total),
      accuracy,
      lastAttemptAt: new Date(),
    });
  }
}

/**
 * Look a curriculum character up by letter, falling back to its dot pattern.
 *
 * The pattern fallback prefers a letter over a digit, because the two share
 * cells in Grade 1 Braille and the assignments this module marks are
 * lowercase words. Without that preference the lookup returned whichever row
 * the database happened to store last, and credited the Numbers unit for work
 * done on the alphabet.
 */
async function characterIndex(learning) {
  const characters = await learning.allCharacters();
  const byLetter = new Map(characters.map((c) => [c.letter, c]));
  const byPattern = new Map();
  for (const c of characters) {
    const existing = byPattern.get(c.dot_pattern);
    if (!existing || (!/^[a-z]$/.test(existing.letter) && /^[a-z]$/.test(c.letter))) {
      byPattern.set(c.dot_pattern, c);
    }
  }
  return {
    resolve(letter, pattern) {
      return (letter && byLetter.get(letter)) || byPattern.get(pattern) || null;
    },
  };
}
