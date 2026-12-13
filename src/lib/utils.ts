import type { Room, RoomStatus } from '../types/database'

/** Clean display name: trims edges and collapses repeated spaces. */
export function cleanStudentName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

/** Normalized key matching the PostgreSQL private.normalize_student_name() rule. */
export function normalizeStudentName(name: string): string {
  return cleanStudentName(name).toLowerCase()
}

/** Generate a readable 6-character room code avoiding ambiguous I/O/0/1 characters. */
export function generateRoomCode(length = 6): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  let code = ''
  for (let i = 0; i < length; i++) {
    code += alphabet[bytes[i] % alphabet.length]
  }
  return code
}

export function formatThaiDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return new Intl.DateTimeFormat('th-TH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d)
}

/** Convert an ISO timestamp string to an <input type="datetime-local"> value in local time. */
export function isoToLocalDateTimeInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Convert a local datetime-local input string back to an ISO UTC string (or null). */
export function localDateTimeInputToIso(val: string): string | null {
  const trimmed = val.trim()
  if (!trimmed) return null
  const d = new Date(trimmed)
  if (Number.isNaN(d.getTime())) return null
  return d.toISOString()
}

export type EffectiveRoomState = 'draft' | 'open' | 'not_yet_open' | 'closed'

export function getEffectiveRoomState(
  room: Pick<Room, 'status' | 'opens_at' | 'closes_at'>,
  nowMs = Date.now(),
): EffectiveRoomState {
  if (room.status === 'draft') return 'draft'
  if (room.status === 'closed') return 'closed'
  if (room.closes_at && nowMs >= new Date(room.closes_at).getTime()) {
    return 'closed'
  }
  if (room.opens_at && nowMs < new Date(room.opens_at).getTime()) {
    return 'not_yet_open'
  }
  return 'open'
}

export function getRoomStatusLabel(
  status: RoomStatus | EffectiveRoomState,
): { th: string; en: string; badgeClass: string } {
  switch (status) {
    case 'open':
      return {
        th: 'เปิดจองอยู่',
        en: 'Open',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      }
    case 'not_yet_open':
      return {
        th: 'ยังไม่ถึงเวลาเปิด',
        en: 'Scheduled',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
      }
    case 'closed':
      return {
        th: 'ปิดรับจองแล้ว',
        en: 'Closed',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
      }
    case 'draft':
    default:
      return {
        th: 'แบบร่าง',
        en: 'Draft',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      }
  }
}

export function mapRpcErrorMessage(errorCode?: string, extra?: Record<string, unknown>): string {
  switch (errorCode) {
    case 'ROOM_NOT_FOUND':
      return 'ไม่พบรหัสห้องนี้ หรือห้องยังไม่เปิดให้เข้าใช้งาน (Invalid or unavailable room code)'
    case 'ROOM_CLOSED':
      return 'ห้องนี้ปิดรับการจองแล้ว (Booking is closed for this room)'
    case 'ROOM_NOT_YET_OPEN':
      return 'ห้องนี้ยังไม่ถึงเวลาเปิดจอง (Booking has not opened yet)'
    case 'INVALID_NAME':
      return 'กรุณากรอกชื่อ-นามสกุลให้ถูกต้อง (1–120 ตัวอักษร)'
    case 'SEAT_NOT_FOUND':
      return 'ไม่พบที่นั่งที่เลือกในห้องนี้'
    case 'SEAT_DISABLED':
      return 'ที่นั่งนี้ถูกปิดการใช้งานชั่วคราว (Seat is unavailable)'
    case 'SEAT_ALREADY_RESERVED':
      return 'ขออภัย ที่นั่งนี้ถูกจองไปแล้ว กรุณาเลือกที่นั่งอื่น (Seat is no longer available)'
    case 'DUPLICATE_NAME_BOOKING':
      return 'ชื่อนี้มีการจองที่นั่งอยู่ในห้องนี้แล้ว (1 ชื่อสามารถจองได้ 1 ที่นั่งต่อห้อง)'
    case 'DEVICE_ALREADY_BOOKED':
      return 'เครื่องนี้จองที่นั่งในห้องนี้แล้ว 1 ที่นั่ง (1 เครื่องจองได้ 1 ที่นั่งต่อห้องต่อรอบ) กรุณายกเลิกการจองเดิมก่อนจองใหม่'
    case 'INVALID_DEVICE':
      return 'ไม่สามารถระบุเครื่องนี้ได้ กรุณารีเฟรชหน้าแล้วลองใหม่'
    case 'INVALID_TOKEN':
    case 'BOOKING_NOT_FOUND':
      return 'ไม่พบข้อมูลการจองจากรหัสยกเลิกนี้'
    case 'ALREADY_CANCELLED':
      return 'การจองนี้ถูกยกเลิกไปแล้ว'
    case 'ACTIVE_BOOKING_ON_DELETED_TABLE':
      return 'ไม่สามารถลบโต๊ะที่มีผู้จองอยู่ได้ กรุณายกเลิกการจองของโต๊ะนั้นก่อน'
    case 'ACTIVE_BOOKING_EXCEEDS_SEAT_COUNT':
      return `ไม่สามารถลดจำนวนที่นั่งของโต๊ะ "${String(extra?.table_name ?? '')}" ต่ำกว่าหมายเลขที่นั่งที่มีผู้จองอยู่ (${String(extra?.min_seat_count ?? '')}) ได้`
    case 'ACTIVE_BOOKING_ON_DISABLED_SEAT':
      return `ไม่สามารถปิดใช้งานที่นั่งหมายเลข ${String(extra?.seat_number ?? '')} ของโต๊ะ "${String(extra?.table_name ?? '')}" เพราะมีผู้จองอยู่`
    case 'UNAUTHORIZED':
    case 'ROOM_NOT_FOUND_OR_FORBIDDEN':
      return 'ไม่มีสิทธิ์เข้าถึงหรือแก้ไขห้องนี้ กรุณาเข้าสู่ระบบใหม่'
    default:
      return 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง'
  }
}

const DEVICE_ID_STORAGE_KEY = 'ssb_device_id'

/** Stable per-browser device id used to limit one seat per device per room round. */
export function getDeviceId(): string {
  try {
    const saved = localStorage.getItem(DEVICE_ID_STORAGE_KEY)
    if (saved && /^[A-Za-z0-9_-]{8,64}$/.test(saved)) return saved

    const created =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, created)
    return created
  } catch {
    return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  }
}

const TOKEN_STORAGE_PREFIX = 'ssb_booking_token_'

export function saveLocalBookingToken(roomCode: string, token: string): void {
  try {
    localStorage.setItem(`${TOKEN_STORAGE_PREFIX}${roomCode.toUpperCase()}`, token)
  } catch {
    // Ignore storage quota / private-browsing errors
  }
}

export function getLocalBookingToken(roomCode: string): string | null {
  try {
    return localStorage.getItem(`${TOKEN_STORAGE_PREFIX}${roomCode.toUpperCase()}`)
  } catch {
    return null
  }
}

export function clearLocalBookingToken(roomCode: string): void {
  try {
    localStorage.removeItem(`${TOKEN_STORAGE_PREFIX}${roomCode.toUpperCase()}`)
  } catch {
    // Ignore
  }
}
