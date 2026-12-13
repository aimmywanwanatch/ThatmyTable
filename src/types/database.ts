export type RoomStatus = 'draft' | 'open' | 'closed'
export type TableShape = 'circle' | 'rectangle' | 'square'
export type BookingStatus = 'active' | 'cancelled'
export type CancelledBy = 'student' | 'admin' | null

export interface Room {
  id: string
  admin_id: string
  room_name: string
  room_code: string
  status: RoomStatus
  opens_at: string | null
  closes_at: string | null
  created_at: string
  updated_at: string
}

export interface SeatRow {
  id: string
  table_id: string
  room_id: string
  seat_number: number
  is_enabled: boolean
}

export interface TableRow {
  id: string
  room_id: string
  table_name: string
  shape: TableShape
  position_x: number
  position_y: number
  rotation: number
  seat_count: number
  created_at: string
  updated_at: string
}

export interface BookingRow {
  id: string
  room_id: string
  seat_id: string
  student_name: string
  normalized_name: string
  status: BookingStatus
  created_at: string
  cancelled_at: string | null
  cancelled_by: CancelledBy
}

export interface PublicSeat {
  id: string
  seat_number: number
  is_enabled: boolean
  is_reserved: boolean
}

export interface PublicTable {
  id: string
  table_name: string
  shape: TableShape
  position_x: number
  position_y: number
  rotation: number
  seat_count: number
  seats: PublicSeat[]
}

export interface PublicRoom {
  id: string
  room_name: string
  room_code: string
  status: RoomStatus
  opens_at: string | null
  closes_at: string | null
  layout_version: number
}

export interface PublicRoomLayoutResponse {
  ok: boolean
  error_code?: 'ROOM_NOT_FOUND' | 'ROOM_CLOSED' | 'ROOM_NOT_YET_OPEN'
  opens_at?: string | null
  closes_at?: string | null
  room?: PublicRoom
  tables?: PublicTable[]
}

export interface StudentBookingConfirmation {
  id: string
  room_id: string
  room_name: string
  room_code: string
  room_status?: RoomStatus
  closes_at?: string | null
  table_name: string
  seat_id: string
  seat_number: number
  student_name: string
  status: BookingStatus
  created_at: string
  cancelled_at?: string | null
  cancelled_by?: CancelledBy
  cancellation_token?: string
}

export interface EditableTable {
  /** Undefined for newly added unsaved tables; server UUID for existing tables */
  id?: string
  /** Stable client key for React rendering & selection before first save */
  clientKey: string
  table_name: string
  shape: TableShape
  position_x: number
  position_y: number
  rotation: number
  seat_count: number
  disabled_seat_numbers: number[]
  /** Occupied seat numbers from active bookings (read-only safeguard info) */
  occupied_seat_numbers: number[]
}
