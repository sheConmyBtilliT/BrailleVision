/**
 * Read-only queries behind the three dashboards.
 *
 * Separate from the other repositories because these are aggregations rather
 * than record access, and because keeping them in one place makes it obvious
 * which queries run per learner and which run per class — the ones that would
 * need an index if a real school ever used this.
 */

export function createAnalyticsRepo(pool) {
  return {
    /* The learner ids a caregiver is linked to, used by the access check. */
    async caregiverLearnerIds(caregiverId) {
      const [rows] = await pool.query(
        'SELECT learner_id FROM caregiver_link WHERE caregiver_id = ?', [caregiverId]);
      return rows.map((r) => r.learner_id);
    },

    /* The learner ids in any class this teacher owns. */
    async classLearnerIds(teacherId) {
      const [rows] = await pool.query(
        `SELECT DISTINCT e.learner_id
           FROM enrolment e
           JOIN \`class\` c ON c.class_id = e.class_id
          WHERE c.teacher_id = ?`,
        [teacherId]
      );
      return rows.map((r) => r.learner_id);
    },

    async ownedClassIds(teacherId) {
      const [rows] = await pool.query(
        'SELECT class_id FROM `class` WHERE teacher_id = ?', [teacherId]);
      return rows.map((r) => r.class_id);
    },

    async learner(learnerId) {
      const [rows] = await pool.query(
        'SELECT user_id, name, email FROM `user` WHERE user_id = ? AND role = ?',
        [learnerId, 'learner']
      );
      return rows[0] ?? null;
    },

    async masteryRows(learnerId) {
      const [rows] = await pool.query(
        'SELECT character_id, state, accuracy FROM character_mastery WHERE learner_id = ?',
        [learnerId]
      );
      return rows;
    },

    async resultRows(learnerId) {
      const [rows] = await pool.query(
        /* FR 4.13 - a result the teacher is still checking must not appear in
           anyone's figures. Without the released test the mark was withheld
           from the learner's assignment page and then handed straight back on
           their Progress page, and shown to the caregiver as well, which
           defeats the hold entirely: a caregiver who can see the score simply
           tells the child. */
        `SELECT s.submission_id, s.attempt_no, s.submitted_at,
                r.score_awarded, r.total_words, a.title
           FROM submission s
           JOIN mark_result r ON r.submission_id = s.submission_id
           JOIN assignment a  ON a.assignment_id = s.assignment_id
          WHERE s.learner_id = ? AND r.released = TRUE
          ORDER BY s.submitted_at, s.submission_id`,
        [learnerId]
      );
      return rows;
    },

    async mistakeRows(learnerId) {
      const [rows] = await pool.query(
        /* FR 4.13 - as above. "The letters giving the most trouble are b"
           reveals the content of a held result just as surely as the score
           does, so unreleased mistakes are excluded too. */
        `SELECT m.error_type, m.expected_letter, m.expected_pattern
           FROM mistake m
           JOIN mark_result r ON r.result_id = m.result_id
           JOIN submission s  ON s.submission_id = r.submission_id
          WHERE s.learner_id = ? AND r.released = TRUE`,
        [learnerId]
      );
      return rows;
    },

    async characterTotal() {
      const [[row]] = await pool.query('SELECT COUNT(*) AS n FROM braille_character');
      return Number(row.n);
    },

    /* One row per learner in a class, with their headline figures. LEFT JOINs
       throughout so a learner who has done nothing still appears — a teacher
       most needs to see the child who has not started. */
    async classRows(classId) {
      const [rows] = await pool.query(
        `SELECT u.user_id AS learner_id, u.name,
                (SELECT COUNT(*) FROM character_mastery cm
                  WHERE cm.learner_id = u.user_id AND cm.state = 'mastered') AS mastered,
                COUNT(DISTINCT s.submission_id) AS attempts,
                AVG(CASE WHEN r.total_words > 0
                         THEN r.score_awarded / r.total_words * 100 END) AS avg_percent,
                MAX(s.submitted_at) AS last_active
           FROM enrolment e
           JOIN \`user\` u        ON u.user_id = e.learner_id
           LEFT JOIN submission s ON s.learner_id = u.user_id
           LEFT JOIN mark_result r ON r.submission_id = s.submission_id
          WHERE e.class_id = ?
          GROUP BY u.user_id, u.name
          ORDER BY u.name`,
        [classId]
      );
      return rows;
    },

    async classById(classId) {
      const [rows] = await pool.query(
        'SELECT class_id, teacher_id, class_name, academic_year FROM `class` WHERE class_id = ?',
        [classId]
      );
      return rows[0] ?? null;
    },

    /* Every learner's latest result for one assignment. */
    async assignmentResults(assignmentId) {
      const [rows] = await pool.query(
        `SELECT u.user_id AS learner_id, u.name,
                s.submission_id, s.attempt_no, s.submitted_at,
                r.result_id, r.score_awarded, r.total_words, r.released, r.teacher_note
           FROM submission s
           JOIN \`user\` u         ON u.user_id = s.learner_id
           LEFT JOIN mark_result r ON r.submission_id = s.submission_id
          WHERE s.assignment_id = ?
          ORDER BY u.name, s.attempt_no`,
        [assignmentId]
      );
      return rows;
    },

    async setResultRelease(resultId, { released, teacherNote }) {
      await pool.query(
        'UPDATE mark_result SET released = ?, teacher_note = ? WHERE result_id = ?',
        [released ? 1 : 0, teacherNote ?? null, resultId]
      );
    },

    async resultById(resultId) {
      const [rows] = await pool.query(
        `SELECT r.*, s.assignment_id, a.created_by
           FROM mark_result r
           JOIN submission s  ON s.submission_id = r.submission_id
           JOIN assignment a  ON a.assignment_id = s.assignment_id
          WHERE r.result_id = ?`,
        [resultId]
      );
      return rows[0] ?? null;
    },

    /* Dates on which a learner did anything, for the streak (FR 5.3). */
    async activityDates(learnerId) {
      const [rows] = await pool.query(
        `SELECT DATE(submitted_at) AS d FROM submission WHERE learner_id = ?
         UNION
         SELECT DATE(completed_at) AS d FROM lesson_progress
          WHERE learner_id = ? AND completed_at IS NOT NULL`,
        [learnerId, learnerId]
      );
      return rows.map((r) => r.d);
    },

    /* Per-character attempts and mistakes across a class (FR 5.12). */
    async classErrorRows(classId) {
      const [rows] = await pool.query(
        `SELECT c.letter, c.dot_pattern,
                COUNT(rc.recognised_cell_id) AS attempts,
                (SELECT COUNT(*)
                   FROM mistake mk
                   JOIN mark_result mr2 ON mr2.result_id = mk.result_id
                   JOIN submission s2   ON s2.submission_id = mr2.submission_id
                   JOIN enrolment e2    ON e2.learner_id = s2.learner_id
                  WHERE e2.class_id = ? AND mk.expected_letter = c.letter) AS mistakes
           FROM braille_character c
           LEFT JOIN recognised_cell rc ON rc.dot_pattern = c.dot_pattern
           LEFT JOIN submission s       ON s.submission_id = rc.submission_id
           LEFT JOIN enrolment e        ON e.learner_id = s.learner_id AND e.class_id = ?
          WHERE c.letter REGEXP '^[a-z]$'
          GROUP BY c.character_id, c.letter, c.dot_pattern`,
        [classId, classId]
      );
      return rows;
    },

    /* Submissions a teacher has not released yet (FR 5.10). */
    async awaitingReview(teacherId) {
      const [rows] = await pool.query(
        `SELECT s.submission_id, s.attempt_no, s.submitted_at,
                r.result_id, r.score_awarded, r.total_words, r.released, r.overridden_by,
                u.user_id AS learner_id, u.name AS learner_name,
                a.assignment_id, a.title
           FROM submission s
           JOIN mark_result r ON r.submission_id = s.submission_id
           JOIN assignment a  ON a.assignment_id = s.assignment_id
           JOIN \`user\` u    ON u.user_id = s.learner_id
          WHERE a.created_by = ? AND r.released = FALSE
          ORDER BY s.submitted_at`,
        [teacherId]
      );
      return rows;
    },

    async overrideResult(resultId, { scoreAwarded, teacherId, teacherNote }) {
      await pool.query(
        `UPDATE mark_result
            SET score_awarded = ?, overridden_by = ?, teacher_note = COALESCE(?, teacher_note)
          WHERE result_id = ?`,
        [scoreAwarded, teacherId, teacherNote ?? null, resultId]
      );
    },
  };
}

/** In-memory double for the tests. */
export function createMemoryAnalyticsRepo(state = {}) {
  const s = {
    links: [], enrolments: [], classes: [], users: [],
    mastery: [], results: [], mistakes: [], characterTotal: 44,
    ...state,
  };
  return {
    _state: s,
    async caregiverLearnerIds(id) {
      return s.links.filter((l) => l.caregiver_id === id).map((l) => l.learner_id);
    },
    async classLearnerIds(teacherId) {
      const owned = s.classes.filter((c) => c.teacher_id === teacherId).map((c) => c.class_id);
      return s.enrolments.filter((e) => owned.includes(e.class_id)).map((e) => e.learner_id);
    },
    async ownedClassIds(teacherId) {
      return s.classes.filter((c) => c.teacher_id === teacherId).map((c) => c.class_id);
    },
    async learner(id) {
      return s.users.find((u) => u.user_id === id && u.role === 'learner') ?? null;
    },
    async masteryRows(id) { return s.mastery.filter((m) => m.learner_id === id); },
    /* These mirror the SQL above, including the released test. A double that
       is more permissive than the real query is not a simplification, it is a
       blind spot: the unreleased-result leak these now guard against was
       invisible at unit level precisely because the doubles ignored the
       column the real query reads. Treat an unset released flag as released,
       because most fixtures never set it and ordinary marking releases
       immediately. */
    async resultRows(id) {
      return s.results.filter((r) => r.learner_id === id && r.released !== false
        && r.released !== 0);
    },
    async mistakeRows(id) {
      return s.mistakes.filter((m) => m.learner_id === id && m.released !== false
        && m.released !== 0);
    },
    async characterTotal() { return s.characterTotal; },
    async classById(id) { return s.classes.find((c) => c.class_id === id) ?? null; },
    async classRows(classId) {
      const ids = s.enrolments.filter((e) => e.class_id === classId).map((e) => e.learner_id);
      return ids.map((id) => {
        const rs = s.results.filter((r) => r.learner_id === id);
        return {
          learner_id: id,
          name: s.users.find((u) => u.user_id === id)?.name ?? `Learner ${id}`,
          mastered: s.mastery.filter((m) => m.learner_id === id && m.state === 'mastered').length,
          attempts: rs.length,
          avg_percent: rs.length
            ? rs.reduce((a, r) => a + (r.score_awarded / r.total_words) * 100, 0) / rs.length
            : null,
          last_active: rs[rs.length - 1]?.submitted_at ?? null,
        };
      });
    },
    async assignmentResults() { return []; },
    async setResultRelease() {},
    async resultById() { return null; },
    async activityDates(id) {
      return (s.results.filter((r) => r.learner_id === id).map((r) => r.submitted_at))
        .concat(s.activity ?? []);
    },
    async classErrorRows() { return s.errorRows ?? []; },
    async awaitingReview() { return s.awaiting ?? []; },
    async overrideResult() {},
  };
}
