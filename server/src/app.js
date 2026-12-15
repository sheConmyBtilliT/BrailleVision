import express from 'express';
import cors from 'cors';
import { authRoutes } from './routes/auth.js';
import { userRoutes } from './routes/users.js';
import { learningRoutes } from './routes/learning.js';
import { assignmentRoutes } from './routes/assignments.js';
import { analyticsRoutes } from './routes/analytics.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Builds the Express app from injected repositories, so the API can be tested
 * against an in-memory store with no database running.
 */
export function createApp({
  users, secret, recognition = null, learning = null,
  assignments = null, analytics = null,
}) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (req, res) =>
    res.json({
      status: 'ok',
      recognition: recognition?.mode ?? 'none',
      /* The client shows a photo picker for both of these. */
      needsPhoto: recognition?.mode === 'live' || recognition?.mode === 'replay',
      /* Reported so a deployment check can see at a glance that the direct-set
         mastery route is not open where it should not be. */
      testRoutes: process.env.ALLOW_TEST_ROUTES === 'true',
    })
  );

  app.use('/api/auth', authRoutes({ users, secret }));
  app.use('/api', userRoutes({ users, secret }));
  if (learning) app.use('/api', learningRoutes({ learning, secret }));
  if (assignments && learning && recognition) {
    app.use('/api', assignmentRoutes({ assignments, learning, recognition, secret }));
  }
  if (analytics) app.use('/api', analyticsRoutes({ analytics, secret }));

  /**
   * Serve the built web app from this server, when there is one.
   *
   * In development the client runs on its own port and Vite proxies /api
   * here. That is two origins, which is fine behind a proxy on one machine
   * and awkward everywhere else: a tunnel or a deployment would need either
   * two public URLs or CORS.
   *
   * Running `npm run build` produces client/dist, and from then on this
   * server answers for both the API and the pages on one port. Nothing here
   * runs unless that folder exists, so tests and a dev-only checkout are
   * unaffected.
   */
  const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'client', 'dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist));

    /* The client routes in the browser, so a reload of /units or a shared
       link to /assignments/7 arrives here as a path this server has no route
       for. Anything that is not an API call and not a real file is answered
       with index.html and resolved by the client's own router. */
    app.get(/^(?!\/api\/).*/, (req, res, next) => {
      if (req.method !== 'GET') return next();
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  app.use((req, res) => res.status(404).json({ error: 'No such endpoint.' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'That record already exists.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });

  return app;
}
