import { readToken } from '../services/authService.js';

/** Reads the bearer token and attaches req.user. 401 when absent or invalid. */
export function requireAuth(secret) {
  return (req, res, next) => {
    const header = req.get('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) {
      return res.status(401).json({ error: 'Sign in to continue.' });
    }
    const claims = readToken(token, secret);
    if (!claims) {
      return res.status(401).json({ error: 'Your session has expired. Sign in again.' });
    }
    req.user = { userId: claims.sub, role: claims.role, name: claims.name };
    next();
  };
}

/**
 * Restricts a route to one or more roles.
 * A caregiver must not reach a teacher's class analytics, and a learner must
 * not reach another learner's record (NFR 5).
 */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Sign in to continue.' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'This is not available for your account.' });
    }
    next();
  };
}

/** Wraps an async handler so a rejected promise becomes a 500 rather than a hang. */
export function wrap(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}
