import './env.js';
import { createPool } from './db.js';
import { createApp } from './app.js';
import { createUserRepo } from './repos/userRepo.js';
import { createLearningRepo } from './repos/learningRepo.js';
import { createAssignmentRepo } from './repos/assignmentRepo.js';
import { createAnalyticsRepo } from './repos/analyticsRepo.js';
import { RecognitionGateway } from './gateway/recognition.js';

const secret = process.env.JWT_SECRET;
if (!secret || secret === 'change-this-before-you-demo') {
  console.error('Set JWT_SECRET in .env to something of your own before running.');
  process.exit(1);
}

const pool = createPool();
try {
  await pool.query('SELECT 1');
} catch (err) {
  console.error(`Could not reach MySQL: ${err.message}`);
  console.error('Check DB_* in .env, and that the schema has been loaded.');
  process.exit(1);
}

const app = createApp({
  users: createUserRepo(pool),
  learning: createLearningRepo(pool),
  assignments: createAssignmentRepo(pool),
  analytics: createAnalyticsRepo(pool),
  secret,
  recognition: new RecognitionGateway(),
});

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => {
  console.log(`BrailleVision API listening on http://localhost:${port}`);
  console.log(`Recognition mode: ${process.env.RECOGNITION_MODE ?? 'stub'}`);
});
