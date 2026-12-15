/**
 * User, preference and link persistence.
 *
 * Two implementations behind one interface: MySQL for the running system, and
 * an in-memory one so the API can be tested without a database. This is the
 * LearningRecordRepository boundary from the class diagram (Figure 4.29) —
 * routes never write SQL directly.
 *
 * Interface:
 *   findByEmail(email)            -> user | null
 *   findById(id)                  -> user | null
 *   create({name,email,hash,role})-> user
 *   recordFailedLogin(id, state)  -> void
 *   clearFailedLogins(id)         -> void
 *   updateProfile(id, {name,email})
 *   getPreferences(userId)        -> preferences
 *   updatePreferences(userId, patch)
 *   linkCaregiver(caregiverId, learnerId, relationship)
 *   learnersFor(caregiverId)      -> user[]
 *   enrol(classId, learnerId)
 *   classesFor(teacherId)         -> class[]
 */

const DEFAULT_PREFERENCES = {
  text_scale: 1.0,
  high_contrast: false,
  speech_enabled: true,
  haptic_enabled: false,
};

/* ── MySQL ──────────────────────────────────────────────────────────── */

export function createUserRepo(pool) {
  const one = async (sql, params) => {
    const [rows] = await pool.query(sql, params);
    return rows[0] ?? null;
  };

  return {
    async findByEmail(email) {
      return one('SELECT * FROM `user` WHERE email = ? LIMIT 1', [email]);
    },

    async findById(id) {
      return one('SELECT * FROM `user` WHERE user_id = ? LIMIT 1', [id]);
    },

    async create({ name, email, hash, role }) {
      const [res] = await pool.query(
        'INSERT INTO `user` (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
        [name, email, hash, role]
      );
      await pool.query(
        'INSERT INTO accessibility_preference (user_id) VALUES (?)',
        [res.insertId]
      );
      return this.findById(res.insertId);
    },

    async recordFailedLogin(id, { failed_attempts, locked_until }) {
      await pool.query(
        'UPDATE `user` SET failed_attempts = ?, locked_until = ? WHERE user_id = ?',
        [failed_attempts, locked_until, id]
      );
    },

    async clearFailedLogins(id) {
      await pool.query(
        'UPDATE `user` SET failed_attempts = 0, locked_until = NULL WHERE user_id = ?',
        [id]
      );
    },

    async updateProfile(id, patch) {
      const fields = [], values = [];
      if (patch.name)  { fields.push('name = ?');  values.push(patch.name); }
      if (patch.email) { fields.push('email = ?'); values.push(patch.email); }
      if (!fields.length) return this.findById(id);
      values.push(id);
      await pool.query(`UPDATE \`user\` SET ${fields.join(', ')} WHERE user_id = ?`, values);
      return this.findById(id);
    },

    async getPreferences(userId) {
      const row = await one(
        'SELECT * FROM accessibility_preference WHERE user_id = ? LIMIT 1', [userId]
      );
      return row ?? { user_id: userId, ...DEFAULT_PREFERENCES };
    },

    async updatePreferences(userId, patch) {
      const cols = Object.keys(patch);
      if (!cols.length) return this.getPreferences(userId);
      await pool.query(
        `UPDATE accessibility_preference SET ${cols.map((c) => `${c} = ?`).join(', ')}
         WHERE user_id = ?`,
        [...cols.map((c) => patch[c]), userId]
      );
      return this.getPreferences(userId);
    },

    async linkCaregiver(caregiverId, learnerId, relationship) {
      await pool.query(
        `INSERT INTO caregiver_link (caregiver_id, learner_id, relationship)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE relationship = VALUES(relationship)`,
        [caregiverId, learnerId, relationship]
      );
    },

    async learnersFor(caregiverId) {
      const [rows] = await pool.query(
        `SELECT u.* FROM \`user\` u
         JOIN caregiver_link l ON l.learner_id = u.user_id
         WHERE l.caregiver_id = ?`,
        [caregiverId]
      );
      return rows;
    },

    async enrol(classId, learnerId) {
      await pool.query(
        `INSERT IGNORE INTO enrolment (class_id, learner_id) VALUES (?, ?)`,
        [classId, learnerId]
      );
    },

    async classesFor(teacherId) {
      const [rows] = await pool.query(
        'SELECT * FROM `class` WHERE teacher_id = ?', [teacherId]
      );
      return rows;
    },

    /* ── password reset (FR 1.4) ──────────────────────────────────────── */

    async createReset(userId, tokenHash, expiresAt) {
      /* Any outstanding token for this account is spent first, so asking
         again invalidates a link someone else may have seen. */
      await pool.query(
        'UPDATE password_reset SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL',
        [userId]
      );
      await pool.query(
        'INSERT INTO password_reset (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
        [userId, tokenHash, expiresAt]
      );
    },

    async findReset(tokenHash) {
      const [rows] = await pool.query(
        'SELECT * FROM password_reset WHERE token_hash = ?', [tokenHash]);
      return rows[0] ?? null;
    },

    async consumeReset(resetId, userId, passwordHash) {
      const conn = await pool.getConnection();
      try {
        /* One transaction: a password changed without the token being spent
           would leave the link reusable. */
        await conn.beginTransaction();
        await conn.query('UPDATE password_reset SET used_at = NOW() WHERE reset_id = ?', [resetId]);
        await conn.query(
          'UPDATE `user` SET password_hash = ?, failed_attempts = 0, locked_until = NULL WHERE user_id = ?',
          [passwordHash, userId]
        );
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    },

    /* ── messages (FR 5.9) ────────────────────────────────────────────── */

    async sendMessage({ fromUserId, toUserId, learnerId, body }) {
      const [r] = await pool.query(
        'INSERT INTO message (from_user_id, to_user_id, learner_id, body) VALUES (?, ?, ?, ?)',
        [fromUserId, toUserId, learnerId, body]
      );
      return r.insertId;
    },

    async messagesFor(userId) {
      const [rows] = await pool.query(
        `SELECT m.*, f.name AS from_name, l.name AS learner_name
           FROM message m
           JOIN \`user\` f ON f.user_id = m.from_user_id
           JOIN \`user\` l ON l.user_id = m.learner_id
          WHERE m.to_user_id = ? OR m.from_user_id = ?
          ORDER BY m.sent_at DESC`,
        [userId, userId]
      );
      return rows;
    },

    async markMessageRead(messageId, userId) {
      await pool.query(
        'UPDATE message SET read_at = NOW() WHERE message_id = ? AND to_user_id = ?',
        [messageId, userId]
      );
    },

    /* The teacher who should receive a caregiver's message: the one whose
       class the learner is enrolled in. */
    async teacherForLearner(learnerId) {
      const [rows] = await pool.query(
        `SELECT c.teacher_id, u.name
           FROM enrolment e
           JOIN \`class\` c ON c.class_id = e.class_id
           JOIN \`user\` u  ON u.user_id = c.teacher_id
          WHERE e.learner_id = ?
          LIMIT 1`,
        [learnerId]
      );
      return rows[0] ?? null;
    },
  };
}

/* ── In-memory, for tests ───────────────────────────────────────────── */

export function createMemoryUserRepo() {
  const users = new Map();
  const prefs = new Map();
  const links = [];
  const enrolments = [];
  const classes = [];
  const resets = [];
  const messages = [];
  let nextId = 1;

  return {
    _classes: classes,

    async findByEmail(email) {
      return [...users.values()].find((u) => u.email === email) ?? null;
    },
    async findById(id) {
      return users.get(Number(id)) ?? null;
    },
    async create({ name, email, hash, role }) {
      if (await this.findByEmail(email)) throw Object.assign(
        new Error('duplicate'), { code: 'ER_DUP_ENTRY' }
      );
      const user = {
        user_id: nextId++, name, email, password_hash: hash, role,
        created_at: new Date(), failed_attempts: 0, locked_until: null,
      };
      users.set(user.user_id, user);
      prefs.set(user.user_id, { user_id: user.user_id, ...DEFAULT_PREFERENCES });
      return user;
    },
    async recordFailedLogin(id, { failed_attempts, locked_until }) {
      const u = users.get(Number(id));
      if (u) { u.failed_attempts = failed_attempts; u.locked_until = locked_until; }
    },
    async clearFailedLogins(id) {
      const u = users.get(Number(id));
      if (u) { u.failed_attempts = 0; u.locked_until = null; }
    },
    async updateProfile(id, patch) {
      const u = users.get(Number(id));
      if (!u) return null;
      if (patch.name) u.name = patch.name;
      if (patch.email) u.email = patch.email;
      return u;
    },
    async getPreferences(userId) {
      return prefs.get(Number(userId)) ?? { user_id: Number(userId), ...DEFAULT_PREFERENCES };
    },
    async updatePreferences(userId, patch) {
      const p = await this.getPreferences(userId);
      Object.assign(p, patch);
      prefs.set(Number(userId), p);
      return p;
    },
    async linkCaregiver(caregiverId, learnerId, relationship) {
      const existing = links.find(
        (l) => l.caregiver_id === caregiverId && l.learner_id === learnerId
      );
      if (existing) existing.relationship = relationship;
      else links.push({ caregiver_id: caregiverId, learner_id: learnerId, relationship });
    },
    async learnersFor(caregiverId) {
      return links
        .filter((l) => l.caregiver_id === Number(caregiverId))
        .map((l) => users.get(l.learner_id))
        .filter(Boolean);
    },
    async enrol(classId, learnerId) {
      if (!enrolments.some((e) => e.class_id === classId && e.learner_id === learnerId)) {
        enrolments.push({ class_id: Number(classId), learner_id: Number(learnerId) });
      }
    },
    async classesFor(teacherId) {
      return classes.filter((c) => c.teacher_id === Number(teacherId));
    },

    /* ── password reset (FR 1.4) ──────────────────────────────────────── */
    async createReset(userId, tokenHash, expiresAt) {
      for (const r of resets) if (r.user_id === userId && !r.used_at) r.used_at = new Date();
      resets.push({ reset_id: resets.length + 1, user_id: userId,
        token_hash: tokenHash, expires_at: expiresAt, used_at: null });
    },
    async findReset(tokenHash) {
      return resets.find((r) => r.token_hash === tokenHash) ?? null;
    },
    async consumeReset(resetId, userId, passwordHash) {
      const r = resets.find((x) => x.reset_id === resetId);
      if (r) r.used_at = new Date();
      const u = users.get(Number(userId));
      if (u) { u.password_hash = passwordHash; u.failed_attempts = 0; u.locked_until = null; }
    },

    /* ── messages (FR 5.9) ────────────────────────────────────────────── */
    async sendMessage({ fromUserId, toUserId, learnerId, body }) {
      const id = messages.length + 1;
      messages.push({ message_id: id, from_user_id: fromUserId, to_user_id: toUserId,
        learner_id: learnerId, body, sent_at: new Date(), read_at: null,
        from_name: users.get(Number(fromUserId))?.name ?? '',
        learner_name: users.get(Number(learnerId))?.name ?? '' });
      return id;
    },
    async messagesFor(userId) {
      return messages.filter((m) => m.to_user_id === userId || m.from_user_id === userId);
    },
    async markMessageRead(messageId, userId) {
      const m = messages.find((x) => x.message_id === messageId && x.to_user_id === userId);
      if (m) m.read_at = new Date();
    },
    async teacherForLearner(learnerId) {
      const e = enrolments.find((x) => x.learner_id === learnerId);
      if (!e) return null;
      const c = classes.find((x) => x.class_id === e.class_id);
      if (!c) return null;
      return { teacher_id: c.teacher_id, name: users.get(Number(c.teacher_id))?.name ?? '' };
    },
  };
}
