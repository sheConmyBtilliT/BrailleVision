-- 003_reset_and_messages.sql
--
-- Two tables for the last of the functional requirements:
--   password_reset  FR 1.4  — reset a forgotten password
--   message         FR 5.9  — a caregiver writes to their learner's teacher
--
-- Safe on a populated database and safe to run twice. Run it AFTER
-- 001_schema.sql and 002_mistake_letter.sql; re-running 001 drops every table
-- and takes 002 and 003 with it.

USE braillevision;

CREATE TABLE IF NOT EXISTS password_reset (
  reset_id    INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT          NOT NULL,
  -- The token is stored hashed, never in the clear. A reset token is a
  -- temporary password: anyone who reads the table should not be able to take
  -- over an account with what they find there.
  token_hash  VARCHAR(255) NOT NULL,
  expires_at  DATETIME     NOT NULL,
  used_at     DATETIME     NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES `user`(user_id) ON DELETE CASCADE,
  KEY idx_reset_user (user_id),
  KEY idx_reset_expiry (expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS message (
  message_id   INT AUTO_INCREMENT PRIMARY KEY,
  from_user_id INT      NOT NULL,
  to_user_id   INT      NOT NULL,
  -- Which learner the message concerns. A teacher may receive messages about
  -- several children from several caregivers, and needs to know which.
  learner_id   INT      NOT NULL,
  body         TEXT     NOT NULL,
  sent_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at      DATETIME NULL,
  FOREIGN KEY (from_user_id) REFERENCES `user`(user_id) ON DELETE CASCADE,
  FOREIGN KEY (to_user_id)   REFERENCES `user`(user_id) ON DELETE CASCADE,
  FOREIGN KEY (learner_id)   REFERENCES `user`(user_id) ON DELETE CASCADE,
  KEY idx_message_to (to_user_id, read_at),
  KEY idx_message_learner (learner_id)
) ENGINE=InnoDB;

-- FR 3.6: publish an assignment to a class OR to one learner.
--
-- 001_schema.sql left a comment on assignment.class_id saying "NULL = set to
-- one learner", but there was no column saying which learner, so the second
-- half of the requirement could not be expressed. This adds it.
SET @has := (
  SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = 'braillevision'
     AND table_name   = 'assignment'
     AND column_name  = 'learner_id'
);
SET @sql := IF(@has = 0,
  'ALTER TABLE assignment ADD COLUMN learner_id INT NULL AFTER class_id,
     ADD CONSTRAINT fk_assignment_learner FOREIGN KEY (learner_id)
         REFERENCES `user`(user_id) ON DELETE CASCADE',
  'SELECT "assignment.learner_id already present" AS note'
);
PREPARE s3 FROM @sql; EXECUTE s3; DEALLOCATE PREPARE s3;
