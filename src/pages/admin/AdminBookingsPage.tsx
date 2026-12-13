import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  LayoutGrid,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react'
import { requireSupabase } from '../../lib/supabase'
import {
  formatThaiDateTime,
  getEffectiveRoomState,
  getRoomStatusLabel,
  mapRpcErrorMessage,
} from '../../lib/utils'
import type { BookingRow, Room, SeatRow, TableRow } from '../../types/database'

interface EnrichedBooking extends BookingRow {
  table_name: string
  seat_number: number
}

export function AdminBookingsPage() {
  const { roomId } = useParams<{ roomId: string }>()
  const [room, setRoom] = useState<Room | null>(null)
  const [bookings, setBookings] = useState<EnrichedBooking[]>([])
  const [enabledSeatsCount, setEnabledSeatsCount] = useState(0)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'active' | 'cancelled' | 'all'>('active')
  const [loading, setLoading] = useState(true)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadData = useCallback(
    async (showSpinner = true) => {
      if (!roomId) return
      if (showSpinner) setLoading(true)
      setError(null)
      try {
      const sb = requireSupabase()
      const [
        { data: roomRow, error: roomErr },
        { data: tableRows, error: tableErr },
        { data: seatRows, error: seatErr },
        { data: bookingRows, error: bookErr },
      ] = await Promise.all([
        sb.from('rooms').select('*').eq('id', roomId).single(),
        sb.from('tables').select('*').eq('room_id', roomId),
        sb.from('seats').select('*').eq('room_id', roomId),
        sb
          .from('bookings')
          .select(
            'id, room_id, seat_id, student_name, normalized_name, status, created_at, cancelled_at, cancelled_by',
          )
          .eq('room_id', roomId)
          .order('created_at', { ascending: false }),
      ])

      if (roomErr) throw roomErr
      if (tableErr) throw tableErr
      if (seatErr) throw seatErr
      if (bookErr) throw bookErr

      setRoom(roomRow as Room)
      const tableMap = new Map<string, TableRow>(
        ((tableRows ?? []) as TableRow[]).map((t) => [t.id, t]),
      )
      const seatMap = new Map<string, SeatRow>(
        ((seatRows ?? []) as SeatRow[]).map((s) => [s.id, s]),
      )
      setEnabledSeatsCount(
        ((seatRows ?? []) as SeatRow[]).filter((s) => s.is_enabled).length,
      )

      const enriched: EnrichedBooking[] = ((bookingRows ?? []) as BookingRow[]).map(
        (b) => {
          const seat = seatMap.get(b.seat_id)
          const table = seat ? tableMap.get(seat.table_id) : undefined
          return {
            ...b,
            table_name: table?.table_name ?? '—',
            seat_number: seat?.seat_number ?? 0,
          }
        },
      )
      setBookings(enriched)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลการจองได้')
    } finally {
      setLoading(false)
    }
  }, [roomId])

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData(false)
    }, 0)
    return () => window.clearTimeout(id)
  }, [loadData])

  // Refresh live when seat availability changes in this room
  useEffect(() => {
    if (!roomId) return
    const sb = requireSupabase()
    const channel = sb
      .channel(`admin-bookings-${roomId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'public_seat_status',
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          loadData()
        },
      )
      .subscribe()

    return () => {
      sb.removeChannel(channel)
    }
  }, [loadData, roomId])

  const handleAdminCancel = async (booking: EnrichedBooking) => {
    if (
      !window.confirm(
        `ต้องการยกเลิกการจองของ "${booking.student_name}" (${booking.table_name} ที่นั่ง ${booking.seat_number}) ใช่หรือไม่?`,
      )
    ) {
      return
    }

    setCancellingId(booking.id)
    setError(null)
    try {
      const sb = requireSupabase()
      const { data, error: rpcErr } = await sb.rpc('admin_cancel_booking', {
        p_booking_id: booking.id,
      })
      if (rpcErr) throw rpcErr
      const res = data as { ok: boolean; error_code?: string }
      if (!res.ok) {
        setError(mapRpcErrorMessage(res.error_code))
        return
      }
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ยกเลิกการจองไม่สำเร็จ')
    } finally {
      setCancellingId(null)
    }
  }

  const activeCount = useMemo(
    () => bookings.filter((b) => b.status === 'active').length,
    [bookings],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return bookings.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false
      if (!q) return true
      return (
        b.student_name.toLowerCase().includes(q) ||
        b.table_name.toLowerCase().includes(q) ||
        String(b.seat_number).includes(q)
      )
    })
  }, [bookings, search, statusFilter])

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="h-7 w-7 animate-spin text-brand-600" />
        <p className="text-sm">กำลังโหลดรายการจอง...</p>
      </div>
    )
  }

  if (!room) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 text-center">
        <p className="text-sm text-rose-600">{error ?? 'ไม่พบห้องนี้'}</p>
        <Link
          to="/admin"
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>กลับแดชบอร์ด</span>
        </Link>
      </div>
    )
  }

  const badge = getRoomStatusLabel(getEffectiveRoomState(room))
  const remaining = Math.max(0, enabledSeatsCount - activeCount)

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="app-panel mb-5 flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <Link
            to="/admin"
            className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-brand-100 bg-white/85 text-brand-700 transition hover:bg-white"
            title="กลับแดชบอร์ด"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-brand-950">{room.room_name}</h1>
              <span className="rounded-lg bg-brand-100/70 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
                {room.room_code}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.badgeClass}`}
              >
                {badge.th}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              จัดการรายชื่อผู้จอง (Admin Booking Management)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/70 bg-white/85 backdrop-blur-xl px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-brand-50/70 sm:text-sm"
          >
            <RefreshCw className="h-4 w-4" />
            <span>รีเฟรช</span>
          </button>
          <Link
            to={`/admin/rooms/${room.id}/layout`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700 sm:text-sm"
          >
            <LayoutGrid className="h-4 w-4" />
            <span>แก้ไขผังโต๊ะ</span>
          </Link>
        </div>
      </div>

      {/* Capacity summary cards */}
      <div className="mb-5 grid grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-[26px] border border-white/70 bg-white/85 backdrop-blur-xl p-4">
          <div className="text-xs text-slate-500">ที่นั่งที่เปิดใช้งาน</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{enabledSeatsCount}</div>
        </div>
        <div className="brand-gradient rounded-[26px] p-4 text-white shadow-[0_22px_40px_-26px_rgba(98,54,189,0.95)]">
          <div className="text-xs text-white/75">จองแล้ว (Active)</div>
          <div className="mt-1 text-2xl font-bold">{activeCount}</div>
        </div>
        <div className="rounded-[26px] border border-white/70 bg-white/85 backdrop-blur-xl p-4">
          <div className="text-xs text-slate-500">คงเหลือว่าง</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600">{remaining}</div>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 sm:text-sm">
          {error}
        </div>
      )}

      {/* Search & filter */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[26px] border border-white/70 bg-white/85 backdrop-blur-xl p-3.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาชื่อผู้จอง โต๊ะ หรือหมายเลขที่นั่ง..."
            className="soft-input w-full py-2 pl-9 pr-3 text-sm"
          />
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-brand-100/70 p-1 text-xs font-semibold">
          {(['active', 'cancelled', 'all'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setStatusFilter(f)}
              className={`rounded-lg px-3 py-1.5 transition ${
                statusFilter === f
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f === 'active'
                ? 'ใช้งานอยู่'
                : f === 'cancelled'
                  ? 'ยกเลิกแล้ว'
                  : 'ทั้งหมด'}
            </button>
          ))}
        </div>
      </div>

      {/* Bookings Table */}
      <div className="overflow-hidden rounded-[26px] border border-white/70 bg-white/85 backdrop-blur-xl shadow-xs">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            ไม่พบรายการจองที่ตรงกับเงื่อนไข
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-brand-50/70 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">ชื่อผู้จอง (Student Name)</th>
                  <th className="px-4 py-3">โต๊ะ / ที่นั่ง</th>
                  <th className="px-4 py-3">สถานะ</th>
                  <th className="px-4 py-3">เวลาที่จอง</th>
                  <th className="px-4 py-3 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((b) => (
                  <tr key={b.id} className="hover:bg-brand-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {b.student_name}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <span className="font-semibold">{b.table_name}</span> • ที่นั่ง{' '}
                      <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-brand-50 px-1.5 text-xs font-bold text-brand-700">
                        {b.seat_number}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {b.status === 'active' ? (
                        <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          จองสำเร็จ
                        </span>
                      ) : (
                        <div className="space-y-0.5">
                          <span className="inline-flex rounded-full border border-slate-200 bg-brand-100/70 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                            ยกเลิกแล้ว ({b.cancelled_by === 'admin' ? 'Admin' : 'ผู้เรียน'})
                          </span>
                          {b.cancelled_at && (
                            <div className="text-[11px] text-slate-400">
                              {formatThaiDateTime(b.cancelled_at)}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatThaiDateTime(b.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {b.status === 'active' && (
                        <button
                          type="button"
                          disabled={cancellingId === b.id}
                          onClick={() => handleAdminCancel(b)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                        >
                          {cancellingId === b.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          <span>ยกเลิก</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
