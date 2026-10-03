-- 0006: unique settings ownership per agency
CREATE UNIQUE INDEX IF NOT EXISTS settings_agency_unique ON settings (agency_id);
