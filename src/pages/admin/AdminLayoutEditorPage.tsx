import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  Armchair,
  ArrowLeft,
  BookmarkPlus,
  CheckCircle2,
  Circle,
  Eye,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  RectangleHorizontal,
  RotateCcw,
  RotateCw,
  Save,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import {
  FloorPlanCanvas,
  type CanvasSeatItem,
  type CanvasTableItem,
} from '../../components/FloorPlanCanvas'
import { SeatStatusLegend } from '../../components/SeatStatusLegend'
import { requireSupabase } from '../../lib/supabase'
import { mapRpcErrorMessage } from '../../lib/utils'
import type {
  EditableTable,
  Room,
  SeatRow,
  TableRow,
  TableShape,
} from '../../types/database'

interface TablePresetButton {
  key: string
  shape: TableShape
  seats: number
}

/** Common table patterns that admins add most often. */
const COMMON_TABLE_PRESETS: TablePresetButton[] = [
  { key: 'square-1', shape: 'square', seats: 1 },
  { key: 'square-4', shape: 'square', seats: 4 },
  { key: 'rect-4', shape: 'rectangle', seats: 4 },
  { key: 'rect-6', shape: 'rectangle', seats: 6 },
  { key: 'circle-6', shape: 'circle', seats: 6 },
]

const CUSTOM_PRESETS_STORAGE_KEY = 'thatmytable:common-table-presets'

const SHAPE_LABELS: Record<TableShape, string> = {
  square: 'จัตุรัส',
  rectangle: 'ผืนผ้า',
  circle: 'กลม',
}

/** "จัตุรัส 1 ที่นั่ง" — label used on every preset button. */
function presetLabel(preset: { shape: TableShape; seats: number }): string {
  return `${SHAPE_LABELS[preset.shape]} ${preset.seats} ที่นั่ง`
}

/** Load admin-saved presets from this browser; ignore broken data. */
function loadCustomPresets(): TablePresetButton[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const list: TablePresetButton[] = []
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue
      const shape = (item as { shape?: unknown }).shape
      const seats = (item as { seats?: unknown }).seats
      if (shape !== 'square' && shape !== 'rectangle' && shape !== 'circle') continue
      if (typeof seats !== 'number' || !Number.isFinite(seats)) continue
      const count = Math.max(1, Math.min(32, Math.floor(seats)))
      const key = `${shape}-${count}`
      if (COMMON_TABLE_PRESETS.some((p) => p.key === key)) continue
      if (list.some((p) => p.key === key)) continue
      list.push({ key, shape, seats: count })
    }
    return list
  } catch {
    return []
  }
}

function persistCustomPresets(presets: TablePresetButton[]) {
  try {
    localStorage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(presets))
  } catch {
    // Keep the presets for this session when storage is unavailable
  }
}

function ShapeIcon({
  shape,
  className,
}: {
  shape: TableShape
  className?: string
}) {
  if (shape === 'circle') return <Circle className={className} />
  if (shape === 'rectangle') return <RectangleHorizontal className={className} />
  return <Square className={className} />
}

export function AdminLayoutEditorPage() {
  const { roomId } = useParams<{ roomId: string }>()
  const [room, setRoom] = useState<Room | null>(null)
  const [tables, setTables] = useState<EditableTable[]>([])
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [previewMode, setPreviewMode] = useState(false)
  const [dirty, setDirty] = useState(false)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const [savedNotice, setSavedNotice] = useState<string | null>(null)

  const [presetSeats, setPresetSeats] = useState(15)
  const [presetNotice, setPresetNotice] = useState<string | null>(null)
  const [newTableShape, setNewTableShape] = useState<TableShape>('square')
  const [newTableSeats, setNewTableSeats] = useState(1)
  const [customPresets, setCustomPresets] = useState<TablePresetButton[]>(() =>
    loadCustomPresets(),
  )
  const [customPresetNotice, setCustomPresetNotice] = useState<string | null>(null)

  const loadLayout = useCallback(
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
        { data: activeBookings, error: bookErr },
      ] = await Promise.all([
        sb.from('rooms').select('*').eq('id', roomId).single(),
        sb.from('tables').select('*').eq('room_id', roomId).order('created_at'),
        sb.from('seats').select('*').eq('room_id', roomId).order('seat_number'),
        sb
          .from('bookings')
          .select('seat_id')
          .eq('room_id', roomId)
          .eq('status', 'active'),
      ])

      if (roomErr) throw roomErr
      if (tableErr) throw tableErr
      if (seatErr) throw seatErr
      if (bookErr) throw bookErr

      setRoom(roomRow as Room)
      const occupiedSeatIds = new Set((activeBookings ?? []).map((b) => b.seat_id))

      const seatsByTable = new Map<string, SeatRow[]>()
      for (const s of (seatRows ?? []) as SeatRow[]) {
        const list = seatsByTable.get(s.table_id) ?? []
        list.push(s)
        seatsByTable.set(s.table_id, list)
      }

      const loaded: EditableTable[] = ((tableRows ?? []) as TableRow[]).map((t) => {
        const tSeats = seatsByTable.get(t.id) ?? []
        const disabledNums = tSeats
          .filter((s) => !s.is_enabled)
          .map((s) => s.seat_number)
        const occupiedNums = tSeats
          .filter((s) => occupiedSeatIds.has(s.id))
          .map((s) => s.seat_number)
        return {
          id: t.id,
          clientKey: t.id,
          table_name: t.table_name,
          shape: t.shape,
          position_x: Number(t.position_x),
          position_y: Number(t.position_y),
          rotation: Number(t.rotation),
          seat_count: t.seat_count,
          disabled_seat_numbers: disabledNums,
          occupied_seat_numbers: occupiedNums,
        }
      })

      setTables(loaded)
      setSelectedKey((prev) =>
        prev && loaded.some((t) => t.clientKey === prev) ? prev : loaded[0]?.clientKey ?? null,
      )
      setDirty(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถโหลดผังที่นั่งได้')
    } finally {
      setLoading(false)
    }
  }, [roomId])

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadLayout(false)
    }, 0)
    return () => window.clearTimeout(id)
  }, [loadLayout])

  const selectedTable = useMemo(
    () => tables.find((t) => t.clientKey === selectedKey) ?? null,
    [tables, selectedKey],
  )

  const maxOccupiedOnSelected = useMemo(() => {
    if (!selectedTable || selectedTable.occupied_seat_numbers.length === 0) return 0
    return Math.max(...selectedTable.occupied_seat_numbers)
  }, [selectedTable])

  const canvasTables: CanvasTableItem[] = useMemo(() => {
    return tables.map((t) => {
      const seats: CanvasSeatItem[] = []
      for (let i = 1; i <= t.seat_count; i++) {
        seats.push({
          id: `${t.clientKey}-seat-${i}`,
          seat_number: i,
          is_enabled: !t.disabled_seat_numbers.includes(i),
          is_reserved: t.occupied_seat_numbers.includes(i),
        })
      }
      return {
        key: t.clientKey,
        table_name: t.table_name,
        shape: t.shape,
        position_x: t.position_x,
        position_y: t.position_y,
        rotation: t.rotation,
        seat_count: t.seat_count,
        seats,
      }
    })
  }, [tables])

  const addTable = (shape: TableShape, seatCount: number) => {
    setWarning(null)
    setSavedNotice(null)
    const idx = tables.length + 1
    const offset = (tables.length % 5) * 40
    const newTable: EditableTable = {
      clientKey: `new-${crypto.randomUUID()}`,
      table_name: `โต๊ะ ${idx}`,
      shape,
      position_x: 240 + offset,
      position_y: 220 + offset,
      rotation: 0,
      seat_count: Math.max(1, Math.min(32, seatCount)),
      disabled_seat_numbers: [],
      occupied_seat_numbers: [],
    }
    setTables((prev) => [...prev, newTable])
    setSelectedKey(newTable.clientKey)
    setDirty(true)
  }

  /** Save the chosen shape + seat count as a one-click preset button. */
  const handleSaveCommonPreset = () => {
    const shape = newTableShape
    const seats = Math.max(1, Math.min(32, Math.floor(newTableSeats) || 1))
    const key = `${shape}-${seats}`

    if ([...COMMON_TABLE_PRESETS, ...customPresets].some((p) => p.key === key)) {
      setCustomPresetNotice(`ปุ่ม "${presetLabel({ shape, seats })}" มีอยู่แล้ว`)
      return
    }

    const next = [...customPresets, { key, shape, seats }]
    setCustomPresets(next)
    persistCustomPresets(next)
    setCustomPresetNotice(
      `เพิ่มปุ่ม "${presetLabel({ shape, seats })}" แล้ว กดปุ่มนี้เพื่อเพิ่มโต๊ะได้ทันที`,
    )
  }

  const handleRemoveCommonPreset = (key: string) => {
    const next = customPresets.filter((p) => p.key !== key)
    setCustomPresets(next)
    persistCustomPresets(next)
    setCustomPresetNotice(null)
  }

  const updateSelectedTable = (updater: (t: EditableTable) => EditableTable) => {
    if (!selectedKey) return
    setWarning(null)
    setSavedNotice(null)
    setTables((prev) =>
      prev.map((t) => (t.clientKey === selectedKey ? updater(t) : t)),
    )
    setDirty(true)
  }

  const handleMoveTable = (key: string, x: number, y: number) => {
    setSavedNotice(null)
    setTables((prev) =>
      prev.map((t) =>
        t.clientKey === key ? { ...t, position_x: x, position_y: y } : t,
      ),
    )
    setDirty(true)
  }

  const handleToggleSeatEnabled = (table: CanvasTableItem, seat: CanvasSeatItem) => {
    const target = tables.find((t) => t.clientKey === table.key)
    if (!target) return

    if (target.occupied_seat_numbers.includes(seat.seat_number)) {
      setWarning(
        `ไม่สามารถปิดใช้งานที่นั่ง ${seat.seat_number} ของ "${target.table_name}" ได้ เนื่องจากมีผู้จองอยู่ กรุณายกเลิกการจองก่อน`,
      )
      return
    }

    setWarning(null)
    setSavedNotice(null)
    setTables((prev) =>
      prev.map((t) => {
        if (t.clientKey !== table.key) return t
        const exists = t.disabled_seat_numbers.includes(seat.seat_number)
        return {
          ...t,
          disabled_seat_numbers: exists
            ? t.disabled_seat_numbers.filter((n) => n !== seat.seat_number)
            : [...t.disabled_seat_numbers, seat.seat_number],
        }
      }),
    )
    setDirty(true)
  }

  const handleDeleteSelectedTable = () => {
    if (!selectedTable) return
    if (selectedTable.occupied_seat_numbers.length > 0) {
      setWarning(
        `ไม่สามารถลบ "${selectedTable.table_name}" ได้ เพราะมีที่นั่งที่ถูกจองอยู่ (${selectedTable.occupied_seat_numbers.length} ที่นั่ง) กรุณายกเลิกการจองก่อน`,
      )
      return
    }
    setWarning(null)
    setSavedNotice(null)
    setTables((prev) => prev.filter((t) => t.clientKey !== selectedTable.clientKey))
    setSelectedKey(null)
    setDirty(true)
  }

  /** Remove every table from the layout (active bookings block this). */
  const handleClearAllTables = () => {
    if (tables.length === 0) {
      setWarning('ยังไม่มีโต๊ะในผัง จึงไม่มีอะไรต้องล้าง')
      return
    }

    const occupiedCount = tables.reduce(
      (sum, t) => sum + t.occupied_seat_numbers.length,
      0,
    )
    if (occupiedCount > 0) {
      setWarning(
        `ล้างผังทั้งหมดไม่ได้ เพราะมีที่นั่งที่ถูกจองอยู่ ${occupiedCount} ที่นั่ง กรุณายกเลิกการจองก่อน`,
      )
      return
    }

    if (
      !window.confirm(
        `ลบโต๊ะทั้งหมด ${tables.length} โต๊ะออกจากผัง (ยังไม่บันทึกจนกว่าจะกด "บันทึกผัง") ต้องการทำต่อหรือไม่?`,
      )
    ) {
      return
    }

    setWarning(null)
    setSavedNotice(null)
    setPresetNotice(null)
    setTables([])
    setSelectedKey(null)
    setDirty(true)
  }

  const handleSeatCountChange = (nextCount: number) => {
    if (!selectedTable) return
    const clamped = Math.max(1, Math.min(32, nextCount))
    if (clamped < maxOccupiedOnSelected) {
      setWarning(
        `ไม่สามารถลดจำนวนที่นั่งต่ำกว่าหมายเลข ${maxOccupiedOnSelected} ได้ เพราะที่นั่งหมายเลข ${maxOccupiedOnSelected} มีผู้จองอยู่`,
      )
      return
    }
    updateSelectedTable((t) => ({
      ...t,
      seat_count: clamped,
      disabled_seat_numbers: t.disabled_seat_numbers.filter((n) => n <= clamped),
    }))
  }

  const handleAddSeatsByPeople = () => {
    setWarning(null)
    setSavedNotice(null)
    setPresetNotice(null)

    const targetSeats = Math.max(1, Math.min(500, presetSeats || 1))
    const currentCapacity = tables.reduce((sum, t) => sum + t.seat_count, 0)
    if (currentCapacity >= targetSeats) {
      setWarning(
        `ผังปัจจุบันมีความจุ ${currentCapacity} ที่นั่ง มากกว่าหรือเท่ากับจำนวนที่ระบุแล้ว`,
      )
      return
    }

    const startY = tables.length
      ? Math.max(...tables.map((t) => t.position_y)) + 200
      : 160
    const next = [...tables]
    let remaining = targetSeats - currentCapacity
    let slot = 0
    let addedCapacity = 0

    while (remaining > 0) {
      const seatCount = Math.min(4, remaining)
      const column = slot % 5
      const row = Math.floor(slot / 5)
      next.push({
        clientKey: `new-${crypto.randomUUID()}`,
        table_name: `โต๊ะ ${next.length + 1}`,
        shape: 'rectangle',
        position_x: 140 + column * 180,
        position_y: startY + row * 220,
        rotation: 0,
        seat_count: seatCount,
        disabled_seat_numbers: [],
        occupied_seat_numbers: [],
      })
      remaining -= seatCount
      addedCapacity += seatCount
      slot += 1
    }

    setTables(next)
    setSelectedKey(next[next.length - 1]?.clientKey ?? null)
    setDirty(true)
    setPresetNotice(
      `เพิ่มที่นั่งตามจำนวนคนแล้ว ${addedCapacity} ที่นั่ง รวมเป็น ${currentCapacity + addedCapacity} ที่นั่ง (กด "บันทึกผัง" เพื่อยืนยัน)`,
    )
  }

  const handleSaveLayout = async () => {
    if (!roomId) return
    setSaving(true)
    setError(null)
    setWarning(null)
    setSavedNotice(null)

    try {
      const sb = requireSupabase()
      const payload = tables.map((t) => ({
        id: t.id ?? null,
        table_name: t.table_name.trim() || 'โต๊ะ',
        shape: t.shape,
        position_x: t.position_x,
        position_y: t.position_y,
        rotation: t.rotation,
        seat_count: t.seat_count,
        disabled_seat_numbers: t.disabled_seat_numbers,
      }))

      const { data, error: rpcErr } = await sb.rpc('admin_save_room_layout', {
        p_room_id: roomId,
        p_tables: payload,
      })

      if (rpcErr) throw rpcErr
      const result = data as { ok: boolean; error_code?: string } & Record<string, unknown>
      if (!result.ok) {
        setWarning(mapRpcErrorMessage(result.error_code, result))
        return
      }

      await loadLayout()
      setSavedNotice('บันทึกผังที่นั่งเรียบร้อยแล้ว (Layout saved)')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกผังที่นั่งไม่สำเร็จ')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-[#8f6a4d]">
        <Loader2 className="h-7 w-7 animate-spin text-brand-600" />
        <p className="text-sm">กำลังโหลดตัวแก้ไขผังที่นั่ง...</p>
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

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
      {/* Top Bar */}
      <div className="app-panel mb-4 flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <Link
            to="/admin"
            className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border-2 border-[#4a2b18] bg-white shadow-[2px_2px_0_#4a2b18] text-brand-700 transition hover:bg-white"
            title="กลับแดชบอร์ด"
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
              {dirty && (
                <span className="rounded-[6px] bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                  ยังไม่บันทึก
                </span>
              )}
            </div>
            <p className="text-xs text-[#8f6a4d]">
              ตัวแก้ไขผังโต๊ะและที่นั่ง (Layout Editor)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/admin/rooms/${room.id}/bookings`}
            className="inline-flex items-center gap-1.5 rounded-[8px] border-2 border-[#4a2b18] bg-white px-3 py-2 text-xs font-semibold text-[#5c3a22] shadow-[2px_2px_0_#4a2b18] transition hover:bg-brand-50/70 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none sm:text-sm"
          >
            <Users className="h-4 w-4" />
            <span>จัดการผู้จอง</span>
          </Link>

          <button
            type="button"
            onClick={() => setPreviewMode((p) => !p)}
            className={`inline-flex items-center gap-1.5 rounded-[8px] border-2 px-3 py-2 text-xs font-semibold transition sm:text-sm ${
              previewMode
                ? 'border-[#4a2b18] bg-[#ffd24d] text-[#4a2b18] shadow-[2px_2px_0_#4a2b18]'
                : 'border-[#4a2b18] bg-white text-[#5c3a22] shadow-[2px_2px_0_#4a2b18] hover:bg-brand-50/70'
            }`}
          >
            {previewMode ? (
              <>
                <Pencil className="h-4 w-4" />
                <span>กลับไปแก้ไข</span>
              </>
            ) : (
              <>
                <Eye className="h-4 w-4" />
                <span>ดูตัวอย่าง</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleClearAllTables}
            disabled={previewMode || saving}
            className="inline-flex items-center gap-1.5 rounded-[8px] border-2 border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-50 sm:text-sm"
          >
            <Trash2 className="h-4 w-4" />
            <span>ล้างผังทั้งหมด</span>
          </button>

          <button
            type="button"
            onClick={handleSaveLayout}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-[8px] brand-gradient px-4 py-2 text-xs font-bold text-[#3f2410] transition hover:brightness-105 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-60 sm:text-sm"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>บันทึกผัง</span>
          </button>
        </div>
      </div>

      {/* Common table patterns + custom table */}
      <div className="mb-4 rounded-[8px] app-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-950">
              <LayoutGrid className="h-4 w-4 text-brand-600" />
              <span>รูปแบบที่ใช้บ่อย</span>
            </span>
            {[...COMMON_TABLE_PRESETS, ...customPresets].map((p) => {
              const isCustom = customPresets.some((c) => c.key === p.key)
              return (
                <span key={p.key} className="inline-flex items-center">
                  <button
                    type="button"
                    disabled={previewMode}
                    onClick={() => addTable(p.shape, p.seats)}
                    className="inline-flex items-center gap-1.5 rounded-[8px] border-2 border-[#4a2b18] bg-brand-50/70 px-3 py-2 text-xs font-semibold text-[#4a2b18] shadow-[2px_2px_0_#4a2b18] transition hover:bg-brand-100/70 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-50"
                  >
                    <ShapeIcon shape={p.shape} className="h-4 w-4 text-brand-600" />
                    <span>{presetLabel(p)}</span>
                  </button>
                  {isCustom && (
                    <button
                      type="button"
                      disabled={previewMode}
                      onClick={() => handleRemoveCommonPreset(p.key)}
                      title={`ลบปุ่ม "${presetLabel(p)}"`}
                      aria-label={`ลบปุ่ม ${presetLabel(p)}`}
                      className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#4a2b18] bg-white text-[#4a2b18] transition hover:bg-rose-50 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </span>
              )
            })}
          </div>

          <SeatStatusLegend showSelected={false} />
        </div>

        <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-[#4a2b18]/12 pt-3">
          <div>
            <span className="mb-1 block text-xs font-semibold text-[#5c3a22]">
              รูปทรงโต๊ะ
            </span>
            <div className="flex items-center gap-1">
              {(['square', 'rectangle', 'circle'] as TableShape[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={previewMode}
                  title={
                    s === 'square'
                      ? 'สี่เหลี่ยมจัตุรัส'
                      : s === 'rectangle'
                        ? 'สี่เหลี่ยมผืนผ้า'
                        : 'วงกลม'
                  }
                  onClick={() => {
                    setNewTableShape(s)
                    if (s === 'square') setNewTableSeats(1)
                  }}
                  className={`inline-flex h-9 w-10 items-center justify-center rounded-[8px] border-2 transition disabled:opacity-50 ${
                    newTableShape === s
                      ? 'border-brand-600 bg-brand-50 text-brand-700'
                      : 'border-[#4a2b18]/18 bg-white text-[#5c3a22] hover:bg-brand-50/70'
                  }`}
                >
                  <ShapeIcon shape={s} className="h-4 w-4" />
                </button>
              ))}
            </div>
          </div>

          <div className="w-28">
            <label
              htmlFor="new-table-seats"
              className="mb-1 block text-xs font-semibold text-[#5c3a22]"
            >
              ที่นั่งต่อโต๊ะ
            </label>
            <input
              id="new-table-seats"
              type="number"
              min={1}
              max={32}
              value={newTableSeats}
              disabled={previewMode}
              onChange={(e) =>
                setNewTableSeats(
                  Math.max(1, Math.min(32, Number.parseInt(e.target.value, 10) || 1)),
                )
              }
              className="w-full rounded-[8px] border-2 border-[#4a2b18] px-3 py-1.5 text-sm font-semibold outline-none focus:border-brand-500 disabled:opacity-50"
            />
          </div>

          <button
            type="button"
            disabled={previewMode}
            onClick={() => addTable(newTableShape, newTableSeats)}
            className="inline-flex items-center gap-1.5 rounded-[8px] border-2 border-[#4a2b18] brand-gradient px-3 py-2 text-xs font-bold text-[#3f2410] shadow-[2px_2px_0_#4a2b18] transition hover:brightness-105 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>เพิ่มโต๊ะ</span>
          </button>

          <button
            type="button"
            disabled={previewMode}
            onClick={handleSaveCommonPreset}
            title="เพิ่มรูปแบบนี้เป็นปุ่มในรายการรูปแบบที่ใช้บ่อย"
            className="inline-flex items-center gap-1.5 rounded-[8px] border-2 border-[#4a2b18] bg-white px-3 py-2 text-xs font-semibold text-[#4a2b18] shadow-[2px_2px_0_#4a2b18] transition hover:bg-brand-50 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none disabled:opacity-50"
          >
            <BookmarkPlus className="h-4 w-4 text-brand-600" />
            <span>เพิ่มเป็นรูปแบบที่ใช้บ่อย</span>
          </button>
        </div>

        {customPresetNotice && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>{customPresetNotice}</span>
          </p>
        )}
      </div>

      {/* Add seats by people count */}
      <div className="mb-4 rounded-[8px] app-card p-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-full sm:w-44">
            <label
              htmlFor="preset-seats"
              className="mb-1 block text-xs font-semibold text-[#5c3a22]"
            >
              จำนวนที่นั่งรวม (คน)
            </label>
            <input
              id="preset-seats"
              type="number"
              min={1}
              max={120}
              value={presetSeats}
              disabled={previewMode}
              onChange={(e) =>
                setPresetSeats(Math.max(1, Number.parseInt(e.target.value, 10) || 1))
              }
              className="w-full rounded-[8px] border-2 border-[#4a2b18] px-3 py-2 text-sm font-semibold outline-none focus:border-brand-500 disabled:opacity-50"
            />
          </div>

          <button
            type="button"
            disabled={previewMode}
            onClick={handleAddSeatsByPeople}
            className="inline-flex items-center gap-1.5 rounded-[8px] border-2 border-[#4a2b18] bg-white px-3 py-2 text-xs font-semibold text-[#4a2b18] shadow-[2px_2px_0_#4a2b18] transition hover:bg-brand-50 disabled:opacity-50"
          >
            <Armchair className="h-4 w-4 text-brand-600" />
            <span>เพิ่มที่นั่งตามจำนวนคน</span>
          </button>

        </div>

        {presetNotice && (
          <p className="mt-2 flex items-center gap-1.5 rounded-[8px] bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>{presetNotice}</span>
          </p>
        )}
      </div>

      {/* Alerts */}
      {error && (
        <div className="mb-4 rounded-[8px] border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 sm:text-sm">
          {error}
        </div>
      )}
      {warning && (
        <div className="mb-4 flex items-start gap-2.5 rounded-[8px] border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900 sm:text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>{warning}</span>
        </div>
      )}
      {savedNotice && (
        <div className="mb-4 flex items-center gap-2 rounded-[8px] border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 sm:text-sm">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Main Grid: Canvas + Properties Panel */}
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <FloorPlanCanvas
          mode={previewMode ? 'preview' : 'editor'}
          tables={canvasTables}
          selectedTableKey={selectedKey}
          onSelectTable={setSelectedKey}
          onMoveTable={handleMoveTable}
          onSelectSeat={previewMode ? undefined : handleToggleSeatEnabled}
        />

        {/* Table Properties Panel */}
        <aside className="app-panel p-5">
          <h2 className="text-sm font-bold text-brand-950">
            คุณสมบัติโต๊ะ (Table Properties)
          </h2>

          {!selectedTable ? (
            <div className="mt-4 rounded-[8px] bg-brand-50/70 p-4 text-xs leading-relaxed text-[#8f6a4d]">
              คลิกเลือกโต๊ะบนผังเพื่อแก้ไขชื่อ รูปทรง จำนวนที่นั่ง การหมุน หรือลบโต๊ะ
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {selectedTable.occupied_seat_numbers.length > 0 && (
                <div className="rounded-[8px] border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <div className="font-semibold">
                    โต๊ะนี้มีผู้จองอยู่ {selectedTable.occupied_seat_numbers.length} ที่นั่ง
                  </div>
                  <div className="mt-0.5 text-[11px] text-amber-800">
                    คุณสามารถย้ายตำแหน่งหรือหมุนโต๊ะได้ แต่ไม่สามารถลบโต๊ะ หรือลดจำนวนที่นั่งต่ำกว่าหมายเลข{' '}
                    {maxOccupiedOnSelected} ได้
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#5c3a22]">
                  ชื่อโต๊ะ (Table Name)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={selectedTable.table_name}
                  onChange={(e) =>
                    updateSelectedTable((t) => ({
                      ...t,
                      table_name: e.target.value,
                    }))
                  }
                  className="w-full rounded-[8px] border-2 border-[#4a2b18] px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#5c3a22]">
                  รูปทรงโต๊ะ (Shape)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedTable((t) => ({ ...t, shape: 'circle' }))
                    }
                    className={`flex items-center justify-center gap-1.5 rounded-[8px] border py-2 text-xs font-semibold transition ${
                      selectedTable.shape === 'circle'
                        ? 'border-brand-600 bg-brand-50 text-brand-700'
                        : 'border-[#4a2b18]/18 bg-white text-[#5c3a22] hover:bg-brand-50/70'
                    }`}
                  >
                    <Circle className="h-3.5 w-3.5" />
                    <span>โต๊ะกลม</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedTable((t) => ({ ...t, shape: 'rectangle' }))
                    }
                    className={`flex items-center justify-center gap-1.5 rounded-[8px] border py-2 text-xs font-semibold transition ${
                      selectedTable.shape === 'rectangle'
                        ? 'border-brand-600 bg-brand-50 text-brand-700'
                        : 'border-[#4a2b18]/18 bg-white text-[#5c3a22] hover:bg-brand-50/70'
                    }`}
                  >
                    <RectangleHorizontal className="h-3.5 w-3.5" />
                    <span>ผืนผ้า</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedTable((t) => ({ ...t, shape: 'square' }))
                    }
                    className={`flex items-center justify-center gap-1.5 rounded-[8px] border py-2 text-xs font-semibold transition ${
                      selectedTable.shape === 'square'
                        ? 'border-brand-600 bg-brand-50 text-brand-700'
                        : 'border-[#4a2b18]/18 bg-white text-[#5c3a22] hover:bg-brand-50/70'
                    }`}
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>จัตุรัส</span>
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-[#5c3a22]">
                  <span>จำนวนที่นั่ง (Seats)</span>
                  <span className="font-mono text-brand-600">
                    {selectedTable.seat_count} ที่นั่ง
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSeatCountChange(selectedTable.seat_count - 1)}
                    className="h-9 w-9 rounded-[8px] border border-[#4a2b18]/18 bg-brand-50/70 text-sm font-bold hover:bg-brand-100/70"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min={Math.max(1, maxOccupiedOnSelected)}
                    max={32}
                    value={selectedTable.seat_count}
                    onChange={(e) =>
                      handleSeatCountChange(Number.parseInt(e.target.value, 10) || 1)
                    }
                    className="w-full rounded-[8px] border-2 border-[#4a2b18] px-3 py-1.5 text-center text-sm font-semibold outline-none focus:border-brand-500"
                  />
                  <button
                    type="button"
                    onClick={() => handleSeatCountChange(selectedTable.seat_count + 1)}
                    className="h-9 w-9 rounded-[8px] border border-[#4a2b18]/18 bg-brand-50/70 text-sm font-bold hover:bg-brand-100/70"
                  >
                    +
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-[#5c3a22]">
                  <span>การหมุนโต๊ะ (Rotation)</span>
                  <span className="font-mono text-[#6f4a2c]">
                    {selectedTable.rotation}°
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedTable((t) => ({
                        ...t,
                        rotation: (t.rotation - 15 + 360) % 360,
                      }))
                    }
                    className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#4a2b18]/18 bg-brand-50/70 hover:bg-brand-100/70"
                    title="หมุนซ้าย 15°"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={345}
                    step={15}
                    value={selectedTable.rotation}
                    onChange={(e) =>
                      updateSelectedTable((t) => ({
                        ...t,
                        rotation: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-brand-600"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedTable((t) => ({
                        ...t,
                        rotation: (t.rotation + 15) % 360,
                      }))
                    }
                    className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#4a2b18]/18 bg-brand-50/70 hover:bg-brand-100/70"
                    title="หมุนขวา 15°"
                  >
                    <RotateCw className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#6f4a2c]">
                    ตำแหน่ง X
                  </label>
                  <input
                    type="number"
                    step={10}
                    min={60}
                    value={Math.round(selectedTable.position_x)}
                    onChange={(e) =>
                      updateSelectedTable((t) => ({
                        ...t,
                        position_x: Math.max(60, Number(e.target.value) || 60),
                      }))
                    }
                    className="w-full rounded-[8px] border-2 border-[#4a2b18] px-2.5 py-1.5 text-xs outline-none focus:border-brand-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#6f4a2c]">
                    ตำแหน่ง Y
                  </label>
                  <input
                    type="number"
                    step={10}
                    min={60}
                    value={Math.round(selectedTable.position_y)}
                    onChange={(e) =>
                      updateSelectedTable((t) => ({
                        ...t,
                        position_y: Math.max(60, Number(e.target.value) || 60),
                      }))
                    }
                    className="w-full rounded-[8px] border-2 border-[#4a2b18] px-2.5 py-1.5 text-xs outline-none focus:border-brand-500"
                  />
                </div>
              </div>

              <div className="border-t border-[#4a2b18]/12 pt-3">
                <button
                  type="button"
                  onClick={handleDeleteSelectedTable}
                  className="flex w-full items-center justify-center gap-1.5 rounded-[8px] border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>ลบโต๊ะนี้</span>
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
