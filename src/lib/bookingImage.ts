import type { StudentBookingConfirmation } from '../types/database'
import { formatThaiDateTime } from './utils'

const W = 900
const H = 1200
const SCALE = 2
const FONT = '"Noto Sans Thai", "Inter", sans-serif'
const MONO = 'ui-monospace, "Courier New", monospace'

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

/** Reduce the font size until the text fits the given width (down to 20px). */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startSize: number,
  weight = '700',
): number {
  let size = startSize
  while (size > 20) {
    ctx.font = `${weight} ${size}px ${FONT}`
    if (ctx.measureText(text).width <= maxWidth) break
    size -= 2
  }
  return size
}

function wrapByChar(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = []
  let line = ''
  for (const ch of text) {
    const next = line + ch
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line)
      line = ch
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

/** Draw a shareable booking confirmation image and return it as a PNG blob. */
export async function createBookingImage(
  booking: StudentBookingConfirmation,
): Promise<Blob> {
  if (document.fonts?.ready) {
    try {
      await document.fonts.load(`700 40px "Noto Sans Thai"`)
      await document.fonts.ready
    } catch {
      // Use the fallback font when the web font is unavailable
    }
  }

  const canvas = document.createElement('canvas')
  canvas.width = W * SCALE
  canvas.height = H * SCALE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not supported')
  ctx.scale(SCALE, SCALE)

  // Background and card
  ctx.fillStyle = '#f8eeda'
  ctx.fillRect(0, 0, W, H)

  ctx.fillStyle = '#fffaf1'
  roundRect(ctx, 46, 46, W - 92, H - 92, 30)
  ctx.fill()

  // Header band
  ctx.save()
  roundRect(ctx, 46, 46, W - 92, 210, 30)
  ctx.clip()
  const gradient = ctx.createLinearGradient(46, 46, W - 46, 256)
  gradient.addColorStop(0, '#f47b18')
  gradient.addColorStop(1, '#ffc247')
  ctx.fillStyle = gradient
  ctx.fillRect(46, 46, W - 92, 210)
  ctx.restore()

  ctx.lineWidth = 10
  ctx.strokeStyle = '#4a2b18'
  roundRect(ctx, 46, 46, W - 92, H - 92, 30)
  ctx.stroke()
  roundRect(ctx, 46, 46, W - 92, 210, 30)
  ctx.stroke()

  ctx.textAlign = 'center'
  ctx.fillStyle = '#3f2410'
  ctx.font = `700 48px ${FONT}`
  ctx.fillText('ใบยืนยันการจองที่นั่ง', W / 2, 142)
  ctx.font = `600 24px ${FONT}`
  ctx.fillStyle = 'rgba(63, 36, 16, 0.75)'
  ctx.fillText('ThatmyTable • Smart Seat Booking', W / 2, 192)

  // Seat panel
  const panelX = 96
  const panelW = W - 192
  ctx.fillStyle = '#fff3e0'
  roundRect(ctx, panelX, 300, panelW, 190, 24)
  ctx.fill()
  ctx.lineWidth = 4
  ctx.strokeStyle = '#f0c9a0'
  ctx.stroke()

  ctx.fillStyle = '#8f6a4d'
  ctx.font = `600 24px ${FONT}`
  ctx.fillText('ที่นั่งของคุณ', W / 2, 350)

  const tableSize = fitText(ctx, booking.table_name, panelW - 80, 44)
  ctx.font = `700 ${tableSize}px ${FONT}`
  ctx.fillStyle = '#4a2b18'
  ctx.fillText(booking.table_name, W / 2, 408)

  ctx.font = `800 52px ${FONT}`
  ctx.fillStyle = '#c2410c'
  ctx.fillText(`ที่นั่ง ${booking.seat_number}`, W / 2, 468)

  // Detail rows
  const rows: Array<[string, string]> = [
    ['ห้อง', `${booking.room_name} (${booking.room_code})`],
    ['ชื่อผู้จอง', booking.student_name],
    ['เวลาที่จอง', formatThaiDateTime(booking.created_at)],
    ['สถานะ', booking.status === 'active' ? 'ยืนยันแล้ว' : 'ยกเลิกแล้ว'],
  ]

  let y = 566
  for (const [label, value] of rows) {
    ctx.textAlign = 'left'
    ctx.fillStyle = '#8f6a4d'
    ctx.font = `600 26px ${FONT}`
    ctx.fillText(label, 96, y)

    const valueSize = fitText(ctx, value, 560, 30)
    ctx.font = `700 ${valueSize}px ${FONT}`
    ctx.fillStyle = '#4a2b18'
    ctx.textAlign = 'right'
    ctx.fillText(value, W - 96, y)

    ctx.strokeStyle = 'rgba(74, 43, 24, 0.15)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(96, y + 28)
    ctx.lineTo(W - 96, y + 28)
    ctx.stroke()
    y += 84
  }

  // Cancellation token panel
  if (booking.cancellation_token) {
    const ty = 884
    ctx.fillStyle = '#fff7e6'
    roundRect(ctx, 96, ty, W - 192, 190, 20)
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#f0c9a0'
    ctx.stroke()

    ctx.textAlign = 'left'
    ctx.fillStyle = '#8f6a4d'
    ctx.font = `600 24px ${FONT}`
    ctx.fillText('รหัสสำหรับยกเลิกการจอง', 128, ty + 46)

    ctx.font = `700 26px ${MONO}`
    ctx.fillStyle = '#4a2b18'
    const tokenLines = wrapByChar(ctx, booking.cancellation_token, W - 256)
    tokenLines.slice(0, 2).forEach((line, i) => {
      ctx.fillText(line, 128, ty + 92 + i * 36)
    })

    ctx.font = `400 21px ${FONT}`
    ctx.fillStyle = '#8f6a4d'
    ctx.fillText('เก็บเป็นความลับ ใช้ยกเลิกเฉพาะที่นั่งของคุณ', 128, ty + 166)
  }

  ctx.textAlign = 'center'
  ctx.fillStyle = '#8f6a4d'
  ctx.font = `400 22px ${FONT}`
  ctx.fillText('เก็บภาพนี้ไว้จนกว่าจะเลิกใช้งาน • ห้ามส่งต่อให้ผู้อื่น', W / 2, 1130)

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Cannot create image'))
    }, 'image/png')
  })
}

export function bookingImageFileName(
  booking: StudentBookingConfirmation,
): string {
  return `booking-${booking.room_code}-seat${booking.seat_number}.png`
}
