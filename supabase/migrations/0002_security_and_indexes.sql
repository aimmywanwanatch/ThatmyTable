-- Tighten function execute grants (override Supabase default privileges for anon)
-- and add covering indexes for composite foreign keys.

REVOKE ALL ON FUNCTION public.admin_save_room_layout(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_room_layout(uuid, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_cancel_booking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_cancel_booking(uuid) TO authenticated, service_role;

CREATE INDEX IF NOT EXISTS idx_bookings_seat_room_fk
  ON public.bookings (seat_id, room_id);

CREATE INDEX IF NOT EXISTS idx_seats_table_room_fk
  ON public.seats (table_id, room_id);
