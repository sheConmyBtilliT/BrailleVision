/**
 * Who may see whose data.
 *
 * Every dashboard reads another person's learning record, so this is the one
 * place that decides whether they are allowed to. It is deliberately small and
 * pure: given a viewer, a learner, and the links that exist, may they look?
 *
 * The rules:
 *   - a learner may always see their own record, and only their own;
 *   - a caregiver may see a learner they are linked to;
 *   - a teacher may see a learner enrolled in a class they own.
 *
 * Nothing grants access by role alone. A teacher is not entitled to every
 * learner in the system, only to the ones in their own classes — which is the
 * difference between a school system and a data leak.
 */

export const Denied = {
  NOT_SELF: 'A learner may only see their own progress.',
  NOT_LINKED: 'You are not linked to that learner.',
  NOT_IN_YOUR_CLASS: 'That learner is not in any of your classes.',
  UNKNOWN_ROLE: 'Your account type cannot view learner records.',
};

/**
 * @param viewer      { userId, role }
 * @param learnerId   the learner whose record is wanted
 * @param links       { caregiverLearnerIds: number[], classLearnerIds: number[] }
 * @returns { allowed: true } | { allowed: false, reason: string }
 */
export function mayViewLearner(viewer, learnerId, links = {}) {
  const target = Number(learnerId);
  const self = Number(viewer?.userId);

  if (!Number.isFinite(target)) return { allowed: false, reason: Denied.UNKNOWN_ROLE };

  if (viewer?.role === 'learner') {
    return self === target
      ? { allowed: true }
      : { allowed: false, reason: Denied.NOT_SELF };
  }

  if (viewer?.role === 'caregiver') {
    const linked = (links.caregiverLearnerIds ?? []).map(Number);
    return linked.includes(target)
      ? { allowed: true }
      : { allowed: false, reason: Denied.NOT_LINKED };
  }

  if (viewer?.role === 'teacher') {
    const taught = (links.classLearnerIds ?? []).map(Number);
    return taught.includes(target)
      ? { allowed: true }
      : { allowed: false, reason: Denied.NOT_IN_YOUR_CLASS };
  }

  return { allowed: false, reason: Denied.UNKNOWN_ROLE };
}

/** A teacher may only act on a class they own. */
export function mayManageClass(viewer, classId, ownedClassIds = []) {
  if (viewer?.role !== 'teacher') return { allowed: false, reason: Denied.UNKNOWN_ROLE };
  return ownedClassIds.map(Number).includes(Number(classId))
    ? { allowed: true }
    : { allowed: false, reason: 'That is not your class.' };
}
