-- Allow a staff login to be linked to its worker record.
ALTER TABLE workers
  ADD COLUMN IF NOT EXISTS user_id BIGINT NULL REFERENCES users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_workers_user_id_unique
  ON workers (user_id) WHERE user_id IS NOT NULL;
