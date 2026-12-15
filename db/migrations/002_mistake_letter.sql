-- 002_mistake_letter.sql
--
-- Adds the expected letter to the mistake record.
--
-- Until now a mistake stored only the expected dot pattern. That is not enough
-- to name the character: in Grade 1 Braille the digits 1 to 0 are the same
-- cells as the letters a to j, so ten of the forty-four characters cannot be
-- identified from their pattern alone. The caregiver report and the analytics
-- need to say "the letter b", not "the cell 110000", and must not say "the
-- digit 2" for the same cells.
--
-- Safe to run on a populated database: the column is nullable and existing
-- rows keep a NULL letter, which the analytics fall back from to the pattern.
--
-- Run this AFTER 001_schema.sql. Re-running 001 drops every table and this
-- migration with it, so 002 has to follow it each time.

USE braillevision;

-- Guard so the migration can be run twice without failing. MySQL has no
-- ADD COLUMN IF NOT EXISTS before 8.0.29, so this checks first.
SET @exists := (
  SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = 'braillevision'
     AND table_name   = 'mistake'
     AND column_name  = 'expected_letter'
);

SET @sql := IF(@exists = 0,
  'ALTER TABLE mistake ADD COLUMN expected_letter VARCHAR(4) NULL AFTER error_type',
  'SELECT "expected_letter already present" AS note'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- An index because the analytics group by this column per learner.
SET @idx := (
  SELECT COUNT(*) FROM information_schema.statistics
   WHERE table_schema = 'braillevision'
     AND table_name   = 'mistake'
     AND index_name   = 'ix_mistake_letter'
);

SET @sql2 := IF(@idx = 0,
  'CREATE INDEX ix_mistake_letter ON mistake (expected_letter)',
  'SELECT "ix_mistake_letter already present" AS note'
);

PREPARE stmt2 FROM @sql2;
EXECUTE stmt2;
DEALLOCATE PREPARE stmt2;
