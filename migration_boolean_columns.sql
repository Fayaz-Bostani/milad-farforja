-- Normalize flag columns to PostgreSQL BOOLEAN. The USING expressions accept
-- both old 0/1 columns and existing true/false columns.

ALTER TABLE users ADD COLUMN IF NOT EXISTS is_approved BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_custom BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS show_total_weight BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS show_total_quantity BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE note_shares ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE users ALTER COLUMN is_approved DROP DEFAULT;
ALTER TABLE users ALTER COLUMN is_approved TYPE BOOLEAN
  USING COALESCE(LOWER(is_approved::TEXT) IN ('1', 't', 'true', 'yes', 'on'), FALSE);
ALTER TABLE users ALTER COLUMN is_approved SET DEFAULT FALSE;
ALTER TABLE users ALTER COLUMN is_approved SET NOT NULL;

ALTER TABLE users ALTER COLUMN is_active DROP DEFAULT;
ALTER TABLE users ALTER COLUMN is_active TYPE BOOLEAN
  USING COALESCE(LOWER(is_active::TEXT) IN ('1', 't', 'true', 'yes', 'on'), FALSE);
ALTER TABLE users ALTER COLUMN is_active SET DEFAULT TRUE;
ALTER TABLE users ALTER COLUMN is_active SET NOT NULL;

ALTER TABLE products ALTER COLUMN is_custom DROP DEFAULT;
ALTER TABLE products ALTER COLUMN is_custom TYPE BOOLEAN
  USING COALESCE(LOWER(is_custom::TEXT) IN ('1', 't', 'true', 'yes', 'on'), FALSE);
ALTER TABLE products ALTER COLUMN is_custom SET DEFAULT FALSE;
ALTER TABLE products ALTER COLUMN is_custom SET NOT NULL;

ALTER TABLE products ALTER COLUMN is_active DROP DEFAULT;
ALTER TABLE products ALTER COLUMN is_active TYPE BOOLEAN
  USING COALESCE(LOWER(is_active::TEXT) IN ('1', 't', 'true', 'yes', 'on'), FALSE);
ALTER TABLE products ALTER COLUMN is_active SET DEFAULT TRUE;
ALTER TABLE products ALTER COLUMN is_active SET NOT NULL;

ALTER TABLE invoices ALTER COLUMN show_total_weight DROP DEFAULT;
ALTER TABLE invoices ALTER COLUMN show_total_weight TYPE BOOLEAN
  USING COALESCE(LOWER(show_total_weight::TEXT) IN ('1', 't', 'true', 'yes', 'on'), FALSE);
ALTER TABLE invoices ALTER COLUMN show_total_weight SET DEFAULT TRUE;
ALTER TABLE invoices ALTER COLUMN show_total_weight SET NOT NULL;

ALTER TABLE invoices ALTER COLUMN show_total_quantity DROP DEFAULT;
ALTER TABLE invoices ALTER COLUMN show_total_quantity TYPE BOOLEAN
  USING COALESCE(LOWER(show_total_quantity::TEXT) IN ('1', 't', 'true', 'yes', 'on'), FALSE);
ALTER TABLE invoices ALTER COLUMN show_total_quantity SET DEFAULT TRUE;
ALTER TABLE invoices ALTER COLUMN show_total_quantity SET NOT NULL;

ALTER TABLE notifications ALTER COLUMN is_read DROP DEFAULT;
ALTER TABLE notifications ALTER COLUMN is_read TYPE BOOLEAN
  USING COALESCE(LOWER(is_read::TEXT) IN ('1', 't', 'true', 'yes', 'on'), FALSE);
ALTER TABLE notifications ALTER COLUMN is_read SET DEFAULT FALSE;
ALTER TABLE notifications ALTER COLUMN is_read SET NOT NULL;

ALTER TABLE note_shares ALTER COLUMN is_read DROP DEFAULT;
ALTER TABLE note_shares ALTER COLUMN is_read TYPE BOOLEAN
  USING COALESCE(LOWER(is_read::TEXT) IN ('1', 't', 'true', 'yes', 'on'), FALSE);
ALTER TABLE note_shares ALTER COLUMN is_read SET DEFAULT FALSE;
ALTER TABLE note_shares ALTER COLUMN is_read SET NOT NULL;
