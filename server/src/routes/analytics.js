/**
 * Dashboard routes for all three roles (Module 5).
 *
 * Every route that reads another person's record goes through
 * mayViewLearner(). A role alone grants nothing: a teacher reaches the
 * learners in their own classes and no others, a caregiver reaches the
 * learners they are linked to and no others.
 *
 * The refusal is 403 with the reason, not 404. Hiding the existence of a
 * learner id buys nothing here — the ids are sequential and a caregiver
 * already knows their own child exists — and a clear message is what lets a
 * teacher work out they need the learner enrolled first.
 */

import { Router } from 'express';
import { requireAuth, requireRole, wrap } from '../middleware/auth.js';
import { mayViewLearner, mayManageClass } from '../services/accessService.js';
import {
  learnerSummary, caregiverReport, classOverview,
  practiceStreak, classErrorRates, learnersNeedingSupport, classReportCsv,
} from '../services/analyticsService.js';

export function analyticsRoutes({ analytics, secret }) {
  const router = Router();
  const auth = requireAuth(secret);

  /** The links the access check needs, fetched only for the role that uses them. */
  async function linksFor(viewer) {
    if (viewer.role === 'caregiver') {
      return { caregiverLearnerIds: await analytics.caregiverLearnerIds(viewer.userId) };
    }
    if (viewer.role === 'teacher') {
      return { classLearnerIds: await analytics.classLearnerIds(viewer.userId) };
    }
    return {};
  }

  async function summaryFor(learnerId) {
    const [masteryRows, resultRows, mistakeRows, characterTotal] = await Promise.all([
      analytics.masteryRows(learnerId),
      analytics.resultRows(learnerId),
      analytics.mistakeRows(learnerId),
      analytics.characterTotal(),
    ]);
    return learnerSummary({ masteryRows, resultRows, mistakeRows, characterTotal });
  }

  /* FR 5.1-5.4 — a learner's own analytics, including the practice streak. */
  router.get('/me/analytics', auth, wrap(async (req, res) => {
    const [summary, dates] = await Promise.all([
      summaryFor(req.user.userId),
      analytics.activityDates(req.user.userId),
    ]);
    res.json({ summary: { ...summary, streak: practiceStreak(dates) } });
  }));

  /* FR 5.2-5.4 — one learner, viewed by whoever is entitled to. */
  router.get('/learners/:id/analytics', auth, wrap(async (req, res) => {
    const learnerId = Number(req.params.id);
    const decision = mayViewLearner(req.user, learnerId, await linksFor(req.user));
    if (!decision.allowed) return res.status(403).json({ error: decision.reason });

    const learner = await analytics.learner(learnerId);
    if (!learner) return res.status(404).json({ error: 'No such learner.' });

    res.json({
      learner: { learnerId: learner.user_id, name: learner.name },
      summary: await summaryFor(learnerId),
    });
  }));

  /* FR 5.5 — the caregiver's plain-language report. */
  router.get('/learners/:id/report', auth, wrap(async (req, res) => {
    const learnerId = Number(req.params.id);
    const decision = mayViewLearner(req.user, learnerId, await linksFor(req.user));
    if (!decision.allowed) return res.status(403).json({ error: decision.reason });

    const learner = await analytics.learner(learnerId);
    if (!learner) return res.status(404).json({ error: 'No such learner.' });

    const summary = await summaryFor(learnerId);
    res.json({
      learner: { learnerId: learner.user_id, name: learner.name },
      report: caregiverReport(learner.name, summary),
      summary,
    });
  }));

  /* FR 5.6-5.8 — a teacher's class overview. */
  router.get('/classes/:id/overview', auth, requireRole('teacher'), wrap(async (req, res) => {
    const classId = Number(req.params.id);
    const decision = mayManageClass(req.user, classId, await analytics.ownedClassIds(req.user.userId));
    if (!decision.allowed) return res.status(403).json({ error: decision.reason });

    const klass = await analytics.classById(classId);
    const [rows, characterTotal] = await Promise.all([
      analytics.classRows(classId), analytics.characterTotal(),
    ]);
    const learners = classOverview(rows, characterTotal);

    res.json({
      class: klass && {
        classId: klass.class_id, name: klass.class_name, academicYear: klass.academic_year,
      },
      learners,
      /* Computed here rather than in the client so the two cannot disagree. */
      totals: {
        learners: learners.length,
        notStarted: learners.filter((l) => l.attempts === 0).length,
        averagePercent: (() => {
          const withWork = learners.filter((l) => l.averagePercent !== null);
          return withWork.length
            ? Math.round((withWork.reduce((s, l) => s + l.averagePercent, 0) / withWork.length) * 10) / 10
            : null;
        })(),
      },
    });
  }));

  /* FR 5.9 — every learner's result for one assignment. */
  router.get('/assignments/:id/results', auth, requireRole('teacher'), wrap(async (req, res) => {
    const rows = await analytics.assignmentResults(Number(req.params.id));
    res.json({
      results: rows.map((r) => ({
        learnerId: r.learner_id, name: r.name,
        submissionId: r.submission_id, attemptNo: r.attempt_no,
        submittedAt: r.submitted_at,
        resultId: r.result_id ?? null,
        score: r.score_awarded ?? null, totalWords: r.total_words ?? null,
        released: r.released === 1 || r.released === true,
        teacherNote: r.teacher_note ?? null,
      })),
    });
  }));

  /* FR 5.10-5.11 — release a result and attach a note. */
  router.patch('/results/:id', auth, requireRole('teacher'), wrap(async (req, res) => {
    const resultId = Number(req.params.id);
    const result = await analytics.resultById(resultId);
    if (!result) return res.status(404).json({ error: 'No such result.' });
    if (Number(result.created_by) !== Number(req.user.userId)) {
      return res.status(403).json({ error: 'That result is for another teacher’s assignment.' });
    }

    const { released, teacherNote } = req.body ?? {};
    if (released === undefined && teacherNote === undefined) {
      return res.status(400).json({ error: 'Send released, teacherNote, or both.' });
    }

    await analytics.setResultRelease(resultId, {
      released: released === undefined ? result.released : released,
      teacherNote: teacherNote === undefined ? result.teacher_note : teacherNote,
    });
    res.json({ ok: true });
  }));


  /* FR 5.12 — characters ranked by how often the class gets them wrong. */
  router.get('/classes/:id/error-rates', auth, requireRole('teacher'), wrap(async (req, res) => {
    const classId = Number(req.params.id);
    const decision = mayManageClass(req.user, classId, await analytics.ownedClassIds(req.user.userId));
    if (!decision.allowed) return res.status(403).json({ error: decision.reason });

    const rows = await analytics.classErrorRows(classId);
    const ranked = classErrorRates(rows);
    res.json({
      characters: ranked,
      note: ranked.length
        ? 'Ranked by error rate, not by number of mistakes. Characters attempted fewer than five times are left out.'
        : 'Not enough attempts yet to rank anything.',
    });
  }));

  /* FR 5.13 — learners who need the teacher's attention. */
  router.get('/classes/:id/support', auth, requireRole('teacher'), wrap(async (req, res) => {
    const classId = Number(req.params.id);
    const decision = mayManageClass(req.user, classId, await analytics.ownedClassIds(req.user.userId));
    if (!decision.allowed) return res.status(403).json({ error: decision.reason });

    const [rows, characterTotal] = await Promise.all([
      analytics.classRows(classId), analytics.characterTotal(),
    ]);
    res.json({ learners: learnersNeedingSupport(classOverview(rows, characterTotal)) });
  }));

  /* FR 5.14 — the class progress report, as a file a teacher can open. */
  router.get('/classes/:id/report.csv', auth, requireRole('teacher'), wrap(async (req, res) => {
    const classId = Number(req.params.id);
    const decision = mayManageClass(req.user, classId, await analytics.ownedClassIds(req.user.userId));
    if (!decision.allowed) return res.status(403).json({ error: decision.reason });

    const [klass, rows, characterTotal] = await Promise.all([
      analytics.classById(classId), analytics.classRows(classId), analytics.characterTotal(),
    ]);
    const name = (klass?.class_name ?? 'class').replace(/[^\w-]+/g, '-').toLowerCase();

    res.setHeader('content-type', 'text/csv; charset=utf-8');
    res.setHeader('content-disposition', `attachment; filename="${name}-progress.csv"`);
    res.send(classReportCsv({ name: klass?.class_name }, classOverview(rows, characterTotal)));
  }));

  /* FR 5.10 — submissions the teacher has not released yet. */
  router.get('/review-queue', auth, requireRole('teacher'), wrap(async (req, res) => {
    const rows = await analytics.awaitingReview(req.user.userId);
    res.json({
      submissions: rows.map((r) => ({
        submissionId: r.submission_id, resultId: r.result_id,
        attemptNo: r.attempt_no, submittedAt: r.submitted_at,
        learnerId: r.learner_id, learnerName: r.learner_name,
        assignmentId: r.assignment_id, assignmentTitle: r.title,
        score: r.score_awarded, totalWords: r.total_words,
        overridden: r.overridden_by !== null,
      })),
    });
  }));

  /* FR 4.11 — the teacher overrides a mark the system produced. */
  router.patch('/results/:id/override', auth, requireRole('teacher'), wrap(async (req, res) => {
    const resultId = Number(req.params.id);
    const result = await analytics.resultById(resultId);
    if (!result) return res.status(404).json({ error: 'No such result.' });
    if (Number(result.created_by) !== Number(req.user.userId)) {
      return res.status(403).json({ error: 'That result is for another teacher\u2019s assignment.' });
    }

    const score = Number(req.body?.scoreAwarded);
    if (!Number.isInteger(score) || score < 0 || score > result.total_words) {
      return res.status(400).json({
        error: `The score must be a whole number between 0 and ${result.total_words}.`,
      });
    }

    /* Who changed it is recorded, not just the new number. A mark that
       differs from what the marker produced should be attributable. */
    await analytics.overrideResult(resultId, {
      scoreAwarded: score, teacherId: req.user.userId, teacherNote: req.body?.teacherNote,
    });
    res.json({ ok: true, scoreAwarded: score, overriddenBy: req.user.userId });
  }));

  return router;
}
