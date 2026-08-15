-- Service partner applications (verified by admin). Product vendors stay in `vendors`.

CREATE TABLE IF NOT EXISTS service_partners (
  id TEXT PRIMARY KEY DEFAULT ('sp-' || substr(gen_random_uuid()::text, 1, 8)),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  address_line1 TEXT NOT NULL DEFAULT '',
  address_line2 TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  pincode TEXT NOT NULL DEFAULT '',
  experience_years INT NOT NULL DEFAULT 0,
  experience_notes TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  service_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  review_note TEXT NOT NULL DEFAULT '',
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_service_partners_email
  ON service_partners (lower(email));

CREATE INDEX IF NOT EXISTS idx_service_partners_status
  ON service_partners (status);
