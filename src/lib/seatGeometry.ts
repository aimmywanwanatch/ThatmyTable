import type { TableShape } from '../types/database'

export interface TableDimensions {
  width: number
  height: number
  /** Half-width/height including surrounding seats, used for bounds & zoom-to-fit */
  outerRadius: number
}

export interface SeatPosition {
  seatNumber: number
  /** Local X coordinate relative to the table center (before table rotation) */
  x: number
  /** Local Y coordinate relative to the table center (before table rotation) */
  y: number
}

export const CANVAS_DEFAULT_WIDTH = 1100
export const CANVAS_DEFAULT_HEIGHT = 720
export const SEAT_DIAMETER = 34

/** Dotted canvas grid cell size in px (see .canvas-grid in index.css). */
export const CANVAS_GRID_SIZE = 20

/** Front-of-room board (กระดานหน้าห้อง) drawn above every table. */
export const FRONT_BOARD_HEIGHT = 54
export const FRONT_BOARD_GAP = 24

/**
 * Compute consistent visual dimensions for a table based on its shape and seat count.
 */
export function getTableDimensions(
  shape: TableShape,
  seatCount: number,
): TableDimensions {
  const clamped = Math.max(1, Math.min(32, seatCount))

  if (shape === 'circle') {
    const diameter = Math.max(88, Math.min(200, 72 + clamped * 9))
    return {
      width: diameter,
      height: diameter,
      outerRadius: diameter / 2 + 34,
    }
  }

  if (shape === 'square') {
    // Square table: 4 x 4 grid cells (20px per cell = 80px) for 1 seat,
    // snapped to the grid and grows with the seat count.
    const raw = 68 + clamped * 12
    const snapped = Math.round(raw / CANVAS_GRID_SIZE) * CANVAS_GRID_SIZE
    const size = Math.max(4 * CANVAS_GRID_SIZE, Math.min(240, snapped))
    const halfDiag = Math.hypot(size / 2 + 32, size / 2 + 32)
    return {
      width: size,
      height: size,
      outerRadius: halfDiag,
    }
  }

  // Rectangle table: seats distributed across top & bottom (plus ends when >= 6)
  const longSideSeats = clamped <= 4 ? Math.ceil(clamped / 2) : Math.ceil((clamped - 2) / 2)
  const width = Math.max(116, Math.min(380, longSideSeats * 46 + 26))
  const height = clamped >= 6 ? 86 : 74
  const halfDiag = Math.hypot(width / 2 + 32, height / 2 + 32)
  return {
    width,
    height,
    outerRadius: halfDiag,
  }
}

/**
 * Deterministically compute local seat positions around a table center.
 * Seat numbers always start at 1 and stay stable when moving or rotating the table.
 */
export function getSeatPositions(
  shape: TableShape,
  seatCount: number,
): SeatPosition[] {
  const count = Math.max(1, Math.min(32, seatCount))
  const dims = getTableDimensions(shape, count)
  const seats: SeatPosition[] = []

  if (shape === 'circle') {
    const orbitRadius = dims.width / 2 + 24
    for (let i = 0; i < count; i++) {
      // Start at top (-90 deg) and go clockwise
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count
      seats.push({
        seatNumber: i + 1,
        x: Math.round(Math.cos(angle) * orbitRadius * 10) / 10,
        y: Math.round(Math.sin(angle) * orbitRadius * 10) / 10,
      })
    }
    return seats
  }

  // Rectangle distribution:
  // For 1-5 seats: split across top and bottom edges.
  // For >= 6 seats: 1 on left, 1 on right, remaining split evenly top and bottom.
  const offsetTopBottom = dims.height / 2 + 24
  const offsetLeftRight = dims.width / 2 + 24

  if (count === 1) {
    // Single seat sits above the table, as in the reference layout
    return [{ seatNumber: 1, x: 0, y: -offsetTopBottom }]
  }

  if (count < 6) {
    const topCount = Math.ceil(count / 2)
    const bottomCount = count - topCount
    let num = 1

    for (let i = 0; i < topCount; i++) {
      const span = dims.width - 28
      const x =
        topCount === 1
          ? 0
          : -span / 2 + (i * span) / (topCount - 1)
      seats.push({ seatNumber: num++, x: Math.round(x * 10) / 10, y: -offsetTopBottom })
    }

    for (let i = 0; i < bottomCount; i++) {
      const span = dims.width - 28
      const x =
        bottomCount === 1
          ? 0
          : span / 2 - (i * span) / (bottomCount - 1)
      seats.push({ seatNumber: num++, x: Math.round(x * 10) / 10, y: offsetTopBottom })
    }
    return seats
  }

  // >= 6 seats: top, right, bottom, left clockwise
  const remaining = count - 2
  const topCount = Math.ceil(remaining / 2)
  const bottomCount = remaining - topCount
  let num = 1

  const topSpan = dims.width - 26
  for (let i = 0; i < topCount; i++) {
    const x =
      topCount === 1
        ? 0
        : -topSpan / 2 + (i * topSpan) / (topCount - 1)
    seats.push({ seatNumber: num++, x: Math.round(x * 10) / 10, y: -offsetTopBottom })
  }

  // Right end
  seats.push({ seatNumber: num++, x: offsetLeftRight, y: 0 })

  // Bottom (right to left)
  const bottomSpan = dims.width - 26
  for (let i = 0; i < bottomCount; i++) {
    const x =
      bottomCount === 1
        ? 0
        : bottomSpan / 2 - (i * bottomSpan) / (bottomCount - 1)
    seats.push({ seatNumber: num++, x: Math.round(x * 10) / 10, y: offsetTopBottom })
  }

  // Left end
  seats.push({ seatNumber: num++, x: -offsetLeftRight, y: 0 })

  return seats
}

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
  width: number
  height: number
}

export function getLayoutBounds(
  tables: Array<{
    shape: TableShape
    seat_count: number
    position_x: number
    position_y: number
  }>,
): Bounds {
  if (tables.length === 0) {
    return {
      minX: 0,
      minY: 0,
      maxX: CANVAS_DEFAULT_WIDTH,
      maxY: CANVAS_DEFAULT_HEIGHT,
      width: CANVAS_DEFAULT_WIDTH,
      height: CANVAS_DEFAULT_HEIGHT,
    }
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const t of tables) {
    const { outerRadius } = getTableDimensions(t.shape, t.seat_count)
    minX = Math.min(minX, t.position_x - outerRadius)
    minY = Math.min(minY, t.position_y - outerRadius)
    maxX = Math.max(maxX, t.position_x + outerRadius)
    maxY = Math.max(maxY, t.position_y + outerRadius)
  }

  const padding = 48
  // Reserve vertical space above the tables for the front-of-room board
  const frontBoardSpace = FRONT_BOARD_HEIGHT + FRONT_BOARD_GAP * 2
  const finalMinX = Math.min(0, Math.floor(minX - padding))
  const finalMinY = Math.min(0, Math.floor(minY - padding)) - frontBoardSpace
  const finalMaxX = Math.max(CANVAS_DEFAULT_WIDTH, Math.ceil(maxX + padding))
  const finalMaxY = Math.max(CANVAS_DEFAULT_HEIGHT, Math.ceil(maxY + padding))

  return {
    minX: finalMinX,
    minY: finalMinY,
    maxX: finalMaxX,
    maxY: finalMaxY,
    width: finalMaxX - finalMinX,
    height: finalMaxY - finalMinY,
  }
}
