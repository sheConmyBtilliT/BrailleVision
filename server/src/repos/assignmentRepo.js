/**
 * Assignments, answer keys, submissions, results and drills.
 *
 * As with the other repositories there are two implementations with the same
 * shape: MySQL for the server, in-memory for the tests.
 */

export function createAssignmentRepo(pool) {
  return {
    async create({ classId, createdBy, unitId, title, dueDate, maxAttempts, status,
                   releaseFeedback = true, learnerId = null }) {
      const [r] = await pool.query(
        `INSERT INTO assignment
           (class_id, created_by, unit_id, title, due_date, max_attempts,
            status, release_feedback, learner_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [classId, createdBy, unitId, title, dueDate, maxAttempts, status,
         releaseFeedback ? 1 : 0, learnerId]
      );
      return r.insertId;
    },

    async addWord(assignmentId, wordText, sequenceNo, cells) {
      const [r] = await pool.query(
        'INSERT INTO answer_key_word (assignment_id, word_text, sequence_no) VALUES (?, ?, ?)',
        [assignmentId, wordText, sequenceNo]
      );
      const wordId = r.insertId;
      if (cells.length) {
        await pool.query(
          'INSERT INTO answer_key_cell (word_id, position, dot_pattern) VALUES ?',
          [cells.map((p, i) => [wordId, i, p])]
        );
      }
      return wordId;
    },

    async publish(assignmentId) {
      await pool.query('UPDATE assignment SET status = ? WHERE assignment_id = ?',
        ['published', assignmentId]);
    },

    async byId(assignmentId) {
      const [rows] = await pool.query(
        'SELECT * FROM assignment WHERE assignment_id = ?', [assignmentId]);
      return rows[0] ?? null;
    },

    /* Published assignments visible to a learner: either set to their class or
       set to no class at all. */
    async publishedFor(learnerId) {
      const [rows] = await pool.query(
        `SELECT a.*,
                (SELECT COUNT(*) FROM submission s
                  WHERE s.assignment_id = a.assignment_id AND s.learner_id = ?) AS attempts
           FROM assignment a
           LEFT JOIN enrolment e ON e.class_id = a.class_id
          WHERE a.status = 'published'
            AND (a.class_id IS NULL OR e.learner_id = ?)
            /* FR 3.6 — an assignment set for one learner must reach that
               learner only. Without this clause learner_id was stored and
               then ignored, so work meant for one child appeared for the
               whole class. */
            AND (a.learner_id IS NULL OR a.learner_id = ?)
          GROUP BY a.assignment_id
          ORDER BY a.due_date IS NULL, a.due_date, a.assignment_id`,
        [learnerId, learnerId, learnerId]
      );
      return rows;
    },

    async createdBy(teacherId) {
      const [rows] = await pool.query(
        'SELECT * FROM assignment WHERE created_by = ? ORDER BY assignment_id DESC',
        [teacherId]
      );
      return rows;
    },

    async answerKey(assignmentId) {
      const [words] = await pool.query(
        'SELECT word_id, word_text, sequence_no FROM answer_key_word WHERE assignment_id = ? ORDER BY sequence_no',
        [assignmentId]
      );
      if (!words.length) return [];
      const [cells] = await pool.query(
        `SELECT word_id, position, dot_pattern FROM answer_key_cell
          WHERE word_id IN (?) ORDER BY word_id, position`,
        [words.map((w) => w.word_id)]
      );
      const byWord = new Map(words.map((w) => [w.word_id, []]));
      for (const c of cells) byWord.get(c.word_id)?.push(c.dot_pattern);
      return words.map((w) => ({ ...w, cells: byWord.get(w.word_id) ?? [] }));
    },

    async nextAttemptNo(assignmentId, learnerId) {
      const [rows] = await pool.query(
        'SELECT COALESCE(MAX(attempt_no), 0) + 1 AS n FROM submission WHERE assignment_id = ? AND learner_id = ?',
        [assignmentId, learnerId]
      );
      return rows[0].n;
    },

    async createSubmission({ assignmentId, learnerId, attemptNo, imagePath, overallConfidence }) {
      const [r] = await pool.query(
        `INSERT INTO submission (assignment_id, learner_id, attempt_no, image_path, overall_confidence)
              VALUES (?, ?, ?, ?, ?)`,
        [assignmentId, learnerId, attemptNo, imagePath, overallConfidence]
      );
      return r.insertId;
    },

    async addRecognisedCells(submissionId, cells) {
      if (!cells.length) return;
      await pool.query(
        'INSERT INTO recognised_cell (submission_id, word_index, position, dot_pattern, confidence) VALUES ?',
        [cells.map((c) => [submissionId, c.wordIndex, c.position, c.pattern,
          Math.round(c.confidence * 10000) / 100])]
      );
    },

    async createResult({ submissionId, scoreAwarded, totalWords, released }) {
      const [r] = await pool.query(
        `INSERT INTO mark_result (submission_id, score_awarded, total_words, released)
              VALUES (?, ?, ?, ?)`,
        [submissionId, scoreAwarded, totalWords, released]
      );
      return r.insertId;
    },

    async addMistakes(resultId, rows) {
      if (!rows.length) return;
      await pool.query(
        `INSERT INTO mistake
           (result_id, word_index, cell_position, error_type, expected_letter,
            expected_pattern, written_pattern, explanation)
         VALUES ?`,
        [rows.map((m) => [resultId, m.wordIndex, m.cellPosition, m.errorType,
          m.expectedLetter ?? null, m.expectedPattern, m.writtenPattern, m.explanation])]
      );
    },

    async submissionsFor(assignmentId, learnerId) {
      const [rows] = await pool.query(
        `SELECT s.*, r.result_id, r.score_awarded, r.total_words, r.released, r.teacher_note
           FROM submission s
           LEFT JOIN mark_result r ON r.submission_id = s.submission_id
          WHERE s.assignment_id = ? AND s.learner_id = ?
          ORDER BY s.attempt_no`,
        [assignmentId, learnerId]
      );
      return rows;
    },

    async resultDetail(submissionId) {
      const [[result]] = await pool.query(
        'SELECT * FROM mark_result WHERE submission_id = ?', [submissionId]);
      if (!result) return null;
      const [mistakes] = await pool.query(
        'SELECT * FROM mistake WHERE result_id = ? ORDER BY word_index, cell_position',
        [result.result_id]
      );
      return { result, mistakes };
    },

    async createDrill(learnerId, characterIds, { nextDueAt, intervalDays }) {
      const [r] = await pool.query(
        'INSERT INTO drill (learner_id, next_due_at, interval_days) VALUES (?, ?, ?)',
        [learnerId, nextDueAt, intervalDays]
      );
      const drillId = r.insertId;
      if (characterIds.length) {
        await pool.query('INSERT INTO drill_character (drill_id, character_id) VALUES ?',
          [characterIds.map((id) => [drillId, id])]);
      }
      return drillId;
    },

    async drillsFor(learnerId) {
      const [rows] = await pool.query(
        `SELECT d.*, GROUP_CONCAT(c.letter ORDER BY c.sequence_no) AS letters
           FROM drill d
           LEFT JOIN drill_character dc ON dc.drill_id = d.drill_id
           LEFT JOIN braille_character c ON c.character_id = dc.character_id
          WHERE d.learner_id = ?
          GROUP BY d.drill_id
          ORDER BY d.next_due_at IS NULL, d.next_due_at, d.drill_id DESC`,
        [learnerId]
      );
      return rows;
    },

    async updateDrill(drillId, { repetition, intervalDays, easeFactor, nextDueAt, status }) {
      await pool.query(
        `UPDATE drill SET repetition = ?, interval_days = ?, ease_factor = ?,
                          next_due_at = ?, status = ?
          WHERE drill_id = ?`,
        [repetition, intervalDays, easeFactor, nextDueAt, status, drillId]
      );
    },

    async drillById(drillId) {
      const [rows] = await pool.query('SELECT * FROM drill WHERE drill_id = ?', [drillId]);
      return rows[0] ?? null;
    },

    /* FR 3.4 — edit a draft. Words are replaced wholesale rather than
       patched: the key cells are generated from the words, so a partial
       update could leave cells belonging to a word no longer set. */
    async update(assignmentId, patch, words) {
      const sets = [], args = [];
      if (patch.title !== undefined)       { sets.push('title = ?');        args.push(patch.title); }
      if (patch.dueDate !== undefined)     { sets.push('due_date = ?');     args.push(patch.dueDate); }
      if (patch.maxAttempts !== undefined) { sets.push('max_attempts = ?'); args.push(patch.maxAttempts); }
      if (patch.classId !== undefined)     { sets.push('class_id = ?');     args.push(patch.classId); }
      if (patch.learnerId !== undefined)   { sets.push('learner_id = ?');   args.push(patch.learnerId); }
      if (patch.releaseFeedback !== undefined) {
        sets.push('release_feedback = ?'); args.push(patch.releaseFeedback ? 1 : 0);
      }
      if (sets.length) {
        await pool.query(`UPDATE assignment SET ${sets.join(', ')} WHERE assignment_id = ?`,
          [...args, assignmentId]);
      }
      if (words) {
        await pool.query('DELETE FROM answer_key_word WHERE assignment_id = ?', [assignmentId]);
        for (const [i, w] of words.entries()) await this.addWord(assignmentId, w.word, i, w.cells);
      }
    },

    async submissionCount(assignmentId) {
      const [[row]] = await pool.query(
        'SELECT COUNT(*) AS n FROM submission WHERE assignment_id = ?', [assignmentId]);
      return Number(row.n);
    },

    async remove(assignmentId) {
      /* The foreign keys cascade from assignment through answer_key_word,
         submission, mark_result and mistake, so one delete is enough. */
      await pool.query('DELETE FROM assignment WHERE assignment_id = ?', [assignmentId]);
    },

    /* FR 3.15 — flag the learner's best attempt, recomputed after each
       marking so the flag is always current rather than worked out at read
       time. Ties go to the earlier attempt. */
    async refreshBestAttempt(assignmentId, learnerId) {
      await pool.query(
        'UPDATE submission SET is_best = FALSE WHERE assignment_id = ? AND learner_id = ?',
        [assignmentId, learnerId]
      );
      await pool.query(
        `UPDATE submission s
           JOIN (SELECT s2.submission_id
                   FROM submission s2
                   JOIN mark_result r2 ON r2.submission_id = s2.submission_id
                  WHERE s2.assignment_id = ? AND s2.learner_id = ?
                  ORDER BY r2.score_awarded DESC, s2.attempt_no ASC
                  LIMIT 1) best ON best.submission_id = s.submission_id
            SET s.is_best = TRUE`,
        [assignmentId, learnerId]
      );
    },
  };
}

/** In-memory double for the tests. */
export function createMemoryAssignmentRepo() {
  const assignments = [];
  const words = [];
  const submissions = [];
  const recognised = [];
  const results = [];
  const mistakes = [];
  const drills = [];
  let seq = 1;

  return {
    _assignments: assignments, _submissions: submissions,
    _results: results, _mistakes: mistakes, _drills: drills,

    /* The MySQL repo returns snake_case rows; this one must too, or a route
       that works against the database fails only in the tests. */
    async create(a) {
      const id = seq++;
      assignments.push({
        assignment_id: id,
        class_id: a.classId ?? null,
        created_by: a.createdBy,
        unit_id: a.unitId ?? null,
        title: a.title,
        due_date: a.dueDate ?? null,
        max_attempts: a.maxAttempts ?? 3,
        status: a.status ?? 'draft',
        release_feedback: a.releaseFeedback === false ? 0 : 1,
        learner_id: a.learnerId ?? null,
      });
      return id;
    },
    async addWord(assignmentId, wordText, sequenceNo, cells) {
      const id = seq++;
      words.push({ word_id: id, assignment_id: assignmentId, word_text: wordText,
        sequence_no: sequenceNo, cells });
      return id;
    },
    async publish(id) {
      const a = assignments.find((x) => x.assignment_id === id);
      if (a) a.status = 'published';
    },
    async byId(id) {
      return assignments.find((a) => a.assignment_id === id) ?? null;
    },
    async publishedFor(learnerId) {
      return assignments.filter((a) => a.status === 'published'
        && (a.learner_id == null || Number(a.learner_id) === Number(learnerId))).map((a) => ({
        ...a,
        attempts: submissions.filter(
          (s) => s.assignment_id === a.assignment_id && s.learner_id === learnerId).length,
      }));
    },
    async createdBy(teacherId) {
      return assignments.filter((a) => a.created_by === teacherId);
    },
    async answerKey(assignmentId) {
      return words.filter((w) => w.assignment_id === assignmentId)
        .sort((a, b) => a.sequence_no - b.sequence_no);
    },
    async nextAttemptNo(assignmentId, learnerId) {
      return submissions.filter(
        (s) => s.assignment_id === assignmentId && s.learner_id === learnerId).length + 1;
    },
    async createSubmission(s) {
      const id = seq++;
      submissions.push({
        submission_id: id,
        assignment_id: s.assignmentId, learner_id: s.learnerId,
        attempt_no: s.attemptNo, image_path: s.imagePath ?? null,
        overall_confidence: s.overallConfidence,
      });
      return id;
    },
    /* The columns below are NOT NULL in the schema. The double enforces that
       too, because a missing field here silently stored undefined and the
       failure only appeared against a real database. */
    async addRecognisedCells(submissionId, cells) {
      for (const c of cells) {
        for (const field of ['wordIndex', 'position', 'pattern', 'confidence']) {
          if (c[field] === undefined || c[field] === null) {
            throw new Error(`recognised_cell.${field} cannot be null`);
          }
        }
        recognised.push({ submission_id: submissionId, ...c });
      }
    },
    async createResult(r) {
      const id = seq++;
      results.push({
        result_id: id, submission_id: r.submissionId,
        score_awarded: r.scoreAwarded, total_words: r.totalWords,
        released: r.released ? 1 : 0, teacher_note: null,
      });
      return id;
    },
    async addMistakes(resultId, rows) {
      for (const m of rows) mistakes.push({ result_id: resultId, ...m });
    },
    async submissionsFor(assignmentId, learnerId) {
      return submissions
        .filter((s) => s.assignment_id === assignmentId && s.learner_id === learnerId)
        .map((s) => {
          const r = results.find((x) => x.submission_id === s.submission_id);
          return { ...s, ...(r ?? {}) };
        });
    },
    async resultDetail(submissionId) {
      const result = results.find((r) => r.submission_id === submissionId);
      if (!result) return null;
      return { result, mistakes: mistakes.filter((m) => m.result_id === result.result_id) };
    },
    async createDrill(learnerId, characterIds, { nextDueAt, intervalDays }) {
      const id = seq++;
      drills.push({ drill_id: id, learner_id: learnerId, characterIds,
        next_due_at: nextDueAt, interval_days: intervalDays,
        repetition: 0, ease_factor: 2.5, status: 'pending' });
      return id;
    },
    async drillsFor(learnerId) {
      return drills.filter((d) => d.learner_id === learnerId);
    },
    async updateDrill(drillId, patch) {
      const d = drills.find((x) => x.drill_id === drillId);
      if (d) Object.assign(d, patch, {
        next_due_at: patch.nextDueAt, interval_days: patch.intervalDays,
        ease_factor: patch.easeFactor,
      });
    },
    async drillById(drillId) {
      return drills.find((d) => d.drill_id === drillId) ?? null;
    },

    async update(assignmentId, patch, newWords) {
      const a = assignments.find((x) => x.assignment_id === assignmentId);
      if (a) {
        if (patch.title !== undefined) a.title = patch.title;
        if (patch.dueDate !== undefined) a.due_date = patch.dueDate;
        if (patch.maxAttempts !== undefined) a.max_attempts = patch.maxAttempts;
        if (patch.releaseFeedback !== undefined) {
          a.release_feedback = patch.releaseFeedback ? 1 : 0;
        }
      }
      if (newWords) {
        for (let i = words.length - 1; i >= 0; i--) {
          if (words[i].assignment_id === assignmentId) words.splice(i, 1);
        }
        for (const [i, w] of newWords.entries()) await this.addWord(assignmentId, w.word, i, w.cells);
      }
    },
    async submissionCount(assignmentId) {
      return submissions.filter((x) => x.assignment_id === assignmentId).length;
    },
    async remove(assignmentId) {
      for (let i = assignments.length - 1; i >= 0; i--) {
        if (assignments[i].assignment_id === assignmentId) assignments.splice(i, 1);
      }
    },
    async refreshBestAttempt(assignmentId, learnerId) {
      const mine = submissions.filter(
        (x) => x.assignment_id === assignmentId && x.learner_id === learnerId);
      let best = null;
      for (const sub of mine) {
        sub.is_best = false;
        const r = results.find((x) => x.submission_id === sub.submission_id);
        if (!r) continue;
        if (!best || r.score_awarded > best.score
            || (r.score_awarded === best.score && sub.attempt_no < best.attempt)) {
          best = { sub, score: r.score_awarded, attempt: sub.attempt_no };
        }
      }
      if (best) best.sub.is_best = true;
    },
  };
}
