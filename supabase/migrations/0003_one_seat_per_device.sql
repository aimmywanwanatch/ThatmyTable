-- One device can hold only one active seat per room per booking round.
-- A "round" is the room's scheduled opening (opens_at), falling back to created_at.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS device_id text,
  ADD COLUMN IF NOT EXISTS round_key timestamptz;

-- Backfill the round for existing rows so the NOT NULL constraint can be added.
UPDATE public.bookings b
SET round_key = coalesce(r.opens_at, r.created_at)
FROM public.rooms r
WHERE b.room_id = r.id
  AND b.round_key IS NULL;

ALTER TABLE public.bookings
  ALTER COLUMN round_key SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_unique_active_device_round
  ON public.bookings (room_id, device_id, round_key)
  WHERE status = 'active' AND device_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_bookings_device_room
  ON public.bookings (room_id, device_id);

-- Replace the booking RPC: it now takes the device id and stores the round key.
DROP FUNCTION IF EXISTS public.create_student_booking(text, uuid, text);

CREATE OR REPLACE FUNCTION public.create_student_booking(
  p_room_code text,
  p_seat_id uuid,
  p_student_name text,
  p_device_id text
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
  v_device text;
  v_round_key timestamptz;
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
  v_device := nullif(trim(coalesce(p_device_id, '')), '');

  IF char_length(v_clean_name) < 1 OR char_length(v_clean_name) > 120 THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'INVALID_NAME');
  END IF;

  IF v_device IS NULL OR v_device !~ '^[A-Za-z0-9_-]{8,64}$' THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'INVALID_DEVICE');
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

  v_round_key := coalesce(v_room.opens_at, v_room.created_at);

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
      status,
      device_id,
      round_key
    ) VALUES (
      v_room.id,
      v_seat.id,
      v_clean_name,
      v_norm_name,
      v_token_hash,
      'active',
      v_device,
      v_round_key
    )
    RETURNING * INTO v_booking;
  EXCEPTION
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      IF v_constraint = 'idx_bookings_unique_active_device_round' THEN
        RETURN jsonb_build_object('ok', false, 'error_code', 'DEVICE_ALREADY_BOOKED');
      ELSIF v_constraint = 'idx_bookings_unique_active_name_room' THEN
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

REVOKE ALL ON FUNCTION public.create_student_booking(text, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_student_booking(text, uuid, text, text) TO anon, authenticated;
