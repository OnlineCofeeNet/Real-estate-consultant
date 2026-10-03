-- 0005: enforce tenant ownership on shared property tables
ALTER TABLE areas ADD COLUMN IF NOT EXISTS agency_id TEXT NOT NULL DEFAULT 'default';
ALTER TABLE property_images ADD COLUMN IF NOT EXISTS agency_id TEXT NOT NULL DEFAULT 'default';
ALTER TABLE property_media ADD COLUMN IF NOT EXISTS agency_id TEXT NOT NULL DEFAULT 'default';

CREATE INDEX IF NOT EXISTS areas_agency_idx ON areas (agency_id);
CREATE INDEX IF NOT EXISTS property_images_agency_idx ON property_images (agency_id);
CREATE INDEX IF NOT EXISTS property_media_agency_idx ON property_media (agency_id);
CREATE INDEX IF NOT EXISTS property_media_agency_property_idx ON property_media (agency_id, property_id);
