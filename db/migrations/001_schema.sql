-- BrailleVision — Learning, Practice Assignment and Adaptive Feedback Module
-- Schema 001. Table and column names follow Figures 4.26 and 4.27 of the report
-- exactly, so the design document and the implementation cannot drift apart.

CREATE DATABASE IF NOT EXISTS braillevision
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE braillevision;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS drill_character, drill, mistake, mark_result, recognised_cell,
  submission, answer_key_cell, answer_key_word, assignment, lesson_progress,
  character_mastery, enrolment, `class`, braille_character, unit,
  caregiver_link, accessibility_preference, `user`;
SET FOREIGN_KEY_CHECKS = 1;

-- ── Figure 4.26: users, classes and lessons ──────────────────────────────

CREATE TABLE `user` (
  user_id        INT AUTO_INCREMENT PRIMARY KEY,
  name           VARCHAR(100)  NOT NULL,
  email          VARCHAR(150)  NOT NULL UNIQUE,
  password_hash  VARCHAR(255)  NOT NULL,
  role           VARCHAR(20)   NOT NULL,          -- learner | caregiver | teacher
  created_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- Supports NFR 5: lockout after 3 consecutive failed sign-ins.
  -- NOTE: these two columns are not in Figure 4.26 and must be added to it.
  failed_attempts TINYINT      NOT NULL DEFAULT 0,
  locked_until    DATETIME     NULL,
  CONSTRAINT chk_user_role CHECK (role IN ('learner','caregiver','teacher'))
) ENGINE=InnoDB;

CREATE TABLE accessibility_preference (
  preference_id  INT AUTO_INCREMENT PRIMARY KEY,
  user_id        INT           NOT NULL UNIQUE,
  text_scale     DECIMAL(3,2)  NOT NULL DEFAULT 1.00,
  high_contrast  BOOLEAN       NOT NULL DEFAULT FALSE,
  speech_enabled BOOLEAN       NOT NULL DEFAULT TRUE,
  haptic_enabled BOOLEAN       NOT NULL DEFAULT FALSE,
  FOREIGN KEY (user_id) REFERENCES `user`(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE caregiver_link (
  link_id       INT AUTO_INCREMENT PRIMARY KEY,
  caregiver_id  INT          NOT NULL,
  learner_id    INT          NOT NULL,
  relationship  VARCHAR(30)  NOT NULL,
  linked_on     DATE         NOT NULL DEFAULT (CURRENT_DATE),
  UNIQUE KEY uq_caregiver_learner (caregiver_id, learner_id),
  FOREIGN KEY (caregiver_id) REFERENCES `user`(user_id) ON DELETE CASCADE,
  FOREIGN KEY (learner_id)   REFERENCES `user`(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE `class` (
  class_id      INT AUTO_INCREMENT PRIMARY KEY,
  teacher_id    INT          NOT NULL,
  class_name    VARCHAR(50)  NOT NULL,
  academic_year VARCHAR(9)   NOT NULL,
  FOREIGN KEY (teacher_id) REFERENCES `user`(user_id)
) ENGINE=InnoDB;

CREATE TABLE enrolment (
  enrolment_id INT AUTO_INCREMENT PRIMARY KEY,
  class_id     INT  NOT NULL,
  learner_id   INT  NOT NULL,
  enrolled_on  DATE NOT NULL DEFAULT (CURRENT_DATE),
  UNIQUE KEY uq_class_learner (class_id, learner_id),
  FOREIGN KEY (class_id)   REFERENCES `class`(class_id) ON DELETE CASCADE,
  FOREIGN KEY (learner_id) REFERENCES `user`(user_id)   ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE unit (
  unit_id          INT AUTO_INCREMENT PRIMARY KEY,
  unit_code        VARCHAR(10)  NOT NULL UNIQUE,
  title            VARCHAR(80)  NOT NULL,
  sequence_no      TINYINT      NOT NULL,
  unlock_threshold DECIMAL(4,2) NOT NULL DEFAULT 80.00
) ENGINE=InnoDB;

CREATE TABLE braille_character (
  character_id        INT AUTO_INCREMENT PRIMARY KEY,
  unit_id             INT          NOT NULL,
  letter              VARCHAR(2)   NOT NULL,     -- VARCHAR not CHAR: punctuation
  dot_pattern         CHAR(6)      NOT NULL,     -- bit-string, dot 1 .. dot 6
  tactile_description TEXT         NULL,
  audio_path          VARCHAR(255) NULL,
  sequence_no         TINYINT      NOT NULL DEFAULT 0,
  UNIQUE KEY uq_character_letter (letter),
  KEY idx_character_pattern (dot_pattern),
  FOREIGN KEY (unit_id) REFERENCES unit(unit_id)
) ENGINE=InnoDB;

CREATE TABLE character_mastery (
  mastery_id      INT AUTO_INCREMENT PRIMARY KEY,
  learner_id      INT          NOT NULL,
  character_id    INT          NOT NULL,
  state           VARCHAR(20)  NOT NULL DEFAULT 'not_attempted',
  accuracy        DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  last_attempt_at DATETIME     NULL,
  UNIQUE KEY uq_mastery (learner_id, character_id),
  FOREIGN KEY (learner_id)   REFERENCES `user`(user_id) ON DELETE CASCADE,
  FOREIGN KEY (character_id) REFERENCES braille_character(character_id),
  CONSTRAINT chk_mastery_state
    CHECK (state IN ('not_attempted','learning','mastered','needs_work'))
) ENGINE=InnoDB;

CREATE TABLE lesson_progress (
  progress_id  INT AUTO_INCREMENT PRIMARY KEY,
  learner_id   INT          NOT NULL,
  character_id INT          NOT NULL,
  status       VARCHAR(20)  NOT NULL DEFAULT 'viewed',
  completed_at DATETIME     NULL,
  UNIQUE KEY uq_progress (learner_id, character_id),
  FOREIGN KEY (learner_id)   REFERENCES `user`(user_id) ON DELETE CASCADE,
  FOREIGN KEY (character_id) REFERENCES braille_character(character_id)
) ENGINE=InnoDB;

-- ── Figure 4.27: assignments, submissions and feedback ───────────────────

CREATE TABLE assignment (
  assignment_id INT AUTO_INCREMENT PRIMARY KEY,
  class_id      INT          NULL,               -- NULL = set to one learner
  created_by    INT          NOT NULL,
  unit_id       INT          NULL,
  title         VARCHAR(100) NOT NULL,
  due_date      DATETIME     NULL,
  max_attempts  TINYINT      NOT NULL DEFAULT 3,
  status        VARCHAR(20)  NOT NULL DEFAULT 'draft',
  release_feedback BOOLEAN   NOT NULL DEFAULT TRUE,
  FOREIGN KEY (class_id)   REFERENCES `class`(class_id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES `user`(user_id),
  FOREIGN KEY (unit_id)    REFERENCES unit(unit_id),
  CONSTRAINT chk_assignment_status CHECK (status IN ('draft','published','closed'))
) ENGINE=InnoDB;

CREATE TABLE answer_key_word (
  word_id       INT AUTO_INCREMENT PRIMARY KEY,
  assignment_id INT         NOT NULL,
  word_text     VARCHAR(40) NOT NULL,
  sequence_no   TINYINT     NOT NULL,
  FOREIGN KEY (assignment_id) REFERENCES assignment(assignment_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE answer_key_cell (
  key_cell_id INT AUTO_INCREMENT PRIMARY KEY,
  word_id     INT     NOT NULL,
  position    TINYINT NOT NULL,
  dot_pattern CHAR(6) NOT NULL,
  UNIQUE KEY uq_key_cell (word_id, position),
  FOREIGN KEY (word_id) REFERENCES answer_key_word(word_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE submission (
  submission_id      INT AUTO_INCREMENT PRIMARY KEY,
  assignment_id      INT          NOT NULL,
  learner_id         INT          NOT NULL,
  attempt_no         TINYINT      NOT NULL DEFAULT 1,
  image_path         VARCHAR(255) NULL,
  overall_confidence DECIMAL(5,2) NULL,
  submitted_at       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_best            BOOLEAN      NOT NULL DEFAULT FALSE,
  UNIQUE KEY uq_attempt (assignment_id, learner_id, attempt_no),
  FOREIGN KEY (assignment_id) REFERENCES assignment(assignment_id) ON DELETE CASCADE,
  FOREIGN KEY (learner_id)    REFERENCES `user`(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE recognised_cell (
  recognised_cell_id INT AUTO_INCREMENT PRIMARY KEY,
  submission_id      INT          NOT NULL,
  word_index         TINYINT      NOT NULL,
  position           TINYINT      NOT NULL,
  dot_pattern        CHAR(6)      NOT NULL,
  confidence         DECIMAL(5,2) NOT NULL,
  FOREIGN KEY (submission_id) REFERENCES submission(submission_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE mark_result (
  result_id     INT AUTO_INCREMENT PRIMARY KEY,
  submission_id INT      NOT NULL UNIQUE,
  score_awarded TINYINT  NOT NULL,
  total_words   TINYINT  NOT NULL,
  marked_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  overridden_by INT      NULL,
  teacher_note  TEXT     NULL,
  released      BOOLEAN  NOT NULL DEFAULT TRUE,
  FOREIGN KEY (submission_id) REFERENCES submission(submission_id) ON DELETE CASCADE,
  FOREIGN KEY (overridden_by) REFERENCES `user`(user_id)
) ENGINE=InnoDB;

CREATE TABLE mistake (
  mistake_id       INT AUTO_INCREMENT PRIMARY KEY,
  result_id        INT         NOT NULL,
  character_id     INT         NULL,             -- NULL when a whole cell is missing
  word_index       TINYINT     NOT NULL DEFAULT 0,
  cell_position    TINYINT     NOT NULL DEFAULT 0,
  error_type       VARCHAR(20) NOT NULL,
  expected_pattern CHAR(6)     NULL,
  written_pattern  CHAR(6)     NULL,
  explanation      TEXT        NOT NULL,
  FOREIGN KEY (result_id)    REFERENCES mark_result(result_id) ON DELETE CASCADE,
  FOREIGN KEY (character_id) REFERENCES braille_character(character_id),
  KEY idx_mistake_character (character_id),
  KEY idx_mistake_type (error_type)
) ENGINE=InnoDB;

CREATE TABLE drill (
  drill_id      INT AUTO_INCREMENT PRIMARY KEY,
  learner_id    INT          NOT NULL,
  generated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  next_due_at   DATE         NULL,
  interval_days SMALLINT     NOT NULL DEFAULT 1,
  repetition    SMALLINT     NOT NULL DEFAULT 0,
  ease_factor   DECIMAL(4,2) NOT NULL DEFAULT 2.50,   -- SM-2
  status        VARCHAR(20)  NOT NULL DEFAULT 'pending',
  FOREIGN KEY (learner_id) REFERENCES `user`(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE drill_character (
  drill_character_id INT AUTO_INCREMENT PRIMARY KEY,
  drill_id           INT NOT NULL,
  character_id       INT NOT NULL,
  UNIQUE KEY uq_drill_character (drill_id, character_id),
  FOREIGN KEY (drill_id)     REFERENCES drill(drill_id) ON DELETE CASCADE,
  FOREIGN KEY (character_id) REFERENCES braille_character(character_id)
) ENGINE=InnoDB;
