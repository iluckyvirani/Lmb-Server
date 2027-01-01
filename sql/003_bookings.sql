-- Service bookings. The services catalog stays in code, bookings persist here.

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  service_id TEXT NOT NULL,
  service_slug TEXT NOT NULL,
  service_title TEXT NOT NULL,
  service_category TEXT,
  vendor_id TEXT NOT NULL DEFAULT 'v-lmb',
  vendor_name TEXT NOT NULL DEFAULT 'Luxury Wedding',
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  preferred_date TEXT NOT NULL,
  address JSONB NOT NULL DEFAULT '{}'::jsonb,
  payment_method TEXT NOT NULL,
  amount INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'booked'
    CHECK (status IN ('booked', 'vendor_confirmed', 'team_assigned', 'completed', 'cancelled')),
  timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
  note TEXT,
  assigned_to TEXT NOT NULL DEFAULT 'lmb',
  assigned_name TEXT NOT NULL DEFAULT 'Luxury Wedding (unassigned / self)',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings (user_id);

CREATE INDEX IF NOT EXISTS idx_bookings_vendor ON bookings (vendor_id);

CREATE INDEX IF NOT EXISTS idx_bookings_created ON bookings (created_at DESC);
