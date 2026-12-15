/**
 * Authentication logic (FR 1.1-1.5, NFR 5 Security).
 *
 * Deliberately free of Express and MySQL so it can be tested without either.
 * Password hashing uses bcryptjs rather than bcrypt: bcrypt is a native module
 * that needs node-gyp and Visual Studio build tools on Windows, which is a
 * well-known way to lose a day. bcryptjs is pure JavaScript, installs
 * anywhere, and is fast enough at this scale.
 */

import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

export const ROLES = ['learner', 'caregiver', 'teacher'];

/** NFR 5: "must not exceed 3 consecutive attempts before lockout". */
export const MAX_FAILED_ATTEMPTS = 3;
export const LOCKOUT_MINUTES = 15;

const SALT_ROUNDS = 10;

export async function hashPassword(plain) {
  if (typeof plain !== 'string' || plain.length < 8) {
    throw new Error('A password must be at least 8 characters.');
  }
  return bcrypt.hash(plain, SALT_ROUNDS);
}

export async function verifyPassword(plain, hash) {
  if (!hash) return false;
  return bcrypt.compare(plain, hash);
}

export function isValidRole(role) {
  return ROLES.includes(role);
}

export function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** Is this account currently locked out, and for how much longer? */
export function lockoutState(user, now = new Date()) {
  if (!user?.locked_until) return { locked: false, secondsRemaining: 0 };
  const until = new Date(user.locked_until);
  if (until <= now) return { locked: false, secondsRemaining: 0 };
  return {
    locked: true,
    secondsRemaining: Math.ceil((until - now) / 1000),
    until,
  };
}

/**
 * Decide what happens after a failed sign-in.
 * Returns the new counter, whether to lock, and until when.
 */
export function nextFailureState(user, now = new Date()) {
  const attempts = (user?.failed_attempts ?? 0) + 1;
  if (attempts >= MAX_FAILED_ATTEMPTS) {
    return {
      failed_attempts: attempts,
      locked_until: new Date(now.getTime() + LOCKOUT_MINUTES * 60_000),
      locked: true,
      attemptsRemaining: 0,
    };
  }
  return {
    failed_attempts: attempts,
    locked_until: null,
    locked: false,
    attemptsRemaining: MAX_FAILED_ATTEMPTS - attempts,
  };
}

export function issueToken(user, secret, expiresIn = '12h') {
  return jwt.sign(
    { sub: user.user_id, role: user.role, name: user.name },
    secret,
    { expiresIn }
  );
}

export function readToken(token, secret) {
  try {
    return jwt.verify(token, secret);
  } catch {
    return null;
  }
}

/** The shape sent to the client. Never includes the password hash. */
export function publicUser(user, preferences = null) {
  return {
    userId: user.user_id,
    name: user.name,
    email: user.email,
    role: user.role,
    preferences: preferences ? publicPreferences(preferences) : null,
  };
}

export function publicPreferences(p) {
  return {
    textScale: Number(p.text_scale ?? 1),
    highContrast: Boolean(p.high_contrast),
    speechEnabled: Boolean(p.speech_enabled),
    hapticEnabled: Boolean(p.haptic_enabled),
  };
}

/** Validate and clamp a preferences update (FR 1.8-1.11). */
export function sanitisePreferences(input = {}) {
  const out = {};
  if (input.textScale !== undefined) {
    const n = Number(input.textScale);
    if (!Number.isFinite(n) || n < 0.8 || n > 2.0) {
      throw new Error('Text scale must be between 0.8 and 2.0.');
    }
    out.text_scale = Math.round(n * 100) / 100;
  }
  for (const [key, column] of [
    ['highContrast', 'high_contrast'],
    ['speechEnabled', 'speech_enabled'],
    ['hapticEnabled', 'haptic_enabled'],
  ]) {
    if (input[key] !== undefined) {
      if (typeof input[key] !== 'boolean') {
        throw new Error(`${key} must be true or false.`);
      }
      out[column] = input[key];
    }
  }
  if (Object.keys(out).length === 0) {
    throw new Error('No preferences were supplied.');
  }
  return out;
}
