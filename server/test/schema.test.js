import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ErrorType } from '../src/engine/compare.js';
import { ROLES } from '../src/services/authService.js';

/**
 * Static checks on the schema.
 *
 * These exist because the schema was written without a MySQL server to run it
 * against, and a VARCHAR(12) column was given a 13-character default. MySQL
 * rejects that with error 1067 part-way through the migration, leaving the
 * database half built. The checks below catch that class of mistake without
 * needing a database.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA = fs.readFileSync(
  path.join(HERE, '..', '..', 'db', 'migrations', '001_schema.sql'), 'utf8'
);
const BODY = SCHEMA.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

const widthOf = (column) => {
  const m = BODY.match(new RegExp(`\\s+${column}\\s+VARCHAR\\((\\d+)\\)`));
  return m ? Number(m[1]) : null;
};

test('TC-65 every string DEFAULT fits inside its own column', () => {
  const offenders = [];
  let table = null;
  for (const line of BODY.split('\n')) {
    const t = line.trim().match(/^CREATE TABLE `?(\w+)`?/);
    if (t) { table = t[1]; continue; }
    const c = line.match(/^\s+(\w+)\s+(?:VARCHAR|CHAR)\((\d+)\).*DEFAULT\s+'([^']*)'/);
    if (c && c[3].length > Number(c[2])) {
      offenders.push(`${table}.${c[1]} VARCHAR(${c[2]}) DEFAULT '${c[3]}' (${c[3].length} chars)`);
    }
  }
  assert.deepEqual(offenders, [], 'MySQL rejects these with error 1067');
});

test('TC-66 every CHECK ... IN value fits inside its own column', () => {
  const offenders = [];
  for (const m of BODY.matchAll(/CHECK \((\w+) IN \(([^)]*)\)\)/g)) {
    const size = widthOf(m[1]);
    if (!size) continue;
    for (const v of m[2].matchAll(/'([^']*)'/g)) {
      if (v[1].length > size) offenders.push(`${m[1]} VARCHAR(${size}) allows '${v[1]}'`);
    }
  }
  assert.deepEqual(offenders, []);
});

test('TC-67 every error type the engine produces fits mistake.error_type', () => {
  const size = widthOf('error_type');
  const longest = Object.values(ErrorType).reduce((a, b) => (b.length > a.length ? b : a));
  assert.ok(size >= longest.length,
    `error_type VARCHAR(${size}) cannot hold '${longest}' (${longest.length} chars)`);
});

test('TC-68 every role the server accepts fits user.role', () => {
  const size = widthOf('role');
  const longest = ROLES.reduce((a, b) => (b.length > a.length ? b : a));
  assert.ok(size >= longest.length, `role VARCHAR(${size}) cannot hold '${longest}'`);
});

test('TC-69 the migration drops every table it creates, so it can be re-run', () => {
  const created = [...BODY.matchAll(/CREATE TABLE `?(\w+)`?/g)].map((m) => m[1]);
  const dropBlock = BODY.match(/DROP TABLE IF EXISTS([\s\S]*?);/);
  assert.ok(dropBlock, 'the migration must start by dropping its tables');
  const dropped = [...dropBlock[1].matchAll(/`?(\w+)`?/g)].map((m) => m[1]);
  const missing = created.filter((t) => !dropped.includes(t));
  assert.deepEqual(missing, [], 'a half-finished migration could not be re-run cleanly');
});

test('TC-70 every foreign key points at a column that exists', () => {
  const tables = {};
  let current = null;
  for (const line of BODY.split('\n')) {
    const t = line.trim().match(/^CREATE TABLE `?(\w+)`?/);
    if (t) { current = t[1]; tables[current] = new Set(); continue; }
    const c = line.match(/^\s+(\w+)\s+(?:INT|VARCHAR|CHAR|TEXT|DATE|DATETIME|BOOLEAN|DECIMAL|TINYINT|SMALLINT)/i);
    if (c && current) tables[current].add(c[1]);
  }
  const broken = [];
  for (const m of BODY.matchAll(/FOREIGN KEY \((\w+)\) REFERENCES `?(\w+)`?\((\w+)\)/g)) {
    if (!tables[m[2]]?.has(m[3])) broken.push(`-> ${m[2]}.${m[3]}`);
  }
  assert.deepEqual(broken, []);
});

test('TC-167 no module turns import.meta.url into a path via .pathname', () => {
  /* On Windows that yields "/C:/..." with a leading slash, which cannot be
     opened. fileURLToPath is correct on both platforms. The bug is invisible
     on Linux, so only a static check catches it here. */
  const roots = [
    path.join(HERE, '..', 'src'),
    path.join(HERE, '..', '..', 'scripts'),
    path.join(HERE, '..', '..', 'db'),
  ];
  const offenders = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== 'node_modules') walk(full); continue; }
      if (!/\.(js|mjs|jsx)$/.test(entry.name)) continue;
      const text = fs.readFileSync(full, 'utf8');
      if (/new URL\(\s*import\.meta\.url\s*\)\s*\.pathname/.test(text)) {
        offenders.push(path.relative(path.join(HERE, '..', '..'), full));
      }
    }
  };
  for (const r of roots) if (fs.existsSync(r)) walk(r);
  assert.deepEqual(offenders, [], 'use fileURLToPath(import.meta.url) instead');
});
