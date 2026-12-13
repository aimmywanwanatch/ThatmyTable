import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  Ban,
  Check,
  Lock,
  Maximize2,
  Move,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import {
  FRONT_BOARD_GAP,
  FRONT_BOARD_HEIGHT,
  getLayoutBounds,
  getSeatPositions,
  getTableDimensions,
  SEAT_DIAMETER,
} from '../lib/seatGeometry'
import type { TableShape } from '../types/database'

export interface CanvasSeatItem {
  id: string
  seat_number: number
  is_enabled: boolean
  is_reserved: boolean
}

export interface CanvasTableItem {
  key: string
  table_name: string
  shape: TableShape
  position_x: number
  position_y: number
  rotation: number
  seat_count: number
  seats: CanvasSeatItem[]
}

interface FloorPlanCanvasProps {
  mode: 'editor' | 'student' | 'preview'
  tables: CanvasTableItem[]
  selectedTableKey?: string | null
  selectedSeatId?: string | null
  onSelectTable?: (key: string | null) => void
  onMoveTable?: (key: string, x: number, y: number) => void
  onSelectSeat?: (table: CanvasTableItem, seat: CanvasSeatItem) => void
  minHeightClass?: string
}

export function FloorPlanCanvas({
  mode,
  tables,
  selectedTableKey = null,
  selectedSeatId = null,
  onSelectTable,
  onMoveTable,
  onSelectSeat,
  minHeightClass = 'h-[480px] sm:h-[580px]',
}: FloorPlanCanvasProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const [zoom, setZoom] = useState(1)
  const [dragState, setDragState] = useState<{
    key: string
    startClientX: number
    startClientY: number
    origX: number
    origY: number
  } | null>(null)

  const bounds = useMemo(() => getLayoutBounds(tables), [tables])

  const fitToScreen = useCallback(() => {
    const el = viewportRef.current
    if (!el) return
    const availW = Math.max(280, el.clientWidth - 24)
    const availH = Math.max(240, el.clientHeight - 24)
    const nextZoom = Math.min(1.15, Math.max(0.35, Math.min(availW / bounds.width, availH / bounds.height)))
    setZoom(Math.round(nextZoom * 100) / 100)
  }, [bounds.height, bounds.width])

  // Auto-fit once on initial mount or when entering student/preview mode with tables
  useEffect(() => {
    if (mode !== 'editor' && tables.length > 0) {
      fitToScreen()
    }
  }, [fitToScreen, mode, tables.length])

  const handleTablePointerDown = (
    e: ReactPointerEvent<HTMLDivElement>,
    table: CanvasTableItem,
  ) => {
    if (mode !== 'editor') return
    // Do not start table drag when tapping a seat button inside editor
    if ((e.target as HTMLElement).closest('[data-seat-button="true"]')) return

    e.stopPropagation()
    onSelectTable?.(table.key)
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragState({
      key: table.key,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: table.position_x,
      origY: table.position_y,
    })
  }

  const handleTablePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragState || mode !== 'editor') return
    const dx = (e.clientX - dragState.startClientX) / zoom
    const dy = (e.clientY - dragState.startClientY) / zoom
    const snap = 10
    const nextX = Math.max(60, Math.round((dragState.origX + dx) / snap) * snap)
    const nextY = Math.max(60, Math.round((dragState.origY + dy) / snap) * snap)
    onMoveTable?.(dragState.key, nextX, nextY)
  }

  const handleTablePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragState) return
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    setDragState(null)
  }

  return (
    <div className="relative flex flex-col overflow-hidden rounded-[8px] app-card">
      {/* Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#4a2b18]/18 bg-brand-100/60 px-3 py-2 text-xs">
        <div className="flex items-center gap-2 text-[#6f4a2c]">
          {mode === 'editor' ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-[#5c3a22]">
              <Move className="h-3.5 w-3.5 text-brand-600" />
              ลากโต๊ะเพื่อจัดตำแหน่ง • แตะที่นั่งเพื่อเปิด/ปิดใช้งาน
            </span>
          ) : (
            <span className="font-medium text-[#5c3a22]">
              {mode === 'preview'
                ? 'โหมดแสดงตัวอย่างมุมมองผู้เรียน (Preview)'
                : 'แตะที่นั่งสีเขียว (ว่าง) เพื่อเลือกจอง'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.35, Math.round((z - 0.15) * 100) / 100))}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] app-card text-[#5c3a22] hover:bg-brand-100/70"
            title="ซูมออก (Zoom out)"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="min-w-[46px] text-center font-mono text-xs font-medium text-[#5c3a22]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.6, Math.round((z + 0.15) * 100) / 100))}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] app-card text-[#5c3a22] hover:bg-brand-100/70"
            title="ซูมเข้า (Zoom in)"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={fitToScreen}
            className="inline-flex h-8 items-center gap-1 rounded-[6px] app-card px-2.5 text-xs font-medium text-[#5c3a22] hover:bg-brand-100/70"
            title="พอดีหน้าจอ (Fit to screen)"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">พอดีจอ</span>
          </button>
        </div>
      </div>

      {/* Scrollable & Zoomable Floor Plan */}
      <div
        ref={viewportRef}
        onClick={() => {
          if (mode === 'editor') onSelectTable?.(null)
        }}
        className={`canvas-grid relative w-full overflow-auto ${minHeightClass}`}
      >
        {tables.length === 0 ? (
          <div className="flex h-full min-h-[300px] flex-col items-center justify-center p-6 text-center text-[#8f6a4d]">
            <p className="text-sm font-medium text-[#5c3a22]">
              ยังไม่มีโต๊ะในห้องนี้
            </p>
            <p className="mt-1 text-xs">
              {mode === 'editor'
                ? 'กดปุ่ม "เพิ่มโต๊ะกลม" หรือ "เพิ่มโต๊ะสี่เหลี่ยม" ด้านบนเพื่อเริ่มออกแบบผัง'
                : 'ผู้ดูแลระบบยังไม่ได้จัดวางโต๊ะในห้องนี้'}
            </p>
          </div>
        ) : (
          <div
            style={{
              width: Math.ceil(bounds.width * zoom),
              height: Math.ceil(bounds.height * zoom),
            }}
            className="relative"
          >
            <div
              style={{
                width: bounds.width,
                height: bounds.height,
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
              }}
              className="relative"
            >
              {/* Front-of-room board */}
              <div
                style={{
                  left: bounds.width / 2,
                  top: FRONT_BOARD_GAP,
                  width: Math.max(240, Math.min(640, bounds.width - 96)),
                  height: FRONT_BOARD_HEIGHT,
                  transform: 'translateX(-50%)',
                }}
                className="pointer-events-none absolute flex items-center justify-center rounded-[6px] border-4 border-[#4a2b18] bg-[#33544a] text-[#f5efe0] shadow-[0_4px_0_rgba(74,43,24,0.35)]"
              >
                <span className="text-xs font-bold sm:text-sm">
                  กระดาน (หน้าห้อง)
                </span>
                <span className="absolute right-2 top-1 text-[9px] font-semibold tracking-widest text-[#cdd9cf]">
                  ด้านหน้า
                </span>
              </div>

              {tables.map((table) => {
                const dims = getTableDimensions(table.shape, table.seat_count)
                const seatCoords = getSeatPositions(table.shape, table.seat_count)
                const isSelectedTable = mode === 'editor' && selectedTableKey === table.key
                const reservedCount = table.seats.filter((s) => s.is_reserved).length

                return (
                  <div
                    key={table.key}
                    onPointerDown={(e) => handleTablePointerDown(e, table)}
                    onPointerMove={handleTablePointerMove}
                    onPointerUp={handleTablePointerUp}
                    onPointerCancel={handleTablePointerUp}
                    onClick={(e) => {
                      if (mode === 'editor') {
                        e.stopPropagation()
                        onSelectTable?.(table.key)
                      }
                    }}
                    style={{
                      left: table.position_x - bounds.minX,
                      top: table.position_y - bounds.minY,
                      transform: `translate(-50%, -50%) rotate(${table.rotation}deg)`,
                      touchAction: mode === 'editor' ? 'none' : 'auto',
                    }}
                    className={`absolute select-none ${
                      mode === 'editor' ? 'cursor-grab active:cursor-grabbing' : ''
                    }`}
                  >
                    {/* Table Surface */}
                    <div
                      style={{
                        width: dims.width,
                        height: dims.height,
                      }}
                      className={`relative flex flex-col items-center justify-center border-2 px-2 text-center shadow-sm transition ${
                        table.shape === 'circle' ? 'rounded-full' : 'rounded-[8px]'
                      } ${
                        isSelectedTable
                          ? 'border-brand-600 bg-brand-50/90 ring-4 ring-brand-500/20'
                          : 'border-[#4a2b18] bg-white/95 hover:border-slate-400'
                      }`}
                    >
                      {/* Counter-rotate label slightly? Keeping aligned with table or upright */}
                      <div
                        style={{
                          transform: `rotate(${-table.rotation}deg)`,
                        }}
                        className="pointer-events-none flex flex-col items-center leading-tight"
                      >
                        <span className="max-w-[110px] truncate text-xs font-bold text-[#4a2b18] sm:text-sm">
                          {table.table_name}
                        </span>
                        <span className="mt-0.5 text-[10px] font-medium text-[#8f6a4d]">
                          {reservedCount}/{table.seat_count} จองแล้ว
                        </span>
                      </div>
                    </div>

                    {/* Seats around the table */}
                    {seatCoords.map((pos) => {
                      const seat = table.seats.find(
                        (s) => s.seat_number === pos.seatNumber,
                      ) ?? {
                        id: `${table.key}-seat-${pos.seatNumber}`,
                        seat_number: pos.seatNumber,
                        is_enabled: true,
                        is_reserved: false,
                      }

                      const isSelectedSeat =
                        mode === 'student' && selectedSeatId === seat.id
                      const isAvailable = seat.is_enabled && !seat.is_reserved
                      const canClickSeat =
                        mode === 'editor'
                          ? true
                          : mode === 'student' && isAvailable

                      let seatClasses =
                        'border-emerald-500 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 hover:scale-105'
                      let ariaLabel = `โต๊ะ ${table.table_name} ที่นั่ง ${seat.seat_number} ว่าง`

                      if (!seat.is_enabled) {
                        seatClasses =
                          'seat-disabled-pattern border-[#4a2b18] text-[#8f6a4d] cursor-not-allowed'
                        ariaLabel = `โต๊ะ ${table.table_name} ที่นั่ง ${seat.seat_number} ปิดใช้งาน`
                      } else if (seat.is_reserved) {
                        seatClasses =
                          'border-rose-300 bg-rose-50 text-rose-700 cursor-not-allowed'
                        ariaLabel = `โต๊ะ ${table.table_name} ที่นั่ง ${seat.seat_number} จองแล้ว`
                      } else if (isSelectedSeat) {
                        seatClasses =
                          'border-brand-700 bg-brand-600 text-white ring-4 ring-brand-500/30 scale-110'
                        ariaLabel = `โต๊ะ ${table.table_name} ที่นั่ง ${seat.seat_number} ที่เลือกอยู่`
                      }

                      return (
                        <button
                          key={seat.id}
                          type="button"
                          data-seat-button="true"
                          disabled={!canClickSeat}
                          aria-label={ariaLabel}
                          title={ariaLabel}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (canClickSeat) {
                              onSelectSeat?.(table, seat)
                            }
                          }}
                          style={{
                            width: SEAT_DIAMETER,
                            height: SEAT_DIAMETER,
                            left: dims.width / 2 + pos.x,
                            top: dims.height / 2 + pos.y,
                            transform: `translate(-50%, -50%) rotate(${-table.rotation}deg)`,
                          }}
                          className={`absolute flex flex-col items-center justify-center rounded-full border-2 text-[11px] font-bold shadow-sm transition ${seatClasses}`}
                        >
                          {!seat.is_enabled ? (
                            <Ban className="h-3.5 w-3.5" />
                          ) : seat.is_reserved ? (
                            <span className="flex flex-col items-center leading-none">
                              <Lock className="h-2.5 w-2.5" />
                              <span className="text-[9px]">{seat.seat_number}</span>
                            </span>
                          ) : isSelectedSeat ? (
                            <span className="flex flex-col items-center leading-none">
                              <Check className="h-3 w-3" />
                              <span className="text-[9px]">{seat.seat_number}</span>
                            </span>
                          ) : (
                            <span>{seat.seat_number}</span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
