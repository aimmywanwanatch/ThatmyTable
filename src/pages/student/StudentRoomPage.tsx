import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ImageDown,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UserCheck,
} from 'lucide-react'
import {
  FloorPlanCanvas,
  type CanvasSeatItem,
  type CanvasTableItem,
} from '../../components/FloorPlanCanvas'
import { SeatStatusLegend } from '../../components/SeatStatusLegend'
import { bookingImageFileName, createBookingImage } from '../../lib/bookingImage'
import { SupabaseSetupBanner } from '../../components/SupabaseSetupBanner'
import { isSupabaseConfigured, requireSupabase } from '../../lib/supabase'
import {
  cleanStudentName,
  clearLocalBookingToken,
  formatThaiDateTime,
  getDeviceId,
  getLocalBookingToken,
  mapRpcErrorMessage,
  saveLocalBookingToken,
} from '../../lib/utils'
import type {
  PublicRoom,
  PublicRoomLayoutResponse,
  PublicTable,
  StudentBookingConfirmation,
} from '../../types/database'

export function StudentRoomPage() {
  const { roomCode: rawRoomCode } = useParams<{ roomCode: string }>()
  const roomCode = (rawRoomCode ?? '').trim().toUpperCase()

  const [room, setRoom] = useState<PublicRoom | null>(null)
  const [tables, setTables] = useState<PublicTable[]>([])
  const [accessError, setAccessError] = useState<{
    code?: string
    message: string
    opens_at?: string | null
    closes_at?: string | null
  } | null>(null)

  const [loading, setLoading] = useState(true)
  const [selectedSeat, setSelectedSeat] = useState<{
    tableId: string
    tableName: string
    seatId: string
    seatNumber: number
  } | null>(null)

  const [studentName, setStudentName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [bookingError, setBookingError] = useState<string | null>(null)
  const [realtimeNotice, setRealtimeNotice] = useState<string | null>(null)

  const [confirmation, setConfirmation] = useState<StudentBookingConfirmation | null>(null)
  const [confirmCancelStep, setConfirmCancelStep] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [copiedToken, setCopiedToken] = useState(false)
  const [copiedCancelLink, setCopiedCancelLink] = useState(false)
  const [bookingImageUrl, setBookingImageUrl] = useState<string | null>(null)
  const [bookingImageFile, setBookingImageFile] = useState('')
  const [makingImage, setMakingImage] = useState(false)
  const [imageError, setImageError] = useState<string | null>(null)

  const fetchLayout = useCallback(async () => {
    if (!roomCode || !isSupabaseConfigured) return
    try {
      const sb = requireSupabase()
      const { data, error } = await sb.rpc('get_public_room_layout', {
        p_room_code: roomCode,
      })
      if (error) throw error

      const res = data as PublicRoomLayoutResponse
      if (!res.ok || !res.room) {
        setRoom(null)
        setTables([])
        setSelectedSeat(null)
        setAccessError({
          code: res.error_code,
          message: mapRpcErrorMessage(res.error_code),
          opens_at: res.opens_at,
          closes_at: res.closes_at,
        })
        return
      }

      setAccessError(null)
      setRoom(res.room)
      setTables(res.tables ?? [])
    } catch (err) {
      setAccessError({
        message: err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลห้องได้',
      })
    } finally {
      setLoading(false)
    }
  }, [roomCode])

  // Check if user already has an active booking token saved locally for this room
  useEffect(() => {
    if (!roomCode || !isSupabaseConfigured) return
    const savedToken = getLocalBookingToken(roomCode)
    if (!savedToken) return

    const sb = requireSupabase()
    sb.rpc('get_student_booking_by_token', { p_cancellation_token: savedToken })
      .then(({ data }) => {
        const res = data as { ok: boolean; booking?: StudentBookingConfirmation } | null
        if (res?.ok && res.booking && res.booking.status === 'active') {
          setConfirmation({
            ...res.booking,
            cancellation_token: savedToken,
          })
        } else if (res?.ok && res.booking?.status === 'cancelled') {
          clearLocalBookingToken(roomCode)
        }
      })
  }, [roomCode])

  useEffect(() => {
    const id = window.setTimeout(() => {
      void fetchLayout()
    }, 0)
    return () => window.clearTimeout(id)
  }, [fetchLayout])

  // Enforce scheduled closing timestamp client-side as well as server-side
  useEffect(() => {
    if (!room?.closes_at) return
    const closesAtMs = new Date(room.closes_at).getTime()
    const remainingMs = Math.max(0, closesAtMs - Date.now())
    const timer = window.setTimeout(() => {
      void fetchLayout()
    }, Math.min(remainingMs + 250, 2_147_483_647))
    return () => window.clearTimeout(timer)
  }, [fetchLayout, room?.closes_at])

  // Subscribe to Realtime public seat & room status changes (no student PII)
  useEffect(() => {
    if (!room?.id || !isSupabaseConfigured) return
    const sb = requireSupabase()

    const channel = sb
      .channel(`public-room-${room.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'public_seat_status',
          filter: `room_id=eq.${room.id}`,
        },
        (payload) => {
          const row = (payload.new ?? payload.old) as
            | { seat_id?: string; is_reserved?: boolean; is_enabled?: boolean }
            | undefined
          if (!row?.seat_id) {
            fetchLayout()
            return
          }

          setTables((prev) =>
            prev.map((t) => ({
              ...t,
              seats: t.seats.map((s) =>
                s.id === row.seat_id
                  ? {
                      ...s,
                      is_reserved:
                        typeof row.is_reserved === 'boolean'
                          ? row.is_reserved
                          : s.is_reserved,
                      is_enabled:
                        typeof row.is_enabled === 'boolean'
                          ? row.is_enabled
                          : s.is_enabled,
                    }
                  : s,
              ),
            })),
          )

          if (
            selectedSeat?.seatId === row.seat_id &&
            (row.is_reserved || row.is_enabled === false)
          ) {
            setSelectedSeat(null)
            setRealtimeNotice(
              'ที่นั่งที่คุณเลือกถูกจองหรือปิดใช้งานแล้ว กรุณาเลือกที่นั่งอื่น',
            )
          }
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'public_room_status',
          filter: `room_id=eq.${room.id}`,
        },
        () => {
          // Reload full layout when room status, schedule, or layout_version changes
          fetchLayout()
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          fetchLayout()
        }
      })

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchLayout()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      sb.removeChannel(channel)
    }
  }, [fetchLayout, room?.id, selectedSeat?.seatId])

  const canvasTables: CanvasTableItem[] = useMemo(
    () =>
      tables.map((t) => ({
        key: t.id,
        table_name: t.table_name,
        shape: t.shape,
        position_x: Number(t.position_x),
        position_y: Number(t.position_y),
        rotation: Number(t.rotation),
        seat_count: t.seat_count,
        seats: t.seats,
      })),
    [tables],
  )

  const summary = useMemo(() => {
    let enabled = 0
    let reserved = 0
    for (const t of tables) {
      for (const s of t.seats) {
        if (s.is_enabled) {
          enabled += 1
          if (s.is_reserved) reserved += 1
        }
      }
    }
    return {
      enabled,
      reserved,
      available: Math.max(0, enabled - reserved),
    }
  }, [tables])

  const handleSelectSeat = (table: CanvasTableItem, seat: CanvasSeatItem) => {
    setBookingError(null)
    setRealtimeNotice(null)
    setSelectedSeat({
      tableId: table.key,
      tableName: table.table_name,
      seatId: seat.id,
      seatNumber: seat.seat_number,
    })
  }

  const handleSubmitBooking = async (e: FormEvent) => {
    e.preventDefault()
    if (!room || !selectedSeat) return

    setBookingError(null)
    setRealtimeNotice(null)

    const cleanName = cleanStudentName(studentName)
    if (!cleanName) {
      setBookingError('กรุณากรอกชื่อ-นามสกุลของคุณ')
      return
    }

    setSubmitting(true)
    try {
      const sb = requireSupabase()
      const { data, error } = await sb.rpc('create_student_booking', {
        p_room_code: room.room_code,
        p_seat_id: selectedSeat.seatId,
        p_student_name: cleanName,
        p_device_id: getDeviceId(),
      })

      if (error) {
        if (error.code === 'PGRST202') {
          setBookingError(
            'ฐานข้อมูลยังไม่รองรับกฎ 1 เครื่องต่อ 1 ที่นั่ง กรุณารันไฟล์ supabase/migrations/0003_one_seat_per_device.sql ใน Supabase ก่อน',
          )
          return
        }
        throw error
      }
      const res = data as {
        ok: boolean
        error_code?: string
        booking?: StudentBookingConfirmation
      }

      if (!res.ok || !res.booking) {
        setBookingError(mapRpcErrorMessage(res.error_code))
        if (
          res.error_code === 'SEAT_ALREADY_RESERVED' ||
          res.error_code === 'SEAT_DISABLED' ||
          res.error_code === 'ROOM_CLOSED'
        ) {
          setSelectedSeat(null)
          await fetchLayout()
        }
        return
      }

      if (res.booking.cancellation_token) {
        saveLocalBookingToken(room.room_code, res.booking.cancellation_token)
      }
      setConfirmation(res.booking)
      setSelectedSeat(null)
      setStudentName('')
      await fetchLayout()
    } catch (err) {
      setBookingError(
        err instanceof Error ? err.message : 'ไม่สามารถยืนยันการจองได้',
      )
    } finally {
      setSubmitting(false)
    }
  }

  // Free the generated preview when it is replaced or the page unmounts
  useEffect(() => {
    return () => {
      if (bookingImageUrl) URL.revokeObjectURL(bookingImageUrl)
    }
  }, [bookingImageUrl])

  const handleMakeBookingImage = async () => {
    if (!confirmation) return
    setMakingImage(true)
    setImageError(null)
    try {
      const blob = await createBookingImage(confirmation)
      setBookingImageUrl(URL.createObjectURL(blob))
      setBookingImageFile(bookingImageFileName(confirmation))
    } catch {
      setImageError('สร้างภาพการจองไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
    } finally {
      setMakingImage(false)
    }
  }

  const handleStudentCancel = async () => {
    const token = confirmation?.cancellation_token
    if (!token) return

    setCancelling(true)
    setBookingError(null)
    try {
      const sb = requireSupabase()
      const { data, error } = await sb.rpc('cancel_student_booking', {
        p_cancellation_token: token,
      })
      if (error) throw error

      const res = data as { ok: boolean; error_code?: string }
      if (!res.ok) {
        setBookingError(mapRpcErrorMessage(res.error_code))
        return
      }

      clearLocalBookingToken(roomCode)
      setConfirmation(null)
      setConfirmCancelStep(false)
      setRealtimeNotice('ยกเลิกการจองเรียบร้อยแล้ว ที่นั่งได้เปิดว่างอีกครั้ง')
      await fetchLayout()
    } catch (err) {
      setBookingError(
        err instanceof Error ? err.message : 'ไม่สามารถยกเลิกการจองได้',
      )
    } finally {
      setCancelling(false)
    }
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="px-4 py-8">
        <SupabaseSetupBanner />
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-[#8f6a4d]">
        <Loader2 className="h-7 w-7 animate-spin text-brand-600" />
        <p className="text-sm">กำลังตรวจสอบรหัสห้อง {roomCode}...</p>
      </div>
    )
  }

  if (accessError || !room) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col justify-center px-4 py-10">
        <div className="rounded-[10px] app-card p-6 text-center sm:p-8">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-[8px] bg-rose-50 text-rose-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold text-[#4a2b18]">
            ไม่สามารถเข้าห้อง {roomCode} ได้
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#6f4a2c]">
            {accessError?.message}
          </p>
          {accessError?.opens_at && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-[8px] bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">
              <Clock className="h-3.5 w-3.5" />
              <span>จะเปิดจองเวลา: {formatThaiDateTime(accessError.opens_at)}</span>
            </p>
          )}
          <div className="mt-6 flex flex-col gap-2">
            <Link
              to="/"
              className="inline-flex items-center justify-center gap-2 rounded-[8px] bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>กลับไปกรอกรหัสห้องใหม่</span>
            </Link>
            <button
              type="button"
              onClick={() => {
                setLoading(true)
                fetchLayout()
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-[8px] border border-[#4a2b18]/18 px-4 py-2 text-xs font-semibold text-[#6f4a2c] hover:bg-brand-50/70"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>ลองตรวจสอบอีกครั้ง</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Show Confirmation Card when student holds an active booking in this room
  if (confirmation) {
    const cancelUrl = confirmation.cancellation_token
      ? `${window.location.origin}/cancel?token=${encodeURIComponent(confirmation.cancellation_token)}`
      : ''

    return (
      <div className="mx-auto max-w-xl px-4 py-8 sm:py-12">
        <div className="rounded-[10px] border border-emerald-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-5 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-[8px] bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h1 className="text-xl font-bold text-[#4a2b18]">
              จองที่นั่งสำเร็จแล้ว! (Booking Confirmed)
            </h1>
            <p className="mt-1 text-sm text-[#8f6a4d]">
              กรุณาบันทึกรหัสยกเลิกหรือลิงก์ด้านล่างไว้ หากต้องการยกเลิกภายหลัง
            </p>
          </div>

          <div className="space-y-3 rounded-[8px] bg-brand-50/70 p-4 text-sm">
            <div className="flex justify-between gap-2">
              <span className="text-[#8f6a4d]">ห้อง (Room)</span>
              <span className="font-semibold text-[#4a2b18]">
                {confirmation.room_name} ({confirmation.room_code})
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#8f6a4d]">โต๊ะ / ที่นั่ง</span>
              <span className="font-bold text-brand-700">
                {confirmation.table_name} • ที่นั่ง {confirmation.seat_number}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#8f6a4d]">ชื่อผู้จอง</span>
              <span className="font-semibold text-[#4a2b18]">
                {confirmation.student_name}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#8f6a4d]">เวลาที่จอง</span>
              <span className="text-[#5c3a22]">
                {formatThaiDateTime(confirmation.created_at)}
              </span>
            </div>
          </div>

          {confirmation.cancellation_token && (
            <div className="mt-5 rounded-[8px] border border-amber-200 bg-amber-50/70 p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                <KeyRound className="h-4 w-4 text-amber-700" />
                <span>รหัสสำหรับยกเลิกการจอง (Private Cancellation Token)</span>
              </div>
              <p className="mt-1 text-[11px] text-amber-800">
                เก็บรหัสนี้ไว้เป็นความลับ ใช้สำหรับยกเลิกเฉพาะที่นั่งของคุณเท่านั้น
              </p>

              <div className="mt-2.5 flex items-center gap-2">
                <code className="flex-1 overflow-x-auto rounded-[8px] border border-amber-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-[#4a2b18]">
                  {confirmation.cancellation_token}
                </code>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard?.writeText(
                      confirmation.cancellation_token ?? '',
                    )
                    setCopiedToken(true)
                    setTimeout(() => setCopiedToken(false), 2000)
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  {copiedToken ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>คัดลอกแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>คัดลอก</span>
                    </>
                  )}
                </button>
              </div>

              {cancelUrl && (
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard?.writeText(cancelUrl)
                    setCopiedCancelLink(true)
                    setTimeout(() => setCopiedCancelLink(false), 2000)
                  }}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>
                    {copiedCancelLink
                      ? 'คัดลอกลิงก์ยกเลิกแล้ว!'
                      : 'คัดลอกลิงก์สำหรับยกเลิกภายหลัง'}
                  </span>
                </button>
              )}
            </div>
          )}

          <div className="mt-5 rounded-[8px] border border-[#4a2b18]/15 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-[#4a2b18]">
                  ภาพการจอง
                </div>
                <p className="mt-0.5 text-[11px] text-[#8f6a4d]">
                  สร้างภาพไว้ใช้เป็นหลักฐาน แล้วดาวน์โหลดเก็บในเครื่องได้
                </p>
              </div>
              <button
                type="button"
                onClick={handleMakeBookingImage}
                disabled={makingImage}
                className="inline-flex items-center gap-1.5 rounded-[8px] border-2 border-[#4a2b18] bg-white px-3.5 py-2 text-xs font-semibold text-[#4a2b18] shadow-[2px_2px_0_#4a2b18] transition hover:bg-brand-50 disabled:opacity-60"
              >
                {makingImage ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ImageDown className="h-3.5 w-3.5" />
                )}
                <span>{bookingImageUrl ? 'สร้างภาพใหม่' : 'บันทึกภาพการจอง'}</span>
              </button>
            </div>

            {imageError && (
              <div className="mt-3 rounded-[8px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {imageError}
              </div>
            )}

            {bookingImageUrl && (
              <div className="mt-3 space-y-2">
                <img
                  src={bookingImageUrl}
                  alt="ภาพการจอง"
                  className="w-full rounded-[8px] border border-[#4a2b18]/20"
                />
                <a
                  href={bookingImageUrl}
                  download={bookingImageFile}
                  className="brand-gradient inline-flex w-full items-center justify-center gap-2 rounded-[8px] border-2 border-[#4a2b18] px-4 py-2.5 text-xs font-bold text-[#3f2410] transition hover:brightness-110"
                >
                  <Download className="h-4 w-4" />
                  <span>ดาวน์โหลดภาพการจอง (.png)</span>
                </a>
              </div>
            )}
          </div>

          {bookingError && (
            <div className="mt-4 rounded-[8px] border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {bookingError}
            </div>
          )}

          <div className="mt-6 space-y-3 border-t border-[#4a2b18]/12 pt-5">
            {!confirmCancelStep ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link
                  to="/"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6f4a2c] hover:text-[#4a2b18]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>กลับหน้าแรก</span>
                </Link>

                {confirmation.cancellation_token && (
                  <button
                    type="button"
                    onClick={() => setConfirmCancelStep(true)}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>ยกเลิกการจองของฉัน</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-[8px] border border-rose-200 bg-rose-50 p-4">
                <p className="text-xs font-semibold text-rose-900">
                  ยืนยันการยกเลิกที่นั่ง {confirmation.table_name} ที่นั่ง{' '}
                  {confirmation.seat_number} ใช่หรือไม่?
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={handleStudentCancel}
                    className="inline-flex items-center gap-1.5 rounded-[8px] bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    {cancelling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>ยืนยันยกเลิกการจอง</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCancelStep(false)}
                    className="rounded-[8px] app-card px-3.5 py-2 text-xs font-semibold text-[#5c3a22] hover:bg-brand-50/70"
                  >
                    เก็บการจองไว้
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
      {/* Room Header */}
      <div className="app-panel mb-4 flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border-2 border-[#4a2b18] bg-white shadow-[2px_2px_0_#4a2b18] text-brand-700 transition hover:bg-white"
            title="เปลี่ยนห้อง"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-brand-950 sm:text-xl">
                {room.room_name}
              </h1>
              <span className="rounded-[6px] bg-brand-100/70 px-2 py-0.5 font-mono text-xs font-bold text-[#5c3a22]">
                {room.room_code}
              </span>
              <span className="inline-flex items-center gap-1 rounded-[6px] border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                <span>ว่าง {summary.available} / {summary.enabled} ที่นั่ง</span>
              </span>
            </div>
            {room.closes_at && (
              <p className="mt-0.5 flex items-center gap-1 text-xs text-[#8f6a4d]">
                <Clock className="h-3.5 w-3.5" />
                <span>ปิดรับจองอัตโนมัติ: {formatThaiDateTime(room.closes_at)}</span>
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={fetchLayout}
          className="inline-flex items-center gap-1.5 rounded-[6px] border-2 border-[#4a2b18] bg-white shadow-[2px_2px_0_#4a2b18] px-3.5 py-2 text-xs font-semibold text-brand-700 transition hover:bg-white"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>อัปเดตสถานะ</span>
        </button>
      </div>

      {/* Legend */}
      <div className="mb-4 rounded-[10px] app-card p-3">
        <SeatStatusLegend showSelected />
      </div>

      {realtimeNotice && (
        <div className="mb-4 flex items-center gap-2 rounded-[8px] border border-brand-200 bg-brand-50 px-4 py-3 text-xs font-medium text-brand-800 sm:text-sm">
          <AlertCircle className="h-4 w-4 shrink-0 text-brand-600" />
          <span>{realtimeNotice}</span>
        </div>
      )}

      {/* Canvas + Booking Panel */}
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <FloorPlanCanvas
          mode="student"
          tables={canvasTables}
          selectedSeatId={selectedSeat?.seatId ?? null}
          onSelectSeat={handleSelectSeat}
        />

        <aside className="app-panel h-fit p-5 lg:sticky lg:top-24">
          <h2 className="text-base font-bold text-brand-950">
            ข้อมูลการจอง (Reserve Seat)
          </h2>

          {!selectedSeat ? (
            <div className="mt-4 rounded-[10px] border border-dashed border-brand-200 bg-brand-50/70 p-5 text-center text-xs leading-relaxed text-brand-900/60">
              กรุณาแตะเลือกที่นั่งสีเขียว (ว่าง) บนผังด้านซ้ายเพื่อทำการจอง
            </div>
          ) : (
            <form onSubmit={handleSubmitBooking} className="mt-4 space-y-4">
              <div className="rounded-[10px] border border-brand-200 bg-gradient-to-br from-brand-50 to-brand-100/70 p-3.5">
                <div className="text-[11px] font-medium text-brand-700">
                  ที่นั่งที่เลือกอยู่
                </div>
                <div className="mt-0.5 text-base font-bold text-brand-950">
                  {selectedSeat.tableName} • ที่นั่ง {selectedSeat.seatNumber}
                </div>
              </div>

              {bookingError && (
                <div className="rounded-[8px] border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {bookingError}
                </div>
              )}

              <div>
                <label
                  htmlFor="student-name-input"
                  className="mb-1.5 block text-xs font-semibold text-[#5c3a22]"
                >
                  ชื่อ-นามสกุลผู้จอง (Your Name) *
                </label>
                <input
                  id="student-name-input"
                  type="text"
                  required
                  maxLength={120}
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="กรอกชื่อ-นามสกุลของคุณ"
                  className="soft-input w-full px-3.5 py-2.5 text-sm"
                />
                <p className="mt-1.5 text-[11px] text-[#8f6a4d]">
                  จำกัด 1 เครื่องต่อ 1 ที่นั่งต่อห้องต่อรอบ และชื่อของคุณจะไม่แสดงให้ผู้เรียนคนอื่นเห็น
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="brand-gradient flex w-full items-center justify-center gap-2 rounded-[10px] px-4 py-3 text-sm font-semibold text-[#3f2410] transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserCheck className="h-4 w-4" />
                )}
                <span>ยืนยันการจองที่นั่ง</span>
              </button>
            </form>
          )}
        </aside>
      </div>
    </div>
  )
}
