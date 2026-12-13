import { getTableDimensions, SEAT_DIAMETER } from './seatGeometry'

/** Basic preset: every table holds exactly 1 seat. */
export const PRESET_SEATS_PER_TABLE = 1

/** Basic preset shape: square tables in a simple grid. */
export const PRESET_TABLE_SHAPE = 'square' as const

/** Tables per row before the preset starts a new row. */
export const PRESET_COLUMNS = 3

/** Upper limit of tables in the basic preset. */
export const PRESET_MAX_TABLES = 500

/** Table count for the basic preset: one table per requested seat. */
export function getPresetTableCount(totalSeats: number): number {
  return Math.max(1, Math.min(PRESET_MAX_TABLES, Math.floor(totalSeats)))
}

/** Table centers: a plain grid, no pairing. */
export function getPresetPositions(
  tableCount: number,
): Array<{ x: number; y: number }> {
  const count = Math.max(1, Math.min(PRESET_MAX_TABLES, Math.floor(tableCount)))
  const dims = getTableDimensions(PRESET_TABLE_SHAPE, PRESET_SEATS_PER_TABLE)
  const halfW = dims.width / 2 + SEAT_DIAMETER / 2
  const halfH = dims.height / 2 + SEAT_DIAMETER / 2
  const columnGap = 60
  const rowGap = 60
  const columnStride = 2 * halfW + columnGap
  const rowStride = 2 * halfH + rowGap

  const positions: Array<{ x: number; y: number }> = []
  for (let i = 0; i < count; i += 1) {
    const row = Math.floor(i / PRESET_COLUMNS)
    const column = i % PRESET_COLUMNS
    positions.push({
      x: Math.round(60 + halfW + column * columnStride),
      y: Math.round(100 + halfH + row * rowStride),
    })
  }

  return positions
}
