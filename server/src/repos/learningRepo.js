/**
 * Data access for units, characters and a learner's progress through them.
 *
 * Two implementations, same shape: one backed by MySQL for the running server,
 * one held in memory for the tests. The tests exercise the routes without a
 * database, which keeps them fast and means a failing test points at the logic
 * rather than at the developer's MySQL configuration.
 */

export function createLearningRepo(pool) {
  return {
    async allUnits() {
      const [rows] = await pool.query(
        'SELECT unit_id, unit_code, title, sequence_no, unlock_threshold FROM unit ORDER BY sequence_no'
      );
      return rows;
    },

    async unitByCode(code) {
      const [rows] = await pool.query(
        'SELECT unit_id, unit_code, title, sequence_no, unlock_threshold FROM unit WHERE unit_code = ?',
        [code]
      );
      return rows[0] ?? null;
    },

    async allCharacters() {
      const [rows] = await pool.query(
        `SELECT character_id, unit_id, letter, dot_pattern, tactile_description, sequence_no
           FROM braille_character
          ORDER BY unit_id, sequence_no`
      );
      return rows;
    },

    async charactersInUnit(unitId) {
      const [rows] = await pool.query(
        `SELECT character_id, unit_id, letter, dot_pattern, tactile_description, sequence_no
           FROM braille_character
          WHERE unit_id = ?
          ORDER BY sequence_no`,
        [unitId]
      );
      return rows;
    },

    async characterByLetter(letter) {
      const [rows] = await pool.query(
        `SELECT character_id, unit_id, letter, dot_pattern, tactile_description, sequence_no
           FROM braille_character
          WHERE letter = ?`,
        [letter]
      );
      return rows[0] ?? null;
    },

    async masteryFor(learnerId) {
      const [rows] = await pool.query(
        `SELECT character_id, state, accuracy, last_attempt_at
           FROM character_mastery
          WHERE learner_id = ?`,
        [learnerId]
      );
      return rows;
    },

    async progressFor(learnerId) {
      const [rows] = await pool.query(
        `SELECT character_id, status, completed_at
           FROM lesson_progress
          WHERE learner_id = ?`,
        [learnerId]
      );
      return rows;
    },

    /* Upserts, so re-opening a lesson does not create a second row. The unique
       key on (learner_id, character_id) is what makes this safe. */
    async recordLessonStatus(learnerId, characterId, status, completedAt) {
      await pool.query(
        `INSERT INTO lesson_progress (learner_id, character_id, status, completed_at)
              VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status), completed_at = VALUES(completed_at)`,
        [learnerId, characterId, status, completedAt]
      );
    },

    async recordMastery(learnerId, characterId, { state, accuracy, lastAttemptAt }) {
      await pool.query(
        `INSERT INTO character_mastery (learner_id, character_id, state, accuracy, last_attempt_at)
              VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE state = VALUES(state), accuracy = VALUES(accuracy),
                                 last_attempt_at = VALUES(last_attempt_at)`,
        [learnerId, characterId, state, accuracy, lastAttemptAt]
      );
    },
  };
}

/**
 * In-memory double used by the tests.
 *
 * `seed` lets a test supply its own units and characters. Without it the
 * double starts empty, so a test that forgets to seed fails loudly instead of
 * passing against data it did not intend.
 */
export function createMemoryLearningRepo(seed = {}) {
  const units = [...(seed.units ?? [])];
  const characters = [...(seed.characters ?? [])];
  const mastery = new Map();   // `${learnerId}:${characterId}` -> row
  const progress = new Map();

  const key = (l, c) => `${l}:${c}`;

  return {
    async allUnits() {
      return [...units].sort((a, b) => a.sequence_no - b.sequence_no);
    },
    async unitByCode(code) {
      return units.find((u) => u.unit_code === code) ?? null;
    },
    async allCharacters() {
      return [...characters];
    },
    async charactersInUnit(unitId) {
      return characters
        .filter((c) => c.unit_id === unitId)
        .sort((a, b) => a.sequence_no - b.sequence_no);
    },
    async characterByLetter(letter) {
      return characters.find((c) => c.letter === letter) ?? null;
    },
    async masteryFor(learnerId) {
      return [...mastery.entries()]
        .filter(([k]) => k.startsWith(`${learnerId}:`))
        .map(([, v]) => v);
    },
    async progressFor(learnerId) {
      return [...progress.entries()]
        .filter(([k]) => k.startsWith(`${learnerId}:`))
        .map(([, v]) => v);
    },
    async recordLessonStatus(learnerId, characterId, status, completedAt) {
      progress.set(key(learnerId, characterId), {
        character_id: characterId, status, completed_at: completedAt,
      });
    },
    async recordMastery(learnerId, characterId, { state, accuracy, lastAttemptAt }) {
      mastery.set(key(learnerId, characterId), {
        character_id: characterId, state, accuracy, last_attempt_at: lastAttemptAt,
      });
    },
  };
}
