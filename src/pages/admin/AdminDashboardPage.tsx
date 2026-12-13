import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarClock,
  Check,
  Copy,
  DoorClosed,
  DoorOpen,
  LayoutGrid,
  Loader2,
  Plus,
  RefreshCw,
  Settings2,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { useAuth } from '../../contexts/useAuth'
import { requireSupabase } from '../../lib/supabase'
import {
  formatThaiDateTime,
  generateRoomCode,
  getEffectiveRoomState,
  getRoomStatusLabel,
  isoToLocalDateTimeInput,
  localDateTimeInputToIso,
} from '../../lib/utils'
import type { Room, RoomStatus } from '../../types/database'

interface RoomStats {
  totalSeats: number
  enabledSeats: number
  activeBookings: number
}

interface RoomFormState {
  id?: string
  room_name: string
  room_code: string
  status: RoomStatus
  opens_at: string
  closes_at: string
}

const emptyForm = (): RoomFormState => ({
  room_name: '',
  room_code: generateRoomCode(6),
  status: 'draft',
  opens_at: '',
  closes_at: '',
})

export function AdminDashboardPage() {
  const { user } = useAuth()
  const [rooms, setRooms] = useState<Room[]>([])
  const [statsByRoom, setStatsByRoom] = useState<Record<string, RoomStats>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState<RoomFormState>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const loadRooms = useCallback(
    async (showSpinner = true) => {
      if (!user) return
      if (showSpinner) setLoading(true)
      setError(null)
      try {
      const sb = requireSupabase()
      const { data: roomRows, error: roomErr } = await sb
        .from('rooms')
        .select('*')
        .order('created_at', { ascending: false })

      if (roomErr) throw roomErr
      const typedRooms = (roomRows ?? []) as Room[]
      setRooms(typedRooms)

      if (typedRooms.length > 0) {
        const roomIds = typedRooms.map((r) => r.id)
        const [{ data: seatRows, error: seatErr }, { data: bookingRows, error: bookErr }] =
          await Promise.all([
            sb.from('seats').select('room_id, is_enabled').in('room_id', roomIds),
            sb
              .from('bookings')
              .select('room_id')
              .in('room_id', roomIds)
              .eq('status', 'active'),
          ])

        if (seatErr) throw seatErr
        if (bookErr) throw bookErr

        const nextStats: Record<string, RoomStats> = {}
        for (const r of typedRooms) {
          nextStats[r.id] = { totalSeats: 0, enabledSeats: 0, activeBookings: 0 }
        }
        for (const s of seatRows ?? []) {
          const st = nextStats[s.room_id]
          if (!st) continue
          st.totalSeats += 1
          if (s.is_enabled) st.enabledSeats += 1
        }
        for (const b of bookingRows ?? []) {
          const st = nextStats[b.room_id]
          if (st) st.activeBookings += 1
        }
        setStatsByRoom(nextStats)
      } else {
        setStatsByRoom({})
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลห้องได้')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadRooms(false)
    }, 0)
    return () => window.clearTimeout(id)
  }, [loadRooms])

  const openCreateModal = () => {
    setForm(emptyForm())
    setFormError(null)
    setModalOpen(true)
  }

  const openEditModal = (room: Room) => {
    setForm({
      id: room.id,
      room_name: room.room_name,
      room_code: room.room_code,
      status: room.status,
      opens_at: isoToLocalDateTimeInput(room.opens_at),
      closes_at: isoToLocalDateTimeInput(room.closes_at),
    })
    setFormError(null)
    setModalOpen(true)
  }

  const handleSaveRoom = async (e: FormEvent) => {
    e.preventDefault()
    if (!user) return
    setFormError(null)

    const roomName = form.room_name.trim()
    const roomCode = form.room_code.trim().toUpperCase().replace(/\s+/g, '')
    if (!roomName) {
      setFormError('กรุณากรอกชื่อห้อง')
      return
    }
    if (roomCode.length < 3 || roomCode.length > 24 || !/^[A-Z0-9_-]+$/.test(roomCode)) {
      setFormError('รหัสห้องต้องเป็นตัวอักษรภาษาอังกฤษ/ตัวเลข 3–24 ตัวอักษร')
      return
    }

    const opensAtIso = localDateTimeInputToIso(form.opens_at)
    const closesAtIso = localDateTimeInputToIso(form.closes_at)
    if (opensAtIso && closesAtIso && new Date(closesAtIso) <= new Date(opensAtIso)) {
      setFormError('เวลาปิดจองต้องอยู่หลังเวลาเปิดจอง')
      return
    }

    setSaving(true)
    try {
      const sb = requireSupabase()
      if (form.id) {
        const { error: updErr } = await sb
          .from('rooms')
          .update({
            room_name: roomName,
            room_code: roomCode,
            status: form.status,
            opens_at: opensAtIso,
            closes_at: closesAtIso,
          })
          .eq('id', form.id)
        if (updErr) throw updErr
      } else {
        const { error: insErr } = await sb.from('rooms').insert({
          admin_id: user.id,
          room_name: roomName,
          room_code: roomCode,
          status: form.status,
          opens_at: opensAtIso,
          closes_at: closesAtIso,
        })
        if (insErr) throw insErr
      }

      setModalOpen(false)
      await loadRooms()
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: string }).message)
          : 'บันทึกห้องไม่สำเร็จ'
      if (msg.toLowerCase().includes('duplicate') || msg.toLowerCase().includes('unique')) {
        setFormError('รหัสห้องนี้ถูกใช้งานแล้ว กรุณาใช้รหัสอื่น')
      } else {
        setFormError(msg)
      }
    } finally {
      setSaving(false)
    }
  }

  const handleToggleStatus = async (room: Room, nextStatus: RoomStatus) => {
    try {
      const sb = requireSupabase()
      const { error: updErr } = await sb
        .from('rooms')
        .update({ status: nextStatus })
        .eq('id', room.id)
      if (updErr) throw updErr
      await loadRooms()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เปลี่ยนสถานะห้องไม่สำเร็จ')
    }
  }

  const handleDeleteRoom = async (room: Room) => {
    const activeCount = statsByRoom[room.id]?.activeBookings ?? 0
    const warnMsg =
      activeCount > 0
        ? `ห้อง "${room.room_name}" มีการจองที่ยังใช้งานอยู่ ${activeCount} รายการ การลบห้องจะลบผังที่นั่งและประวัติการจองทั้งหมดถาวร ต้องการลบหรือไม่?`
        : `ต้องการลบห้อง "${room.room_name}" (${room.room_code}) ใช่หรือไม่?`
    if (!window.confirm(warnMsg)) return

    try {
      const sb = requireSupabase()
      const { error: delErr } = await sb.from('rooms').delete().eq('id', room.id)
      if (delErr) throw delErr
      await loadRooms()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบห้องไม่สำเร็จ')
    }
  }

  const handleCopyCode = async (room: Room) => {
    const shareUrl = `${window.location.origin}/room/${room.room_code}`
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopiedId(room.id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      // Fallback: copy code only
      await navigator.clipboard?.writeText(room.room_code).catch(() => {})
      setCopiedId(room.id)
      setTimeout(() => setCopiedId(null), 2000)
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="app-panel mb-6 flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
        <div>
          <h1 className="text-2xl font-bold text-brand-950">
            แดชบอร์ดผู้ดูแลระบบ (Admin Dashboard)
          </h1>
          <p className="mt-1 text-sm text-brand-900/60">
            สร้างห้อง จัดวางผังโต๊ะ กำหนดเวลาเปิด-ปิด และติดตามการจองที่นั่ง
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadRooms(true)}
            className="inline-flex items-center gap-1.5 rounded-[8px] border-2 border-[#4a2b18] bg-white px-3.5 py-2.5 text-sm font-bold text-[#4a2b18] shadow-[3px_3px_0_#4a2b18] transition hover:bg-brand-50 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>รีเฟรช</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-[8px] brand-gradient px-4 py-2.5 text-sm font-bold text-[#3f2410] transition hover:brightness-105 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
          >
            <Plus className="h-4 w-4" />
            <span>สร้างห้องใหม่</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-5 rounded-[8px] border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex min-h-[300px] flex-col items-center justify-center gap-3 text-[#8f6a4d]">
          <Loader2 className="h-7 w-7 animate-spin text-brand-600" />
          <p className="text-sm">กำลังโหลดรายการห้อง...</p>
        </div>
      ) : rooms.length === 0 ? (
        <div className="rounded-[8px] border-2 border-dashed border-[#4a2b18]/40 bg-white p-10 text-center">
          <LayoutGrid className="mx-auto h-10 w-10 text-[#a98a70]" />
          <h2 className="mt-3 text-lg font-semibold text-[#4a2b18]">
            ยังไม่มีห้องจองที่นั่ง
          </h2>
          <p className="mt-1 text-sm text-[#8f6a4d]">
            เริ่มต้นด้วยการสร้างห้องแรกของคุณ แล้วออกแบบผังโต๊ะและที่นั่งได้ทันที
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-5 inline-flex items-center gap-2 rounded-[8px] brand-gradient px-4 py-2.5 text-sm font-bold text-[#3f2410] hover:brightness-105 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
          >
            <Plus className="h-4 w-4" />
            <span>สร้างห้องแรก</span>
          </button>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {rooms.map((room) => {
            const stats = statsByRoom[room.id] ?? {
              totalSeats: 0,
              enabledSeats: 0,
              activeBookings: 0,
            }
            const remaining = Math.max(0, stats.enabledSeats - stats.activeBookings)
            const effectiveState = getEffectiveRoomState(room)
            const badge = getRoomStatusLabel(effectiveState)

            return (
              <div
                key={room.id}
                className="app-card flex flex-col justify-between p-5 transition duration-150 hover:-translate-y-1"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-bold text-brand-950">
                        {room.room_name}
                      </h2>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center rounded-[6px] bg-brand-100/70 px-2.5 py-0.5 font-mono text-xs font-bold tracking-wider text-[#4a2b18]">
                          {room.room_code}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(room)}
                          className="inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-xs font-medium text-brand-600 hover:bg-brand-50"
                          title="คัดลอกลิงก์สำหรับผู้เรียน"
                        >
                          {copiedId === room.id ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              <span>คัดลอกลิงก์แล้ว</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>คัดลอกลิงก์</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center rounded-[6px] border px-2.5 py-0.5 text-xs font-semibold ${badge.badgeClass}`}
                    >
                      {badge.th}
                    </span>
                  </div>

                  {/* Capacity summary */}
                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-[8px] bg-brand-50/70 p-3 text-center">
                    <div>
                      <div className="text-[11px] text-[#8f6a4d]">ความจุที่นั่ง</div>
                      <div className="text-base font-bold text-[#4a2b18]">
                        {stats.enabledSeats}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#8f6a4d]">จองแล้ว</div>
                      <div className="text-base font-bold text-brand-600">
                        {stats.activeBookings}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#8f6a4d]">คงเหลือ</div>
                      <div className="text-base font-bold text-emerald-600">
                        {remaining}
                      </div>
                    </div>
                  </div>

                  {/* Schedule details */}
                  {(room.opens_at || room.closes_at) && (
                    <div className="mt-3 space-y-1 rounded-[8px] border border-[#4a2b18]/12 bg-brand-50/70 px-3 py-2 text-xs text-[#6f4a2c]">
                      <div className="flex items-center gap-1.5 font-medium text-[#5c3a22]">
                        <CalendarClock className="h-3.5 w-3.5 text-brand-500" />
                        <span>กำหนดเวลาอัตโนมัติ</span>
                      </div>
                      {room.opens_at && (
                        <div>เปิดจอง: {formatThaiDateTime(room.opens_at)}</div>
                      )}
                      {room.closes_at && (
                        <div>ปิดจอง: {formatThaiDateTime(room.closes_at)}</div>
                      )}
                    </div>
                  )}
                </div>

                {/* Room Actions */}
                <div className="mt-5 space-y-2 border-t border-[#4a2b18]/12 pt-4">
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to={`/admin/rooms/${room.id}/layout`}
                      className="inline-flex items-center justify-center gap-1.5 rounded-[8px] bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700 transition hover:bg-brand-100"
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      <span>ออกแบบผังโต๊ะ</span>
                    </Link>
                    <Link
                      to={`/admin/rooms/${room.id}/bookings`}
                      className="inline-flex items-center justify-center gap-1.5 rounded-[8px] bg-brand-100/70 px-3 py-2 text-xs font-semibold text-[#5c3a22] transition hover:bg-brand-200/60"
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>รายชื่อผู้จอง</span>
                    </Link>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {room.status !== 'open' ? (
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(room, 'open')}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        <DoorOpen className="h-3.5 w-3.5" />
                        <span>{room.status === 'closed' ? 'เปิดรับจองอีกครั้ง' : 'เปิดให้จอง'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(room, 'closed')}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <DoorClosed className="h-3.5 w-3.5" />
                        <span>ปิดรับจองทันที</span>
                      </button>
                    )}

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(room)}
                        className="inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1.5 text-xs font-medium text-[#6f4a2c] hover:bg-brand-100/70"
                        title="ตั้งค่าห้องและเวลาเปิด-ปิด"
                      >
                        <Settings2 className="h-3.5 w-3.5" />
                        <span>ตั้งค่า</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRoom(room)}
                        className="inline-flex items-center gap-1 rounded-[6px] px-2 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                        title="ลบห้อง"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Create / Edit Room Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2b1608]/45 p-4 backdrop-blur-xs">
          <div className="app-panel max-h-[90vh] w-full max-w-lg overflow-y-auto p-4 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#4a2b18]">
                {form.id ? 'ตั้งค่าห้อง (Edit Room)' : 'สร้างห้องใหม่ (Create Room)'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-[6px] p-1.5 text-[#a98a70] hover:bg-brand-100/70 hover:text-[#6f4a2c]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 rounded-[8px] border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveRoom} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#5c3a22]">
                  ชื่อห้อง / กิจกรรม (Room Name) *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={form.room_name}
                  onChange={(e) => setForm({ ...form, room_name: e.target.value })}
                  placeholder="เช่น ห้องเรียน CS101 หรือ งานปฐมนิเทศ"
                  className="w-full rounded-[8px] border-2 border-[#4a2b18] px-3 py-2 text-sm outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#5c3a22]">
                  รหัสห้อง (Room Code) *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    maxLength={24}
                    min-w-0
                    value={form.room_code}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        room_code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
                      })
                    }
                    className="w-full rounded-[8px] border-2 border-[#4a2b18] px-3 py-2 font-mono text-sm font-bold tracking-wider uppercase outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, room_code: generateRoomCode(6) })}
                    className="shrink-0 rounded-[8px] border-2 border-[#4a2b18] bg-brand-50/70 px-3 py-2 text-xs font-semibold text-[#5c3a22] hover:bg-brand-100/70"
                  >
                    สุ่มใหม่
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#5c3a22]">
                  สถานะการจอง (Booking Status)
                </label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as RoomStatus })}
                  className="w-full rounded-[8px] border-2 border-[#4a2b18] bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                >
                  <option value="draft">แบบร่าง (Draft — ยังไม่เปิดให้เข้า)</option>
                  <option value="open">เปิดจอง (Open)</option>
                  <option value="closed">ปิดจอง (Closed — คงข้อมูลจองเดิมไว้)</option>
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-semibold text-[#5c3a22]">
                    เวลาเปิดอัตโนมัติ (ไม่บังคับ)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.opens_at}
                    onChange={(e) => setForm({ ...form, opens_at: e.target.value })}
                    className="block w-full min-w-0 max-w-full rounded-[8px] border-2 border-[#4a2b18] px-2 py-2 text-xs outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                  />
                </div>
                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-semibold text-[#5c3a22]">
                    เวลาปิดอัตโนมัติ (ไม่บังคับ)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.closes_at}
                    onChange={(e) => setForm({ ...form, closes_at: e.target.value })}
                    className="block w-full min-w-0 max-w-full rounded-[8px] border-2 border-[#4a2b18] px-2 py-2 text-xs outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-[8px] border-2 border-[#4a2b18] px-4 py-2 text-sm font-semibold text-[#5c3a22] hover:bg-brand-50/70"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-[8px] brand-gradient px-4 py-2 text-sm font-bold text-[#3f2410] hover:brightness-105 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{form.id ? 'บันทึกการตั้งค่า' : 'สร้างห้อง'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
