/**
 * Loads the .env file that sits at the repository root.
 *
 * Importing 'dotenv/config' directly does not work here. It reads .env from
 * the *current working directory*, and the working directory differs between
 * entry points: `npm run dev` runs from server/, while `npm run seed:users`
 * runs from the repository root. Resolving the path from this file's own
 * location instead means every entry point reads the same single .env,
 * whichever directory it was started from.
 *
 * Import this before anything that reads process.env.
 */
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

dotenv.config({ path: path.join(ROOT, '.env') });

export const REPO_ROOT = ROOT;
