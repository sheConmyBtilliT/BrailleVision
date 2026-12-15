/**
 * Preference and relationship routes.
 *   FR 1.8-1.11  text size, contrast, spoken feedback, haptic feedback
 *   FR 1.12      preferences applied across every screen
 *   FR 1.6       teacher assigns a learner to a class
 *   FR 1.7       caregiver linked to a learner
 */

import { Router } from 'express';
import { publicPreferences, sanitisePreferences, publicUser } from '../services/authService.js';
import { requireAuth, requireRole, wrap } from '../middleware/auth.js';

export function userRoutes({ users, secret }) {
  const router = Router();
  const auth = requireAuth(secret);

  /* FR 1.12 — the client fetches these once and applies them everywhere */
  router.get('/me/preferences', auth, wrap(async (req, res) => {
    const prefs = await users.getPreferences(req.user.userId);
    res.json({ preferences: publicPreferences(prefs) });
  }));

  /* FR 1.8-1.11 — change any subset of the four settings */
  router.patch('/me/preferences', auth, wrap(async (req, res) => {
    let patch;
    try {
      patch = sanitisePreferences(req.body ?? {});
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
    const saved = await users.updatePreferences(req.user.userId, patch);
    res.json({ preferences: publicPreferences(saved) });
  }));

  /* FR 1.7 — a caregiver links themselves to a learner */
  router.post('/me/learners', auth, requireRole('caregiver'), wrap(async (req, res) => {
    const { learnerEmail, relationship } = req.body ?? {};
    const learner = await users.findByEmail(learnerEmail);
    if (!learner || learner.role !== 'learner') {
      return res.status(404).json({ error: 'No learner account was found for that email.' });
    }
    await users.linkCaregiver(
      Number(req.user.userId), Number(learner.user_id),
      String(relationship ?? 'guardian').slice(0, 30)
    );
    res.status(201).json({ learner: publicUser(learner) });
  }));

  /* The learners a caregiver may view. NFR 5: only those explicitly linked. */
  router.get('/me/learners', auth, requireRole('caregiver'), wrap(async (req, res) => {
    const learners = await users.learnersFor(req.user.userId);
    res.json({ learners: learners.map((l) => publicUser(l)) });
  }));

  /* FR 1.6 — a teacher assigns a learner to one of their classes */
  router.post('/classes/:classId/learners', auth, requireRole('teacher'),
    wrap(async (req, res) => {
      const classId = Number(req.params.classId);
      const owned = await users.classesFor(req.user.userId);
      if (!owned.some((c) => Number(c.class_id) === classId)) {
        return res.status(403).json({ error: 'That class is not one of yours.' });
      }
      const learner = await users.findByEmail(req.body?.learnerEmail);
      if (!learner || learner.role !== 'learner') {
        return res.status(404).json({ error: 'No learner account was found for that email.' });
      }
      await users.enrol(classId, Number(learner.user_id));
      res.status(201).json({ learner: publicUser(learner) });
    })
  );

  router.get('/classes', auth, requireRole('teacher'), wrap(async (req, res) => {
    const rows = await users.classesFor(req.user.userId);
    /* camelCase at the API boundary, like every other route. Returning raw
       database rows from some endpoints and shaped objects from others left
       the client guessing at field names, and a wrong guess failed silently. */
    res.json({
      classes: rows.map((c) => ({
        classId: c.class_id,
        name: c.class_name,
        academicYear: c.academic_year,
        learners: c.learners ?? undefined,
      })),
    });
  }));


  /* ── FR 5.9: a caregiver writes to their learner's teacher ────────── */

  router.post('/messages', auth, requireRole('caregiver'), wrap(async (req, res) => {
    const learnerId = Number(req.body?.learnerId);
    const body = String(req.body?.body ?? '').trim();
    if (!body) return res.status(400).json({ error: 'Write a message first.' });
    if (body.length > 2000) return res.status(400).json({ error: 'That message is too long.' });

    /* The caregiver may only write about a learner they are linked to. The
       same rule as the dashboards: being a caregiver grants nothing on its
       own. */
    const linked = await users.learnersFor(req.user.userId);
    if (!linked.some((l) => Number(l.user_id ?? l.userId) === learnerId)) {
      return res.status(403).json({ error: 'You are not linked to that learner.' });
    }

    const teacher = await users.teacherForLearner(learnerId);
    if (!teacher) {
      return res.status(409).json({
        error: 'That learner is not in a class yet, so there is no teacher to write to.',
      });
    }

    const messageId = await users.sendMessage({
      fromUserId: req.user.userId, toUserId: teacher.teacher_id, learnerId, body,
    });
    res.status(201).json({ messageId, to: teacher.name });
  }));

  router.get('/messages', auth, wrap(async (req, res) => {
    const rows = await users.messagesFor(req.user.userId);
    res.json({
      messages: rows.map((m) => ({
        messageId: m.message_id,
        from: m.from_name,
        learner: m.learner_name,
        body: m.body,
        sentAt: m.sent_at,
        read: Boolean(m.read_at),
        mine: Number(m.from_user_id) === Number(req.user.userId),
      })),
    });
  }));

  router.post('/messages/:id/read', auth, wrap(async (req, res) => {
    await users.markMessageRead(Number(req.params.id), req.user.userId);
    res.json({ ok: true });
  }));

  return router;
}
