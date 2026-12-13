import { describe, expect, it } from 'vitest'
import {
  getLayoutBounds,
  getSeatPositions,
  getTableDimensions,
} from '../seatGeometry'
import {
  cleanStudentName,
  generateRoomCode,
  getEffectiveRoomState,
  normalizeStudentName,
} from '../utils'

describe('seatGeometry', () => {
  it('generates exact seat numbers 1..N for circle tables', () => {
    const seats = getSeatPositions('circle', 8)
    expect(seats).toHaveLength(8)
    expect(seats.map((s) => s.seatNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('generates exact seat numbers 1..N for rectangle tables across sizes', () => {
    for (const count of [1, 2, 4, 6, 10]) {
      const seats = getSeatPositions('rectangle', count)
      expect(seats).toHaveLength(count)
      expect(seats.map((s) => s.seatNumber)).toEqual(
        Array.from({ length: count }, (_, i) => i + 1),
      )
    }
  })

  it('computes positive dimensions and layout bounds', () => {
    const dims = getTableDimensions('rectangle', 6)
    expect(dims.width).toBeGreaterThan(0)
    expect(dims.height).toBeGreaterThan(0)

    const bounds = getLayoutBounds([
      { shape: 'circle', seat_count: 6, position_x: 300, position_y: 250 },
      { shape: 'rectangle', seat_count: 8, position_x: 1500, position_y: 900 },
    ])
    expect(bounds.width).toBeGreaterThan(1400)
    expect(bounds.height).toBeGreaterThan(800)
  })
})

describe('utils', () => {
  it('normalizes names consistently without merging distinct people', () => {
    expect(cleanStudentName('  Somchai   Jaidee  ')).toBe('Somchai Jaidee')
    expect(normalizeStudentName('  Somchai   Jaidee  ')).toBe('somchai jaidee')
    expect(normalizeStudentName('สมชาย   ใจดี')).toBe('สมชาย ใจดี')
    expect(normalizeStudentName('Somchai Jaidee')).not.toBe(
      normalizeStudentName('Somchai J.'),
    )
  })

  it('evaluates scheduled open and closed states accurately', () => {
    const now = Date.parse('2026-12-12T10:00:00Z')
    expect(
      getEffectiveRoomState(
        { status: 'draft', opens_at: null, closes_at: null },
        now,
      ),
    ).toBe('draft')

    expect(
      getEffectiveRoomState(
        {
          status: 'open',
          opens_at: '2026-12-12T11:00:00Z',
          closes_at: null,
        },
        now,
      ),
    ).toBe('not_yet_open')

    expect(
      getEffectiveRoomState(
        {
          status: 'open',
          opens_at: '2026-12-12T09:00:00Z',
          closes_at: '2026-12-12T10:00:00Z',
        },
        now,
      ),
    ).toBe('closed')

    expect(
      getEffectiveRoomState(
        {
          status: 'open',
          opens_at: '2026-12-12T09:00:00Z',
          closes_at: '2026-12-12T12:00:00Z',
        },
        now,
      ),
    ).toBe('open')
  })

  it('generates uppercase alphanumeric room codes without ambiguous chars', () => {
    const code = generateRoomCode(6)
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/)
  })
})
