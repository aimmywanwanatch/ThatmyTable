import { getTableDimensions, SEAT_DIAMETER } from './seatGeometry'

/** Basic preset: every table holds exactly 1 seat. */
export const PRESET_SEATS_PER_TABLE = 1

/** Basic preset shape: square tables paired side by side. */
export const PRESET_TABLE_SHAPE = 'square' as const

/** Pairs per row: 3 pair-columns. 30 seats fill 3 columns x 5 rows. */
export const PRESET_PAIRS_PER_ROW = 3

/** Upper limit of tables in the basic preset. */
export const PRESET_MAX_TABLES = 500

/**
 * Table count for the basic preset: one table per requested seat,
 * rounded up to an even number so every table has a pair.
 */
export function getPresetTableCount(totalSeats: number): number {
  const seats = Math.max(1, Math.min(PRESET_MAX_TABLES - 1, Math.floor(totalSeats)))
  return seats % 2 === 0 ? seats : seats + 1
}

/** Table centers: each pair sits side by side, pairs and rows are spaced apart. */
export function getPresetPositions(
  tableCount: number,
): Array<{ x: number; y: number }> {
  const count = Math.max(1, Math.min(PRESET_MAX_TABLES, Math.floor(tableCount)))
  const dims = getTableDimensions(PRESET_TABLE_SHAPE, PRESET_SEATS_PER_TABLE)
  const halfW = dims.width / 2 + SEAT_DIAMETER / 2
  const halfH = dims.height / 2 + SEAT_DIAMETER / 2
  const pairGap = 12
  const groupGap = 60
  const pairWidth = 2 * halfW + pairGap
  const pairStride = pairWidth + groupGap
  const rowStride = 2 * halfH + 60

  const positions: Array<{ x: number; y: number }> = []
  const pairCount = Math.ceil(count / 2)

  for (let i = 0; i < pairCount; i += 1) {
    const row = Math.floor(i / PRESET_PAIRS_PER_ROW)
    const column = i % PRESET_PAIRS_PER_ROW
    const x = 60 + halfW + column * pairStride
    const y = 100 + halfH + row * rowStride
    positions.push({ x: Math.round(x), y: Math.round(y) })
    if (i * 2 + 1 < count) {
      positions.push({ x: Math.round(x + pairWidth), y: Math.round(y) })
    }
  }

  return positions
}
