import { Ban, Check, CircleDot, Lock } from 'lucide-react'

interface SeatStatusLegendProps {
  showSelected?: boolean
}

export function SeatStatusLegend({ showSelected = true }: SeatStatusLegendProps) {
  return (
    <div
      className="flex flex-wrap items-center gap-3 text-xs sm:gap-4"
      aria-label="คำอธิบายสถานะที่นั่ง (Seat status legend)"
    >
      <div className="inline-flex items-center gap-1.5 rounded-[6px] border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800">
        <CircleDot className="h-3.5 w-3.5 text-emerald-600" />
        <span>ว่าง (Available)</span>
      </div>

      {showSelected && (
        <div className="inline-flex items-center gap-1.5 rounded-[6px] border border-brand-600 bg-brand-600 px-2.5 py-1 font-medium text-white">
          <Check className="h-3.5 w-3.5" />
          <span>ที่เลือก (Selected)</span>
        </div>
      )}

      <div className="inline-flex items-center gap-1.5 rounded-[6px] border border-rose-200 bg-rose-50 px-2.5 py-1 font-medium text-rose-800">
        <Lock className="h-3.5 w-3.5 text-rose-600" />
        <span>จองแล้ว (Reserved)</span>
      </div>

      <div className="inline-flex items-center gap-1.5 rounded-[6px] border-2 border-[#4a2b18] bg-brand-100/70 px-2.5 py-1 font-medium text-[#6f4a2c]">
        <Ban className="h-3.5 w-3.5 text-[#8f6a4d]" />
        <span>ปิดใช้งาน (Unavailable)</span>
      </div>
    </div>
  )
}
