/**
 * Lesson routes — the learning half of the module.
 *
 * FR 2.1 browse units, 2.2 see which units are open, 2.3 view a character's
 * dot pattern, 2.4 read its tactile description, 2.5 record that a lesson was
 * viewed, 2.6 see personal progress.
 *
 * Locked units are refused at the server, not merely hidden in the interface.
 * A learner who guesses a URL should meet the same rule as one who clicks.
 */

import { Router } from 'express';
import { requireAuth, wrap } from '../middleware/auth.js';
import { describeDots, patternToDots } from '../engine/braille.js';
import {
  unlockedUnits, decorateCharacters, lockReason,
  masteryStateFor, highestLessonStatus, resumePoint, LessonStatus, MasteryState,
} from '../services/progressService.js';

/* Index helpers. Built per request because a learner's mastery changes. */
async function learnerView(learning, learnerId) {
  const [units, characters, mastery, progress] = await Promise.all([
    learning.allUnits(),
    learning.allCharacters(),
    learning.masteryFor(learnerId),
    learning.progressFor(learnerId),
  ]);

  const charactersByUnitId = new Map();
  for (const c of characters) {
    if (!charactersByUnitId.has(c.unit_id)) charactersByUnitId.set(c.unit_id, []);
    charactersByUnitId.get(c.unit_id).push(c);
  }
  for (const list of charactersByUnitId.values()) {
    list.sort((a, b) => a.sequence_no - b.sequence_no);
  }

  const masteryByCharacterId = new Map(mastery.map((m) => [m.character_id, m]));
  const progressByCharacterId = new Map(progress.map((p) => [p.character_id, p]));

  return {
    units, characters, charactersByUnitId, masteryByCharacterId, progressByCharacterId,
    states: unlockedUnits(units, charactersByUnitId, masteryByCharacterId),
  };
}

/**
 * Everything a learner needs to render one character, including the dot
 * numbers spelled out. The numbers come from the engine rather than from the
 * database so that the lesson and the marking can never disagree about what
 * a letter looks like — there is one source of truth for dot patterns.
 */
function characterDetail(row, mastery, progress) {
  return {
    characterId: row.character_id,
    letter: row.letter,
    dotPattern: row.dot_pattern,
    dots: patternToDots(row.dot_pattern),
    dotsSpoken: describeDots(row.dot_pattern),
    tactileDescription: row.tactile_description,
    state: mastery?.state ?? MasteryState.NOT_ATTEMPTED,
    accuracy: mastery ? Number(mastery.accuracy) : 0,
    lessonStatus: progress?.status ?? null,
  };
}

export function learningRoutes({ learning, secret }) {
  const router = Router();
  const auth = requireAuth(secret);

  /* FR 2.1 / 2.2 — the unit list, with lock state and a reason for each lock */
  router.get('/units', auth, wrap(async (req, res) => {
    const { states } = await learnerView(learning, req.user.userId);
    res.json({
      units: states.map((s, i) => ({
        ...s,
        lockReason: lockReason(s, i > 0 ? states[i - 1] : null),
      })),
    });
  }));

  /* FR 2.3 / 2.4 — the characters in one unit */
  router.get('/units/:unitCode/characters', auth, wrap(async (req, res) => {
    const view = await learnerView(learning, req.user.userId);
    const index = view.states.findIndex((s) => s.unitCode === req.params.unitCode);
    if (index === -1) return res.status(404).json({ error: 'No such unit.' });

    const state = view.states[index];
    if (!state.unlocked) {
      return res.status(403).json({
        error: lockReason(state, index > 0 ? view.states[index - 1] : null),
        locked: true,
      });
    }

    const rows = view.charactersByUnitId.get(state.unitId) ?? [];
    res.json({
      unit: state,
      characters: decorateCharacters(rows, view.masteryByCharacterId, view.progressByCharacterId)
        .map((c) => ({ ...c, dotsSpoken: describeDots(c.dotPattern) })),
    });
  }));

  /* FR 2.3 — one character in full */
  router.get('/characters/:letter', auth, wrap(async (req, res) => {
    const row = await learning.characterByLetter(req.params.letter);
    if (!row) return res.status(404).json({ error: 'No such character.' });

    const view = await learnerView(learning, req.user.userId);
    const state = view.states.find((s) => s.unitId === row.unit_id);
    if (state && !state.unlocked) {
      return res.status(403).json({ error: 'That unit is not open yet.', locked: true });
    }

    res.json({
      character: characterDetail(
        row,
        view.masteryByCharacterId.get(row.character_id),
        view.progressByCharacterId.get(row.character_id)
      ),
    });
  }));

  /* FR 2.5 — record that a lesson was opened or finished */
  router.post('/characters/:letter/progress', auth, wrap(async (req, res) => {
    const { status } = req.body ?? {};
    const allowed = Object.values(LessonStatus);
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${allowed.join(', ')}` });
    }

    const row = await learning.characterByLetter(req.params.letter);
    if (!row) return res.status(404).json({ error: 'No such character.' });

    /* Never go backwards: opening a character records a view, and that must
       not undo a learner having marked it as learned. */
    const existing = (await learning.progressFor(req.user.userId))
      .find((p) => p.character_id === row.character_id);
    const effective = highestLessonStatus(existing?.status, status);

    const completedAt = effective === LessonStatus.COMPLETED
      ? (existing?.completed_at ?? new Date())
      : null;
    await learning.recordLessonStatus(req.user.userId, row.character_id, effective, completedAt);
    res.json({ ok: true, letter: row.letter, status: effective, completedAt });
  }));

  /* FR 2.6 — the learner's own progress summary */
  router.get('/me/progress', auth, wrap(async (req, res) => {
    const view = await learnerView(learning, req.user.userId);
    const mastered = [...view.masteryByCharacterId.values()]
      .filter((m) => m.state === MasteryState.MASTERED).length;

    res.json({
      summary: {
        charactersMastered: mastered,
        charactersTotal: view.characters.length,
        unitsComplete: view.states.filter((s) => s.complete).length,
        unitsTotal: view.states.length,
        unitsOpen: view.states.filter((s) => s.unlocked).length,
      },
      units: view.states,
    });
  }));

  /**
   * Set a mastery figure directly.
   *
   * Mastery is normally written only by the marker, from a real attempt. This
   * route exists so a demo or a verification run can reach a given state
   * without photographing forty-four sheets of Braille, and it is therefore
   * OFF unless ALLOW_TEST_ROUTES is set. Left open it would be a hole: a
   * learner could unlock the whole curriculum with one request.
   */
  router.put('/characters/:letter/mastery', auth, wrap(async (req, res) => {
    if (process.env.ALLOW_TEST_ROUTES !== 'true') {
      return res.status(404).json({ error: 'No such endpoint.' });
    }
    const { accuracy, attempts = 1 } = req.body ?? {};
    const value = Number(accuracy);
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      return res.status(400).json({ error: 'accuracy must be a number between 0 and 100.' });
    }

    const row = await learning.characterByLetter(req.params.letter);
    if (!row) return res.status(404).json({ error: 'No such character.' });

    const state = masteryStateFor(value, attempts);
    await learning.recordMastery(req.user.userId, row.character_id, {
      state, accuracy: value, lastAttemptAt: new Date(),
    });
    res.json({ ok: true, letter: row.letter, state, accuracy: value });
  }));


  /* FR 2.9 — where to pick a unit up from.
   *
   * The last character the learner actually touched, not the first one they
   * have not finished: a learner who skipped ahead and came back should
   * resume where they left off, which is what "resume" means to them. Falls
   * back to the first character of the unit for someone who has not started.
   */
  router.get('/units/:unitCode/resume', auth, wrap(async (req, res) => {
    const view = await learnerView(learning, req.user.userId);
    const index = view.states.findIndex((s) => s.unitCode === req.params.unitCode);
    if (index === -1) return res.status(404).json({ error: 'No such unit.' });

    const state = view.states[index];
    if (!state.unlocked) {
      return res.status(403).json({
        error: lockReason(state, index > 0 ? view.states[index - 1] : null), locked: true,
      });
    }

    const characters = view.charactersByUnitId.get(state.unitId) ?? [];
    const point = resumePoint(characters, view.masteryByCharacterId, view.progressByCharacterId);

    res.json({
      unit: state,
      resumeAt: point.character
        && { letter: point.character.letter, sequenceNo: point.character.sequence_no },
      started: point.started,
      /* So the page can label the button for what it is actually doing
         rather than guessing from `started`. */
      reason: point.reason,
    });
  }));

  /* FR 2.6 — the character before and after this one, within its unit.
   *
   * Worked out on the server rather than in the page so that "next" means
   * the next character of the curriculum, in the order the unit teaches them,
   * rather than whatever happens to be next in whichever list the client
   * last fetched. */
  router.get('/characters/:letter/neighbours', auth, wrap(async (req, res) => {
    const row = await learning.characterByLetter(req.params.letter);
    if (!row) return res.status(404).json({ error: 'No such character.' });

    const view = await learnerView(learning, req.user.userId);
    const state = view.states.find((s) => s.unitId === row.unit_id);
    if (state && !state.unlocked) {
      return res.status(403).json({ error: 'That unit is not open yet.', locked: true });
    }

    const siblings = view.charactersByUnitId.get(row.unit_id) ?? [];
    const at = siblings.findIndex((c) => c.character_id === row.character_id);
    res.json({
      unitCode: state?.unitCode ?? null,
      previous: at > 0 ? siblings[at - 1].letter : null,
      next: at >= 0 && at < siblings.length - 1 ? siblings[at + 1].letter : null,
      position: at + 1,
      of: siblings.length,
    });
  }));

  return router;
}
