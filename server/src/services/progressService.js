/**
 * Progress, mastery and unit unlocking.
 *
 * Everything here is a pure function over plain data. No database, no clock
 * unless one is passed in. That is deliberate: the unlock rule is the part of
 * the system a supervisor is most likely to question, so it has to be possible
 * to demonstrate it on its own, with a table of inputs and expected outputs,
 * rather than by clicking through the interface and hoping.
 *
 * The gating rule follows mastery learning (Bloom, 1984): a learner does not
 * move on until they have demonstrated competence on the current material.
 * The threshold is per-unit and stored in `unit.unlock_threshold`, defaulting
 * to 80%, rather than hard-coded here, so it can be tuned without a code change.
 */

/** A character counts as mastered at or above this accuracy. */
export const MASTERY_ACCURACY = 80;
/** Below this, the character is flagged as needing work rather than in progress. */
export const NEEDS_WORK_ACCURACY = 50;

export const MasteryState = {
  NOT_ATTEMPTED: 'not_attempted',
  NEEDS_WORK: 'needs_work',
  LEARNING: 'learning',
  MASTERED: 'mastered',
};

export const LessonStatus = {
  VIEWED: 'viewed',
  PRACTISED: 'practised',
  COMPLETED: 'completed',
};

/**
 * Lesson status only ever moves forward.
 *
 * Opening a character records that it was viewed, and the stored row is an
 * upsert — so revisiting a character the learner had already marked as
 * learned wrote "viewed" back over "completed", and the marking silently
 * undid itself. From the learner's side the button simply did not stick.
 *
 * Ranking the three states and refusing to go backwards fixes that in the one
 * place it can be reasoned about, rather than in each caller.
 */
const LESSON_RANK = {
  [LessonStatus.VIEWED]: 1,
  [LessonStatus.PRACTISED]: 2,
  [LessonStatus.COMPLETED]: 3,
};

export function highestLessonStatus(current, next) {
  const a = LESSON_RANK[current] ?? 0;
  const b = LESSON_RANK[next] ?? 0;
  return b > a ? next : (current ?? next);
}

/**
 * The mastery state implied by an accuracy figure.
 *
 * `attempts` matters: a learner who has never attempted a character is not the
 * same as one who attempted it and scored zero. Both would show 0% accuracy,
 * but only the second needs work.
 */
export function masteryStateFor(accuracy, attempts = 0) {
  if (!attempts) return MasteryState.NOT_ATTEMPTED;
  if (accuracy >= MASTERY_ACCURACY) return MasteryState.MASTERED;
  if (accuracy >= NEEDS_WORK_ACCURACY) return MasteryState.LEARNING;
  return MasteryState.NEEDS_WORK;
}

/**
 * How far through a unit a learner is.
 *
 * Returns the count of mastered characters, the unit total, and the percentage
 * those represent. A unit with no characters reports 0% rather than dividing by
 * zero — an empty unit should never unlock the next one by accident.
 */
export function unitProgress(characters, masteryByCharacterId) {
  const total = characters.length;
  if (!total) return { mastered: 0, total: 0, percent: 0 };

  const mastered = characters.filter((c) => {
    const m = masteryByCharacterId.get(c.character_id);
    return m && m.state === MasteryState.MASTERED;
  }).length;

  return {
    mastered,
    total,
    percent: Math.round((mastered / total) * 10000) / 100,
  };
}

/**
 * Decide which units are open to a learner.
 *
 * The first unit in sequence is always open — otherwise a new learner would
 * face a screen on which nothing can be clicked. Every later unit opens when
 * the one before it reaches its own threshold.
 *
 * `units` need not be sorted; this sorts by sequence_no itself, because the
 * rule depends on order and relying on the caller to have sorted correctly
 * would make the bug silent when they had not.
 */
export function unlockedUnits(units, charactersByUnitId, masteryByCharacterId) {
  const ordered = [...units].sort((a, b) => a.sequence_no - b.sequence_no);

  let previousMet = true; // nothing precedes the first unit
  return ordered.map((unit) => {
    const characters = charactersByUnitId.get(unit.unit_id) ?? [];
    const progress = unitProgress(characters, masteryByCharacterId);
    const threshold = Number(unit.unlock_threshold ?? MASTERY_ACCURACY);

    const unlocked = previousMet;
    const meetsThreshold = progress.percent >= threshold;
    previousMet = meetsThreshold;

    return {
      unitId: unit.unit_id,
      unitCode: unit.unit_code,
      title: unit.title,
      sequenceNo: unit.sequence_no,
      unlockThreshold: threshold,
      unlocked,
      complete: meetsThreshold,
      ...progress,
    };
  });
}

/**
 * The reason a locked unit is locked, phrased for a learner rather than for a
 * developer. Returns null when the unit is open.
 *
 * Feedback theory calls this feed-up: saying where the learner is going and
 * what closing the gap requires (Hattie & Timperley, 2007). "Locked" on its
 * own tells a learner nothing they can act on.
 */
export function lockReason(unitState, previousUnitState) {
  if (unitState.unlocked) return null;
  if (!previousUnitState) return 'This unit is not open yet.';

  const needed = Math.ceil(
    (previousUnitState.unlockThreshold / 100) * previousUnitState.total
  );
  const remaining = Math.max(0, needed - previousUnitState.mastered);

  return `Master ${remaining} more character${remaining === 1 ? '' : 's'} in ` +
    `${previousUnitState.title} to open this unit.`;
}

/**
 * Merge stored progress rows onto the character list for display.
 *
 * Characters a learner has never opened still appear, with a not_attempted
 * state, so the unit view shows the whole alphabet rather than only the part
 * already touched.
 */
export function decorateCharacters(characters, masteryByCharacterId, progressByCharacterId) {
  return characters.map((c) => {
    const m = masteryByCharacterId.get(c.character_id);
    const p = progressByCharacterId.get(c.character_id);
    return {
      characterId: c.character_id,
      letter: c.letter,
      dotPattern: c.dot_pattern,
      tactileDescription: c.tactile_description,
      sequenceNo: c.sequence_no,
      state: m?.state ?? MasteryState.NOT_ATTEMPTED,
      accuracy: m ? Number(m.accuracy) : 0,
      lastAttemptAt: m?.last_attempt_at ?? null,
      lessonStatus: p?.status ?? null,
      completedAt: p?.completed_at ?? null,
    };
  });
}


/**
 * Where a learner should carry on in a unit (FR 2.9).
 *
 * "Resume" is taken to mean the next thing to do, not the last thing touched.
 * A learner returning to a unit wants the character they have not finished,
 * not to be dropped back on one they already know.
 *
 * The first version of this read only character_mastery.last_attempt_at,
 * which was wrong twice over. Studying a lesson leaves no mastery row at all,
 * so working through five characters moved nothing; and one submission marks
 * every character in it at the same instant, so a strict "later than" test
 * kept whichever came first. Both faults resolved to the first character of
 * the unit, which is why the button looked like it did nothing.
 *
 * A character counts as finished when it is mastered or the learner has
 * marked it learned. If everything is finished, resume at the last one
 * touched so the button still goes somewhere sensible.
 */
export function resumePoint(characters, masteryByCharacterId, progressByCharacterId) {
  const ordered = [...characters].sort((a, b) => a.sequence_no - b.sequence_no);
  if (!ordered.length) return { character: null, started: false, reason: 'empty' };

  const finished = (c) =>
    masteryByCharacterId.get(c.character_id)?.state === MasteryState.MASTERED
    || progressByCharacterId.get(c.character_id)?.status === LessonStatus.COMPLETED;

  const touched = (c) =>
    masteryByCharacterId.has(c.character_id) || progressByCharacterId.has(c.character_id);

  const started = ordered.some(touched);
  if (!started) return { character: ordered[0], started: false, reason: 'not-started' };

  const next = ordered.find((c) => !finished(c));
  if (next) return { character: next, started: true, reason: 'next-unfinished' };

  /* Everything is done. Go to the last one worked on rather than nowhere. */
  const last = [...ordered].reverse().find(touched) ?? ordered[ordered.length - 1];
  return { character: last, started: true, reason: 'all-finished' };
}
