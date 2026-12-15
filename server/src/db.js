import mysql from 'mysql2/promise';

export function createPool() {
  return mysql.createPool({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? 'braillevision',
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: false,
  });
}

/**
 * A single connection for one-off scripts, with multi-statement support.
 *
 * Lives here rather than in scripts/ because mysql2 is installed under
 * server/node_modules, and Node resolves packages by walking up from the
 * importing file — a script at the repository root cannot see it directly.
 *
 * multipleStatements is enabled only here. The server's pool above leaves it
 * off, which is the safer default: it removes a whole class of SQL injection
 * where an attacker appends a second statement to an unsanitised parameter.
 */
export async function createScriptConnection() {
  return mysql.createConnection({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? 'braillevision',
    multipleStatements: true,
  });
}
