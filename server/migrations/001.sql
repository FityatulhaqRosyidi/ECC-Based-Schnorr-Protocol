CREATE TABLE users (
  username TEXT PRIMARY KEY,
  public_key TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;
CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('register','auth')),
  username TEXT NOT NULL,
  public_key TEXT NOT NULL,
  commitment TEXT NOT NULL,
  challenge TEXT NOT NULL,
  context_digest TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0 CHECK (used IN (0,1)),
  challenge_ms REAL NOT NULL
) STRICT;
CREATE TABLE sessions (
  digest TEXT PRIMARY KEY,
  username TEXT NOT NULL REFERENCES users(username),
  transaction_id TEXT NOT NULL UNIQUE REFERENCES transactions(id),
  expires_at INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0,1))
) STRICT;
CREATE INDEX transactions_expiry ON transactions(expires_at);
CREATE INDEX sessions_expiry ON sessions(expires_at);
