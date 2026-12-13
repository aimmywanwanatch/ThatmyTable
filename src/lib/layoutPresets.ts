import { getTableDimensions, SEAT_DIAMETER } from './seatGeometry'

/** A common room preset: 3 rows x 5 columns of rectangular tables, placed in pairs. */
export const PRESET_TABLE_COUNT = 15

/** Seats per table so the preset holds at least the requested number of seats. */
export function getPresetSeatsPerTable(totalSeats: number): number {
  return Math.max(1, Math.min(8, Math.ceil(totalSeats / PRESET_TABLE_COUNT)))
}

/** 15 table centers: pairs sit close together, pairs and rows are spaced apart. */
export function getPresetPositions(
  seatsPerTable: number,
): Array<{ x: number; y: number }> {
  const dims = getTableDimensions('rectangle', seatsPerTable)
  const halfW = dims.width / 2 + SEAT_DIAMETER / 2
  const halfH = dims.height / 2 + SEAT_DIAMETER / 2
  const pairPitch = 2 * halfW + 12
  const groupGap = 2 * halfW + 60

  const xs: number[] = []
  let x = 60 + halfW
  xs.push(x, x + pairPitch)
  x += pairPitch + groupGap
  xs.push(x, x + pairPitch)
  x += pairPitch + groupGap
  xs.push(x)

  const positions: Array<{ x: number; y: number }> = []
  for (let row = 0; row < 3; row += 1) {
    const y = 100 + halfH + row * (2 * halfH + 60)
    for (const colX of xs) {
      positions.push({ x: Math.round(colX), y: Math.round(y) })
    }
  }
  return positions
}
