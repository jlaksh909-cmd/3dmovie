-- =============================================================================
-- CineMyShow 3D Movie Booking Schema (Supabase / PostgreSQL)
-- Run inside Supabase SQL Editor (or via supabase db push)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.theaters (
  id TEXT PRIMARY KEY,
  city TEXT NOT NULL,
  chain TEXT NOT NULL,
  name TEXT NOT NULL,
  location TEXT NOT NULL,
  distance TEXT NOT NULL DEFAULT '2.0 km',
  amenities JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.showtimes (
  id TEXT PRIMARY KEY, -- Canonical showtimeId e.g. "pvr-palladium-mum-today-pushpa-2-9:15 PM"
  theater_id TEXT NOT NULL REFERENCES public.theaters(id) ON DELETE CASCADE,
  auditorium_id TEXT NOT NULL,
  movie_id TEXT NOT NULL,
  movie_title TEXT NOT NULL,
  format_3d TEXT NOT NULL, -- 'IMAX 3D' | 'RealD 3D' | '4DX'
  language TEXT NOT NULL DEFAULT 'Hindi',
  show_date TEXT NOT NULL DEFAULT 'Today',
  show_time TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_showtimes_theater ON public.showtimes(theater_id);
CREATE INDEX IF NOT EXISTS idx_showtimes_movie ON public.showtimes(movie_id);

CREATE TABLE IF NOT EXISTS public.booked_seats (
  id BIGSERIAL PRIMARY KEY,
  showtime_id TEXT NOT NULL,
  seat_label TEXT NOT NULL,
  user_email TEXT NOT NULL,
  booking_code TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_showtime_seat UNIQUE (showtime_id, seat_label)
);

CREATE INDEX IF NOT EXISTS idx_booked_seats_showtime ON public.booked_seats(showtime_id);

CREATE TABLE IF NOT EXISTS public.bookings (
  confirmation_code TEXT PRIMARY KEY,
  user_email TEXT NOT NULL,
  theater_id TEXT NOT NULL REFERENCES public.theaters(id) ON DELETE RESTRICT,
  showtime_id TEXT NOT NULL,
  auditorium_json JSONB NOT NULL,
  movie_json JSONB NOT NULL,
  theater_json JSONB NOT NULL,
  seats_json JSONB NOT NULL,
  total NUMERIC(10, 2) NOT NULL,
  discount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  promo_code TEXT,
  payment_method TEXT NOT NULL DEFAULT 'UPI',
  has_snacks BOOLEAN NOT NULL DEFAULT FALSE,
  qr_payload TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bookings_email ON public.bookings(user_email, created_at DESC);

-- Atomic Transaction RPC to insert booked_seats + bookings without double-booking race conditions
CREATE OR REPLACE FUNCTION public.book_seats_atomic(
  p_confirmation_code TEXT,
  p_user_email TEXT,
  p_theater_id TEXT,
  p_showtime_id TEXT,
  p_auditorium_json JSONB,
  p_movie_json JSONB,
  p_theater_json JSONB,
  p_seats_json JSONB,
  p_seat_labels TEXT[],
  p_total NUMERIC,
  p_discount NUMERIC,
  p_promo_code TEXT,
  p_payment_method TEXT,
  p_has_snacks BOOLEAN,
  p_qr_payload TEXT
) RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_label TEXT;
BEGIN
  FOREACH v_label IN ARRAY p_seat_labels
  LOOP
    INSERT INTO public.booked_seats (showtime_id, seat_label, user_email, booking_code)
    VALUES (p_showtime_id, v_label, LOWER(p_user_email), p_confirmation_code);
  END LOOP;

  INSERT INTO public.bookings (
    confirmation_code,
    user_email,
    theater_id,
    showtime_id,
    auditorium_json,
    movie_json,
    theater_json,
    seats_json,
    total,
    discount,
    promo_code,
    payment_method,
    has_snacks,
    qr_payload
  ) VALUES (
    p_confirmation_code,
    LOWER(p_user_email),
    p_theater_id,
    p_showtime_id,
    p_auditorium_json,
    p_movie_json,
    p_theater_json,
    p_seats_json,
    p_total,
    p_discount,
    p_promo_code,
    p_payment_method,
    p_has_snacks,
    p_qr_payload
  );

  RETURN jsonb_build_object('ok', TRUE, 'bookingId', p_confirmation_code);
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'SEAT_CONFLICT: One or more selected seats were just booked by another viewer. Please pick another seat.';
END;
$$;
