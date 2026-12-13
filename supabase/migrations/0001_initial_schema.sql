-- Smart Seat Booking - Initial Database Schema, RLS, Realtime, and Atomic RPCs
-- Designed for Supabase PostgreSQL (Postgres 15+)

-- Enable required extensions in the standard Supabase extensions schema
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Private schema for internal trigger/helper functions (not exposed via PostgREST)
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;

-- ============================================================================
-- 1. Tables
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  room_name text NOT NULL CHECK (char_length(trim(room_name)) BETWEEN 1 AND 120),
  room_code text NOT NULL UNIQUE CHECK (room_code = upper(trim(room_code)) AND char_length(room_code) BETWEEN 3 AND 24),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed')),
  opens_at timestamptz NULL,
  closes_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rooms_valid_window CHECK (opens_at IS NULL OR closes_at IS NULL OR closes_at > opens_at)
);

CREATE INDEX IF NOT EXISTS idx_rooms_admin_id ON public.rooms (admin_id);
CREATE INDEX IF NOT EXISTS idx_rooms_room_code ON public.rooms (room_code);

CREATE TABLE IF NOT EXISTS public.tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  table_name text NOT NULL CHECK (char_length(trim(table_name)) BETWEEN 1 AND 60),
  shape text NOT NULL CHECK (shape IN ('circle', 'rectangle')),
  position_x numeric NOT NULL DEFAULT 100,
  position_y numeric NOT NULL DEFAULT 100,
  rotation numeric NOT NULL DEFAULT 0,
  seat_count integer NOT NULL CHECK (seat_count BETWEEN 1 AND 32),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tables_id_room_unique UNIQUE (id, room_id)
);

CREATE INDEX IF NOT EXISTS idx_tables_room_id ON public.tables (room_id);

CREATE TABLE IF NOT EXISTS public.seats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  table_id uuid NOT NULL,
  room_id uuid NOT NULL,
  seat_number integer NOT NULL CHECK (seat_number >= 1),
  is_enabled boolean NOT NULL DEFAULT true,
  CONSTRAINT seats_table_room_fk FOREIGN KEY (table_id, room_id)
    REFERENCES public.tables(id, room_id) ON DELETE CASCADE,
  CONSTRAINT seats_table_seat_number_unique UNIQUE (table_id, seat_number),
  CONSTRAINT seats_id_room_unique UNIQUE (id, room_id)
);

CREATE INDEX IF NOT EXISTS idx_seats_room_id ON public.seats (room_id);
CREATE INDEX IF NOT EXISTS idx_seats_table_id ON public.seats (table_id);

CREATE TABLE IF NOT EXISTS public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  seat_id uuid NOT NULL,
  student_name text NOT NULL CHECK (char_length(trim(student_name)) BETWEEN 1 AND 120),
  normalized_name text NOT NULL CHECK (char_length(normalized_name) BETWEEN 1 AND 120),
  cancellation_token_hash text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz NULL,
  cancelled_by text NULL CHECK (cancelled_by IS NULL OR cancelled_by IN ('student', 'admin')),
  CONSTRAINT bookings_seat_room_fk FOREIGN KEY (seat_id, room_id)
    REFERENCES public.seats(id, room_id) ON DELETE CASCADE
);

-- Core integrity rules: at most one active booking per seat, and per normalized name in a room
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_unique_active_seat
  ON public.bookings (seat_id)
  WHERE status = 'active';

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_unique_active_name_room
  ON public.bookings (room_id, normalized_name)
  WHERE status = 'active';

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_token_hash
  ON public.bookings (cancellation_token_hash);

CREATE INDEX IF NOT EXISTS idx_bookings_room_status
  ON public.bookings (room_id, status);

-- ============================================================================
-- 2. Privacy-Safe Public Projection Tables (for Realtime without PII)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.public_room_status (
  room_id uuid PRIMARY KEY REFERENCES public.rooms(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('draft', 'open', 'closed')),
  opens_at timestamptz NULL,
  closes_at timestamptz NULL,
  layout_version integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.public_seat_status (
  seat_id uuid PRIMARY KEY REFERENCES public.seats(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  is_reserved boolean NOT NULL DEFAULT false,
  is_enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_public_seat_status_room_id
  ON public.public_seat_status (room_id);

-- ============================================================================
-- 3. Trigger Functions (updated_at & public projection sync)
-- ============================================================================

CREATE OR REPLACE FUNCTION private.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_rooms_updated_at
  BEFORE UPDATE ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER trg_tables_updated_at
  BEFORE UPDATE ON public.tables
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE OR REPLACE FUNCTION private.normalize_room_code()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.room_code := upper(trim(NEW.room_code));
  NEW.room_name := trim(NEW.room_name);
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_rooms_normalize
  BEFORE INSERT OR UPDATE ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION private.normalize_room_code();

CREATE OR REPLACE FUNCTION private.sync_public_room_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.public_room_status (room_id, status, opens_at, closes_at, layout_version, updated_at)
  VALUES (NEW.id, NEW.status, NEW.opens_at, NEW.closes_at, 1, now())
  ON CONFLICT (room_id) DO UPDATE
    SET status = EXCLUDED.status,
        opens_at = EXCLUDED.opens_at,
        closes_at = EXCLUDED.closes_at,
        layout_version = public.public_room_status.layout_version + 1,
        updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_rooms_sync_public_status
  AFTER INSERT OR UPDATE OF room_name, status, opens_at, closes_at ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION private.sync_public_room_status();

CREATE OR REPLACE FUNCTION private.sync_public_seat_from_seats()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.public_seat_status (seat_id, room_id, is_reserved, is_enabled, updated_at)
  VALUES (
    NEW.id,
    NEW.room_id,
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.seat_id = NEW.id AND b.status = 'active'
    ),
    NEW.is_enabled,
    now()
  )
  ON CONFLICT (seat_id) DO UPDATE
    SET is_enabled = EXCLUDED.is_enabled,
        updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_seats_sync_public_status
  AFTER INSERT OR UPDATE OF is_enabled ON public.seats
  FOR EACH ROW EXECUTE FUNCTION private.sync_public_seat_from_seats();

CREATE OR REPLACE FUNCTION private.sync_public_seat_from_bookings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_seat_id uuid;
  v_room_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_seat_id := OLD.seat_id;
    v_room_id := OLD.room_id;
  ELSE
    v_seat_id := NEW.seat_id;
    v_room_id := NEW.room_id;
  END IF;

  UPDATE public.public_seat_status
  SET is_reserved = EXISTS (
        SELECT 1 FROM public.bookings b
        WHERE b.seat_id = v_seat_id AND b.status = 'active'
      ),
      updated_at = now()
  WHERE seat_id = v_seat_id AND room_id = v_room_id;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_bookings_sync_public_status
  AFTER INSERT OR UPDATE OF status OR DELETE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION private.sync_public_seat_from_bookings();

-- ============================================================================
-- 4. Row Level Security (RLS)
-- ============================================================================

ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_room_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_seat_status ENABLE ROW LEVEL SECURITY;

-- Explicit table privileges (defense in depth alongside RLS)
REVOKE ALL ON public.rooms, public.tables, public.seats, public.bookings FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rooms, public.tables, public.seats TO authenticated;
GRANT SELECT ON public.bookings TO authenticated;
GRANT SELECT ON public.public_room_status, public.public_seat_status TO anon, authenticated;

-- Rooms: only authenticated owner admin can view/manage their rooms
CREATE POLICY "rooms_admin_select" ON public.rooms
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = admin_id);

CREATE POLICY "rooms_admin_insert" ON public.rooms
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = admin_id);

CREATE POLICY "rooms_admin_update" ON public.rooms
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = admin_id)
  WITH CHECK ((SELECT auth.uid()) = admin_id);

CREATE POLICY "rooms_admin_delete" ON public.rooms
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = admin_id);

-- Tables: only authenticated owner admin of parent room
CREATE POLICY "tables_admin_select" ON public.tables
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = tables.room_id AND r.admin_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "tables_admin_insert" ON public.tables
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = tables.room_id AND r.admin_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "tables_admin_update" ON public.tables
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = tables.room_id AND r.admin_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = tables.room_id AND r.admin_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "tables_admin_delete" ON public.tables
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = tables.room_id AND r.admin_id = (SELECT auth.uid())
    )
  );

-- Seats: only authenticated owner admin of parent room
CREATE POLICY "seats_admin_select" ON public.seats
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = seats.room_id AND r.admin_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "seats_admin_insert" ON public.seats
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = seats.room_id AND r.admin_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "seats_admin_update" ON public.seats
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = seats.room_id AND r.admin_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = seats.room_id AND r.admin_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "seats_admin_delete" ON public.seats
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = seats.room_id AND r.admin_id = (SELECT auth.uid())
    )
  );

-- Bookings: strictly private — NO anon access; only room-owning admin can SELECT
-- Mutations happen via atomic RPCs (create_student_booking, cancel_student_booking, admin_cancel_booking)
CREATE POLICY "bookings_admin_select" ON public.bookings
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.rooms r
      WHERE r.id = bookings.room_id AND r.admin_id = (SELECT auth.uid())
    )
  );

-- Public status projections: contain NO room_name, room_code, or student PII
-- Allow anon & authenticated to read non-draft status for Realtime subscriptions
CREATE POLICY "public_room_status_read" ON public.public_room_status
  FOR SELECT TO anon, authenticated
  USING (status IN ('open', 'closed'));

CREATE POLICY "public_seat_status_read" ON public.public_seat_status
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.public_room_status prs
      WHERE prs.room_id = public_seat_status.room_id AND prs.status = 'open'
    )
  );

-- ============================================================================
-- 5. Helper Functions
-- ============================================================================

CREATE OR REPLACE FUNCTION private.normalize_student_name(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT lower(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'));
$$;

CREATE OR REPLACE FUNCTION private.clean_student_name(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
$$;

-- ============================================================================
-- 6. Public Student RPCs
-- ============================================================================

-- 6.1 Lookup room and return public layout (tables + seats + reserved boolean ONLY)
CREATE OR REPLACE FUNCTION public.get_public_room_layout(p_room_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code text;
  v_room public.rooms%ROWTYPE;
  v_layout_version integer;
  v_tables jsonb;
BEGIN
  v_code := upper(trim(coalesce(p_room_code, '')));
  IF v_code = '' THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'ROOM_NOT_FOUND');
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE room_code = v_code;

  IF NOT FOUND OR v_room.status = 'draft' THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'ROOM_NOT_FOUND');
  END IF;

  IF v_room.status = 'closed' OR (v_room.closes_at IS NOT NULL AND now() >= v_room.closes_at) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error_code', 'ROOM_CLOSED',
      'closes_at', v_room.closes_at
    );
  END IF;

  IF v_room.opens_at IS NOT NULL AND now() < v_room.opens_at THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error_code', 'ROOM_NOT_YET_OPEN',
      'opens_at', v_room.opens_at
    );
  END IF;

  SELECT prs.layout_version INTO v_layout_version
  FROM public.public_room_status prs
  WHERE prs.room_id = v_room.id;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', t.id,
        'table_name', t.table_name,
        'shape', t.shape,
        'position_x', t.position_x,
        'position_y', t.position_y,
        'rotation', t.rotation,
        'seat_count', t.seat_count,
        'seats', (
          SELECT coalesce(
            jsonb_agg(
              jsonb_build_object(
                'id', s.id,
                'seat_number', s.seat_number,
                'is_enabled', s.is_enabled,
                'is_reserved', EXISTS (
                  SELECT 1 FROM public.bookings b
                  WHERE b.seat_id = s.id AND b.status = 'active'
                )
              )
              ORDER BY s.seat_number
            ),
            '[]'::jsonb
          )
          FROM public.seats s
          WHERE s.table_id = t.id
        )
      )
      ORDER BY t.created_at, t.table_name
    ),
    '[]'::jsonb
  ) INTO v_tables
  FROM public.tables t
  WHERE t.room_id = v_room.id;

  RETURN jsonb_build_object(
    'ok', true,
    'room', jsonb_build_object(
      'id', v_room.id,
      'room_name', v_room.room_name,
      'room_code', v_room.room_code,
      'status', v_room.status,
      'opens_at', v_room.opens_at,
      'closes_at', v_room.closes_at,
      'layout_version', coalesce(v_layout_version, 1)
    ),
    'tables', v_tables
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_room_layout(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_room_layout(text) TO anon, authenticated;

-- 6.2 Atomic student booking
CREATE OR REPLACE FUNCTION public.create_student_booking(
  p_room_code text,
  p_seat_id uuid,
  p_student_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code text;
  v_clean_name text;
  v_norm_name text;
  v_room public.rooms%ROWTYPE;
  v_seat record;
  v_raw_token text;
  v_token_hash text;
  v_booking public.bookings%ROWTYPE;
  v_constraint text;
BEGIN
  v_code := upper(trim(coalesce(p_room_code, '')));
  v_clean_name := private.clean_student_name(p_student_name);
  v_norm_name := private.normalize_student_name(p_student_name);

  IF char_length(v_clean_name) < 1 OR char_length(v_clean_name) > 120 THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'INVALID_NAME');
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE room_code = v_code
  FOR KEY SHARE;

  IF NOT FOUND OR v_room.status = 'draft' THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'ROOM_NOT_FOUND');
  END IF;

  IF v_room.status = 'closed' OR (v_room.closes_at IS NOT NULL AND now() >= v_room.closes_at) THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'ROOM_CLOSED');
  END IF;

  IF v_room.opens_at IS NOT NULL AND now() < v_room.opens_at THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'ROOM_NOT_YET_OPEN');
  END IF;

  -- Lock the target seat so concurrent bookings serialize cleanly
  SELECT s.id, s.seat_number, s.is_enabled, s.room_id, t.table_name
  INTO v_seat
  FROM public.seats s
  JOIN public.tables t ON t.id = s.table_id
  WHERE s.id = p_seat_id AND s.room_id = v_room.id
  FOR UPDATE OF s;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'SEAT_NOT_FOUND');
  END IF;

  IF NOT v_seat.is_enabled THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'SEAT_DISABLED');
  END IF;

  v_raw_token := encode(extensions.gen_random_bytes(24), 'hex');
  v_token_hash := encode(extensions.digest(convert_to(v_raw_token, 'UTF8'), 'sha256'), 'hex');

  BEGIN
    INSERT INTO public.bookings (
      room_id,
      seat_id,
      student_name,
      normalized_name,
      cancellation_token_hash,
      status
    ) VALUES (
      v_room.id,
      v_seat.id,
      v_clean_name,
      v_norm_name,
      v_token_hash,
      'active'
    )
    RETURNING * INTO v_booking;
  EXCEPTION
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      IF v_constraint = 'idx_bookings_unique_active_name_room' THEN
        RETURN jsonb_build_object('ok', false, 'error_code', 'DUPLICATE_NAME_BOOKING');
      ELSE
        RETURN jsonb_build_object('ok', false, 'error_code', 'SEAT_ALREADY_RESERVED');
      END IF;
  END;

  RETURN jsonb_build_object(
    'ok', true,
    'booking', jsonb_build_object(
      'id', v_booking.id,
      'room_id', v_room.id,
      'room_name', v_room.room_name,
      'room_code', v_room.room_code,
      'table_name', v_seat.table_name,
      'seat_id', v_seat.id,
      'seat_number', v_seat.seat_number,
      'student_name', v_booking.student_name,
      'status', v_booking.status,
      'created_at', v_booking.created_at,
      'cancellation_token', v_raw_token
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_student_booking(text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_student_booking(text, uuid, text) TO anon, authenticated;

-- 6.3 Lookup own booking using unguessable cancellation token
CREATE OR REPLACE FUNCTION public.get_student_booking_by_token(p_cancellation_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_token text;
  v_token_hash text;
  v_row record;
BEGIN
  v_token := trim(coalesce(p_cancellation_token, ''));
  IF char_length(v_token) < 16 THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'INVALID_TOKEN');
  END IF;

  v_token_hash := encode(extensions.digest(convert_to(v_token, 'UTF8'), 'sha256'), 'hex');

  SELECT
    b.id,
    b.room_id,
    r.room_name,
    r.room_code,
    r.status AS room_status,
    r.closes_at,
    t.table_name,
    s.id AS seat_id,
    s.seat_number,
    b.student_name,
    b.status,
    b.created_at,
    b.cancelled_at,
    b.cancelled_by
  INTO v_row
  FROM public.bookings b
  JOIN public.rooms r ON r.id = b.room_id
  JOIN public.seats s ON s.id = b.seat_id
  JOIN public.tables t ON t.id = s.table_id
  WHERE b.cancellation_token_hash = v_token_hash;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'BOOKING_NOT_FOUND');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'booking', jsonb_build_object(
      'id', v_row.id,
      'room_id', v_row.room_id,
      'room_name', v_row.room_name,
      'room_code', v_row.room_code,
      'room_status', v_row.room_status,
      'closes_at', v_row.closes_at,
      'table_name', v_row.table_name,
      'seat_id', v_row.seat_id,
      'seat_number', v_row.seat_number,
      'student_name', v_row.student_name,
      'status', v_row.status,
      'created_at', v_row.created_at,
      'cancelled_at', v_row.cancelled_at,
      'cancelled_by', v_row.cancelled_by
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_student_booking_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_student_booking_by_token(text) TO anon, authenticated;

-- 6.4 Student self-cancellation via token
CREATE OR REPLACE FUNCTION public.cancel_student_booking(p_cancellation_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_token text;
  v_token_hash text;
  v_booking public.bookings%ROWTYPE;
  v_room_name text;
  v_room_code text;
  v_table_name text;
  v_seat_number integer;
BEGIN
  v_token := trim(coalesce(p_cancellation_token, ''));
  IF char_length(v_token) < 16 THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'INVALID_TOKEN');
  END IF;

  v_token_hash := encode(extensions.digest(convert_to(v_token, 'UTF8'), 'sha256'), 'hex');

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE cancellation_token_hash = v_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'BOOKING_NOT_FOUND');
  END IF;

  IF v_booking.status = 'cancelled' THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'ALREADY_CANCELLED');
  END IF;

  UPDATE public.bookings
  SET status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = 'student'
  WHERE id = v_booking.id
  RETURNING * INTO v_booking;

  SELECT r.room_name, r.room_code, t.table_name, s.seat_number
  INTO v_room_name, v_room_code, v_table_name, v_seat_number
  FROM public.rooms r
  JOIN public.seats s ON s.id = v_booking.seat_id
  JOIN public.tables t ON t.id = s.table_id
  WHERE r.id = v_booking.room_id;

  RETURN jsonb_build_object(
    'ok', true,
    'booking', jsonb_build_object(
      'id', v_booking.id,
      'room_name', v_room_name,
      'room_code', v_room_code,
      'table_name', v_table_name,
      'seat_number', v_seat_number,
      'status', v_booking.status,
      'cancelled_at', v_booking.cancelled_at
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_student_booking(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_student_booking(text) TO anon, authenticated;

-- ============================================================================
-- 7. Authenticated Admin RPCs (with strict auth.uid() ownership verification)
-- ============================================================================

-- 7.1 Atomic layout save with occupied-seat safeguards
-- p_tables: jsonb array of objects:
--   { id?: uuid, table_name: text, shape: 'circle'|'rectangle',
--     position_x: number, position_y: number, rotation: number,
--     seat_count: int, disabled_seat_numbers?: int[] }
CREATE OR REPLACE FUNCTION public.admin_save_room_layout(
  p_room_id uuid,
  p_tables jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_room public.rooms%ROWTYPE;
  v_keep_ids uuid[] := ARRAY[]::uuid[];
  v_item jsonb;
  v_table_id uuid;
  v_table_name text;
  v_shape text;
  v_pos_x numeric;
  v_pos_y numeric;
  v_rotation numeric;
  v_seat_count integer;
  v_disabled_nums integer[];
  v_max_occupied_seat integer;
  v_deleted_conflict_count integer;
  v_disabled_conflict_seat integer;
  v_i integer;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'UNAUTHORIZED');
  END IF;

  SELECT * INTO v_room
  FROM public.rooms
  WHERE id = p_room_id AND admin_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'ROOM_NOT_FOUND_OR_FORBIDDEN');
  END IF;

  IF p_tables IS NULL OR jsonb_typeof(p_tables) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'INVALID_PAYLOAD');
  END IF;

  -- Lock existing tables & seats for this room to prevent concurrent booking races
  PERFORM 1 FROM public.tables WHERE room_id = p_room_id FOR UPDATE;
  PERFORM 1 FROM public.seats WHERE room_id = p_room_id FOR UPDATE;

  -- Collect IDs of existing tables to keep
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_tables)
  LOOP
    IF (v_item->>'id') IS NOT NULL AND (v_item->>'id') <> '' THEN
      v_keep_ids := array_append(v_keep_ids, (v_item->>'id')::uuid);
    END IF;
  END LOOP;

  -- Safeguard 1: Block deletion of any table that has an active booking
  SELECT count(*) INTO v_deleted_conflict_count
  FROM public.tables t
  JOIN public.bookings b ON b.room_id = t.room_id
  JOIN public.seats s ON s.id = b.seat_id AND s.table_id = t.id
  WHERE t.room_id = p_room_id
    AND b.status = 'active'
    AND NOT (t.id = ANY(v_keep_ids));

  IF v_deleted_conflict_count > 0 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error_code', 'ACTIVE_BOOKING_ON_DELETED_TABLE'
    );
  END IF;

  -- Delete removed tables (safe: verified no active bookings)
  DELETE FROM public.tables
  WHERE room_id = p_room_id
    AND NOT (id = ANY(v_keep_ids));

  -- Upsert each table and reconcile its seats
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_tables)
  LOOP
    v_table_name := trim(coalesce(v_item->>'table_name', ''));
    v_shape := coalesce(v_item->>'shape', 'rectangle');
    v_pos_x := coalesce((v_item->>'position_x')::numeric, 100);
    v_pos_y := coalesce((v_item->>'position_y')::numeric, 100);
    v_rotation := coalesce((v_item->>'rotation')::numeric, 0);
    v_seat_count := coalesce((v_item->>'seat_count')::integer, 4);

    IF char_length(v_table_name) < 1 OR char_length(v_table_name) > 60 THEN
      RAISE EXCEPTION 'INVALID_TABLE_NAME';
    END IF;
    IF v_shape NOT IN ('circle', 'rectangle') THEN
      RAISE EXCEPTION 'INVALID_TABLE_SHAPE';
    END IF;
    IF v_seat_count < 1 OR v_seat_count > 32 THEN
      RAISE EXCEPTION 'INVALID_SEAT_COUNT';
    END IF;

    SELECT coalesce(array_agg(val::integer), ARRAY[]::integer[])
    INTO v_disabled_nums
    FROM jsonb_array_elements_text(coalesce(v_item->'disabled_seat_numbers', '[]'::jsonb)) AS val;

    IF (v_item->>'id') IS NOT NULL AND (v_item->>'id') <> '' THEN
      v_table_id := (v_item->>'id')::uuid;

      -- Ensure table actually belongs to this room
      PERFORM 1 FROM public.tables WHERE id = v_table_id AND room_id = p_room_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'TABLE_ROOM_MISMATCH';
      END IF;

      -- Safeguard 2: Cannot reduce seat_count below highest active occupied seat_number
      SELECT coalesce(max(s.seat_number), 0)
      INTO v_max_occupied_seat
      FROM public.seats s
      JOIN public.bookings b ON b.seat_id = s.id AND b.status = 'active'
      WHERE s.table_id = v_table_id;

      IF v_seat_count < v_max_occupied_seat THEN
        RETURN jsonb_build_object(
          'ok', false,
          'error_code', 'ACTIVE_BOOKING_EXCEEDS_SEAT_COUNT',
          'table_name', v_table_name,
          'min_seat_count', v_max_occupied_seat
        );
      END IF;

      -- Safeguard 3: Cannot disable a seat that currently has an active booking
      SELECT s.seat_number INTO v_disabled_conflict_seat
      FROM public.seats s
      JOIN public.bookings b ON b.seat_id = s.id AND b.status = 'active'
      WHERE s.table_id = v_table_id
        AND s.seat_number = ANY(v_disabled_nums)
      LIMIT 1;

      IF FOUND THEN
        RETURN jsonb_build_object(
          'ok', false,
          'error_code', 'ACTIVE_BOOKING_ON_DISABLED_SEAT',
          'table_name', v_table_name,
          'seat_number', v_disabled_conflict_seat
        );
      END IF;

      UPDATE public.tables
      SET table_name = v_table_name,
          shape = v_shape,
          position_x = v_pos_x,
          position_y = v_pos_y,
          rotation = v_rotation,
          seat_count = v_seat_count
      WHERE id = v_table_id AND room_id = p_room_id;

      -- Remove surplus seats above v_seat_count (already verified unoccupied)
      DELETE FROM public.seats
      WHERE table_id = v_table_id AND seat_number > v_seat_count;
    ELSE
      INSERT INTO public.tables (
        room_id, table_name, shape, position_x, position_y, rotation, seat_count
      ) VALUES (
        p_room_id, v_table_name, v_shape, v_pos_x, v_pos_y, v_rotation, v_seat_count
      )
      RETURNING id INTO v_table_id;
    END IF;

    -- Ensure seats 1..v_seat_count exist and reflect is_enabled
    FOR v_i IN 1..v_seat_count LOOP
      INSERT INTO public.seats (table_id, room_id, seat_number, is_enabled)
      VALUES (v_table_id, p_room_id, v_i, NOT (v_i = ANY(v_disabled_nums)))
      ON CONFLICT (table_id, seat_number) DO UPDATE
        SET is_enabled = EXCLUDED.is_enabled;
    END LOOP;
  END LOOP;

  -- Bump layout_version so live student views know to refresh layout
  UPDATE public.public_room_status
  SET layout_version = layout_version + 1,
      updated_at = now()
  WHERE room_id = p_room_id;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_save_room_layout(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_save_room_layout(uuid, jsonb) TO authenticated;

-- 7.2 Admin cancellation of any booking in a room they own
CREATE OR REPLACE FUNCTION public.admin_cancel_booking(p_booking_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_booking public.bookings%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'UNAUTHORIZED');
  END IF;

  SELECT b.* INTO v_booking
  FROM public.bookings b
  JOIN public.rooms r ON r.id = b.room_id
  WHERE b.id = p_booking_id AND r.admin_id = v_uid
  FOR UPDATE OF b;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'BOOKING_NOT_FOUND_OR_FORBIDDEN');
  END IF;

  IF v_booking.status = 'cancelled' THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'ALREADY_CANCELLED');
  END IF;

  UPDATE public.bookings
  SET status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = 'admin'
  WHERE id = v_booking.id
  RETURNING * INTO v_booking;

  RETURN jsonb_build_object(
    'ok', true,
    'booking_id', v_booking.id,
    'cancelled_at', v_booking.cancelled_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_cancel_booking(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_cancel_booking(uuid) TO authenticated;

-- ============================================================================
-- 8. Realtime Publication
-- ============================================================================
-- Publish only the privacy-safe projection tables so student PII is never broadcast
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.public_seat_status;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.public_room_status;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;
