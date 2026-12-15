/**
 * Account routes — FR 1.1 register, 1.2 log in, 1.3 log out, 1.5 edit profile.
 *
 * FR 1.4 (password reset) is deferred: it needs an email channel that this
 * project has no time to stand up, and Chapter 5 records it as not implemented.
 */

import { Router } from 'express';
import { newToken, hashToken, checkToken, NEUTRAL_REPLY } from '../services/resetService.js';
import {
  hashPassword, verifyPassword, issueToken, publicUser, isValidRole, isValidEmail,
  lockoutState, nextFailureState, MAX_FAILED_ATTEMPTS, LOCKOUT_MINUTES,
} from '../services/authService.js';
import { requireAuth, wrap } from '../middleware/auth.js';

export function authRoutes({ users, secret }) {
  const router = Router();

  /* FR 1.1 — register as a learner, caregiver or teacher */
  router.post('/register', wrap(async (req, res) => {
    const { name, email, password, role } = req.body ?? {};

    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ error: 'Enter your name.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (!isValidRole(role)) {
      return res.status(400).json({ error: 'Choose learner, caregiver or teacher.' });
    }
    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'Use a password of at least 8 characters.' });
    }
    if (await users.findByEmail(email)) {
      return res.status(409).json({ error: 'An account already exists for that email.' });
    }

    const hash = await hashPassword(password);
    const user = await users.create({ name: String(name).trim(), email, hash, role });
    const preferences = await users.getPreferences(user.user_id);

    res.status(201).json({
      token: issueToken(user, secret),
      user: publicUser(user, preferences),
    });
  }));

  /* FR 1.2 — log in, with the 3-attempt lockout from NFR 5 */
  router.post('/login', wrap(async (req, res) => {
    const { email, password } = req.body ?? {};
    const generic = 'That email and password do not match an account.';

    const user = await users.findByEmail(email);
    if (!user) {
      // Same message and shape as a wrong password, so the response cannot be
      // used to discover which email addresses are registered.
      return res.status(401).json({ error: generic });
    }

    const lock = lockoutState(user);
    if (lock.locked) {
      return res.status(423).json({
        error: `Too many failed attempts. Try again in ${Math.ceil(lock.secondsRemaining / 60)} minutes.`,
        lockedForSeconds: lock.secondsRemaining,
      });
    }

    if (!(await verifyPassword(password ?? '', user.password_hash))) {
      const next = nextFailureState(user);
      await users.recordFailedLogin(user.user_id, next);
      if (next.locked) {
        return res.status(423).json({
          error: `Too many failed attempts. This account is locked for ${LOCKOUT_MINUTES} minutes.`,
          lockedForSeconds: LOCKOUT_MINUTES * 60,
        });
      }
      return res.status(401).json({
        error: generic,
        attemptsRemaining: next.attemptsRemaining,
      });
    }

    await users.clearFailedLogins(user.user_id);
    const preferences = await users.getPreferences(user.user_id);

    // Preferences travel with the token so the interface can render at the
    // learner's text size and contrast from the very first screen (FR 1.12).
    res.json({
      token: issueToken(user, secret),
      user: publicUser(user, preferences),
    });
  }));

  /* FR 1.3 — log out. The token is stateless, so the client discards it; the
     endpoint exists so the client has one call to make and the action can be
     logged. */
  router.post('/logout', requireAuth(secret), (req, res) => {
    res.json({ ok: true });
  });

  /* The signed-in account, used on every page load to restore session state */
  router.get('/me', requireAuth(secret), wrap(async (req, res) => {
    const user = await users.findById(req.user.userId);
    if (!user) return res.status(404).json({ error: 'Account not found.' });
    const preferences = await users.getPreferences(user.user_id);
    res.json({ user: publicUser(user, preferences) });
  }));

  /* FR 1.5 — edit profile details */
  router.patch('/me', requireAuth(secret), wrap(async (req, res) => {
    const { name, email } = req.body ?? {};
    if (email !== undefined && !isValidEmail(email)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (name !== undefined && String(name).trim().length < 2) {
      return res.status(400).json({ error: 'Enter your name.' });
    }
    if (email) {
      const clash = await users.findByEmail(email);
      if (clash && Number(clash.user_id) !== Number(req.user.userId)) {
        return res.status(409).json({ error: 'That email is already in use.' });
      }
    }
    const updated = await users.updateProfile(req.user.userId, {
      name: name !== undefined ? String(name).trim() : undefined,
      email,
    });
    const preferences = await users.getPreferences(req.user.userId);
    res.json({ user: publicUser(updated, preferences) });
  }));

  router.get('/_meta/lockout', (req, res) =>
    res.json({ maxFailedAttempts: MAX_FAILED_ATTEMPTS, lockoutMinutes: LOCKOUT_MINUTES })
  );


  /* ── FR 1.4: reset a forgotten password ───────────────────────────── */

  /**
   * Ask for a reset link.
   *
   * Answers the same whether or not the address is registered, so the form
   * cannot be used to discover which children have accounts here.
   */
  router.post('/forgot-password', wrap(async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'Enter your email address.' });

    const user = await users.findByEmail(email);
    if (!user) return res.json({ message: NEUTRAL_REPLY });

    const { token, tokenHash, expiresAt } = newToken();
    await users.createReset(user.user_id, tokenHash, expiresAt);

    /* ── THE ONE LINE TO CHANGE BEFORE THIS LEAVES A LOCAL MACHINE ─────
       There is no mail account, so the token is returned here instead of
       being emailed. Returning it means anyone who can reach this endpoint
       can reset anyone's password. Send it to the registered address and
       delete `token` from this response. */
    const devToken = process.env.RESET_TOKEN_IN_RESPONSE === 'true' ? token : undefined;

    res.json({
      message: NEUTRAL_REPLY,
      ...(devToken ? { token: devToken, expiresAt, _warning:
        'RESET_TOKEN_IN_RESPONSE is on. This is for local use only.' } : {}),
    });
  }));

  /** Use a reset link. */
  router.post('/reset-password', wrap(async (req, res) => {
    const { token, password } = req.body ?? {};
    if (!token || !password) {
      return res.status(400).json({ error: 'Send both the reset token and a new password.' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: 'A password must be at least 8 characters.' });
    }

    const row = await users.findReset(hashToken(token));
    const verdict = checkToken(row);
    if (!verdict.ok) return res.status(400).json({ error: verdict.reason });

    await users.consumeReset(row.reset_id, row.user_id, await hashPassword(String(password)));
    res.json({ ok: true, message: 'Your password has been changed. You can sign in with it now.' });
  }));

  return router;
}
