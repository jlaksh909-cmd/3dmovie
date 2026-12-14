-- =============================================================================
-- CineMyShow 3D Group Live Seat Room & Auto-Split Payment Schema
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.group_rooms (
  id TEXT PRIMARY KEY,
  room_code VARCHAR(12) UNIQUE NOT NULL,
  showtime_id TEXT NOT NULL,
  host_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'selecting'
    CHECK (status IN ('selecting', 'locked_for_payment', 'completed', 'expired')),
  movie_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  theater_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  auditorium_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  showtime TEXT NOT NULL DEFAULT '',
  date_id TEXT NOT NULL DEFAULT 'today',
  date_label TEXT NOT NULL DEFAULT 'Today',
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_group_rooms_code ON public.group_rooms(room_code);
CREATE INDEX IF NOT EXISTS idx_group_rooms_status ON public.group_rooms(status, expires_at);

CREATE TABLE IF NOT EXISTS public.group_participants (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES public.group_rooms(id) ON DELETE CASCADE,
  participant_name TEXT NOT NULL,
  avatar_color TEXT NOT NULL DEFAULT 'cyan'
    CHECK (avatar_color IN ('cyan', 'magenta', 'lime', 'amber')),
  selected_seats JSONB NOT NULL DEFAULT '[]'::jsonb,
  addons JSONB NOT NULL DEFAULT '{}'::jsonb,
  amount_due NUMERIC(10, 2) NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'paid')),
  booking_code TEXT,
  qr_payload TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_group_participants_room ON public.group_participants(room_id, created_at ASC);
