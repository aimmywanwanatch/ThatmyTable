# Smart Seat Booking — ระบบจองที่นั่งอัจฉริยะ

Responsive web application for creating visual table layouts and managing real-time, privacy-preserving seat reservations using React, Vite, Tailwind CSS, and Supabase.

## Features

- **Admin Mode (`/admin/login`, `/admin`, `/admin/rooms/:id/layout`, `/admin/rooms/:id/bookings`)**
  - Supabase Auth (Email + Password) with Row Level Security (RLS) isolating each administrator's rooms.
  - Multi-room management with unique room codes, manual open/close, and scheduled `opens_at` / `closes_at` enforcement.
  - Visual drag-and-drop & touch-friendly **Layout Editor** supporting circular, rectangular and square tables, rotation, seat count (`1–32`), per-seat enable/disable, student preview mode, and zoom/fit-to-screen controls.
  - One-click **table presets** (square 1 seat, square 4 seats, rectangle 4/6 seats, circle 6 seats). Admins can save a chosen shape + seat count as a custom preset; custom presets are stored in the browser (`localStorage`) and can be removed again.
  - **Clear layout** button removes every table at once (asks for confirmation and is blocked while any seat is booked).
  - Safeguards preventing deletion or reduction of tables/seats with active bookings.
  - Reservation list with search, status filter, capacity summary, and admin cancellation with audit timestamps.
- **Student Mode (`/`, `/room/:roomCode`, `/cancel`)**
  - Account-free entry via room code, validated server-side.
  - Real-time seat availability via Supabase Realtime on sanitized public projections (`public_seat_status` & `public_room_status`) — other students' names are never exposed.
  - Atomic booking RPC (`create_student_booking`) enforcing one active booking per seat and one active booking per normalized name per room.
  - No per-device limit: a student can book again from the same browser without cancelling the earlier booking first (removed in migration `0005`).
  - Unguessable SHA-256-hashed cancellation token issued on booking confirmation for self-service cancellation.

## Setup Instructions

1. **Create a Supabase Project**
   - In the Supabase Dashboard, open **SQL Editor** and run the files in `supabase/migrations/` in order (`0001` to `0005`).
   - `0004` adds the square table shape. `0005` removes the "one seat per device" rule and replaces `create_student_booking` with a 3-argument version (no `p_device_id`). Keep `0003` in the history — do not skip it.
   - Under **Authentication -> Providers**, ensure **Email** sign-in is enabled.
   - Under **Database -> Publications**, verify `public_seat_status` and `public_room_status` are included in `supabase_realtime` (handled automatically by the migration).

2. **Configure Environment Variables**
   ```bash
   cp .env.example .env.local
   ```
   Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (publishable/anon key only — never use `service_role` in frontend env vars).

3. **Run Locally**
   ```bash
   npm install
   npm run dev
   ```

4. **Build & Test**
   ```bash
   npm run build
   npx vitest run
   ```

5. **Deploy to Vercel**
   - Import the project into Vercel, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Project Settings -> Environment Variables, and deploy (`vercel.json` handles SPA routing).
