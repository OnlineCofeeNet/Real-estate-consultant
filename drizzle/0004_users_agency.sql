-- 0004: move user ownership into PostgreSQL tenant model
-- Existing users are assigned to the default agency during rollout.
ALTER TABLE users ADD COLUMN IF NOT EXISTS agency_id TEXT NOT NULL DEFAULT 'default';
CREATE INDEX IF NOT EXISTS users_agency_idx ON users (agency_id);
CREATE INDEX IF NOT EXISTS users_agency_role_idx ON users (agency_id, role);
