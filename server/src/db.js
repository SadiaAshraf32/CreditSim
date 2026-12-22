// SQLite via libsql: a local file in development, a Turso cloud database in production. All queries are parameterized.
const Database = require("libsql");
const path = require("path");

function openDb(file) {
  const target = file || process.env.TURSO_DATABASE_URL || process.env.DB_PATH || path.join(__dirname, "..", "creditsim.db");
  const db = new Database(target, { authToken: process.env.TURSO_AUTH_TOKEN });
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS debts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'other',
      balance REAL NOT NULL CHECK (balance >= 0),
      apr REAL NOT NULL CHECK (apr >= 0 AND apr <= 100),
      min_payment REAL NOT NULL DEFAULT 0 CHECK (min_payment >= 0),
      source TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      income REAL NOT NULL DEFAULT 0 CHECK (income >= 0),
      extra_budget REAL NOT NULL DEFAULT 0 CHECK (extra_budget >= 0),
      strategy TEXT NOT NULL DEFAULT 'avalanche',
      late_count INTEGER NOT NULL DEFAULT 0 CHECK (late_count >= 0),
      nessie_customer_id TEXT
    );
    CREATE TABLE IF NOT EXISTS simulations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      strategy TEXT NOT NULL,
      months_to_payoff INTEGER,
      total_interest REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_debts_user_source ON debts (user_id, source);
    CREATE INDEX IF NOT EXISTS idx_simulations_user_id ON simulations (user_id, id DESC);
  `);
  return db;
}

module.exports = { openDb };
