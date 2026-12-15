/**
 * Password reset (FR 1.4).
 *
 * A reset token is a temporary password, so it is treated like one: a random
 * 32-byte value shown to the user once, and only its SHA-256 hash stored. A
 * reader of the database cannot take over an account with what they find
 * there.
 *
 * Tokens expire after thirty minutes and are single use. Requesting a new one
 * invalidates any still outstanding, so a token read over someone's shoulder
 * stops working as soon as the real owner asks again.
 *
 * DELIVERY IS NOT IMPLEMENTED. The token is returned by the API rather than
 * emailed, because this system has no mail account and inventing one would be
 * worse than saying so. In anything but a local installation the token must go
 * to the registered address and never back in the response — the one line to
 * change is marked in routes/auth.js.
 */

import crypto from 'node:crypto';

export const TOKEN_BYTES = 32;
export const EXPIRY_MINUTES = 30;

export const hashToken = (token) =>
  crypto.createHash('sha256').update(String(token)).digest('hex');

export function newToken(now = new Date()) {
  const token = crypto.randomBytes(TOKEN_BYTES).toString('base64url');
  return {
    token,
    tokenHash: hashToken(token),
    expiresAt: new Date(now.getTime() + EXPIRY_MINUTES * 60_000),
  };
}

export const Rejected = {
  UNKNOWN: 'That reset link is not valid.',
  EXPIRED: 'That reset link has expired. Ask for a new one.',
  USED: 'That reset link has already been used. Ask for a new one.',
};

/**
 * Is this stored reset row usable right now?
 *
 * Separated from the lookup so the rule can be tested without a database, and
 * so every refusal has one place to live.
 */
export function checkToken(row, now = new Date()) {
  if (!row) return { ok: false, reason: Rejected.UNKNOWN };
  if (row.used_at) return { ok: false, reason: Rejected.USED };
  if (new Date(row.expires_at) <= now) return { ok: false, reason: Rejected.EXPIRED };
  return { ok: true };
}

/**
 * The reply to a reset request, which is the same whether or not the address
 * is registered.
 *
 * Saying "no such account" would turn the form into a way of testing which
 * email addresses have accounts here. For a system used by schoolchildren
 * that is worth avoiding even though it makes the message vaguer.
 */
export const NEUTRAL_REPLY =
  'If that email address has an account, a reset link has been created for it.';
