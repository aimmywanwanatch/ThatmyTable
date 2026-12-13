-- Add the square table shape ('square') and allow it in the layout save RPC.

ALTER TABLE public.tables
  DROP CONSTRAINT IF EXISTS tables_shape_check;

ALTER TABLE public.tables
  ADD CONSTRAINT tables_shape_check CHECK (shape IN ('circle', 'rectangle', 'square'));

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
    IF v_shape NOT IN ('circle', 'rectangle', 'square') THEN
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

REVOKE ALL ON FUNCTION public.admin_save_room_layout(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_room_layout(uuid, jsonb) TO authenticated, service_role;
