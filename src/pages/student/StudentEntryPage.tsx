import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, KeyRound, ShieldCheck, Ticket } from 'lucide-react'
import { isSupabaseConfigured } from '../../lib/supabase'
import { SupabaseSetupBanner } from '../../components/SupabaseSetupBanner'

export function StudentEntryPage() {
  const [roomCode, setRoomCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()

  if (!isSupabaseConfigured) {
    return (
      <div className="px-4 py-8">
        <SupabaseSetupBanner />
      </div>
    )
  }

  const handleJoin = (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const normalized = roomCode.trim().toUpperCase().replace(/\s+/g, '')
    if (normalized.length < 3) {
      setError('กรุณากรอกรหัสห้องให้ถูกต้อง (อย่างน้อย 3 ตัวอักษร)')
      return
    }
    navigate(`/room/${encodeURIComponent(normalized)}`)
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-72px)] max-w-xl flex-col justify-center px-4 py-10">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Ticket className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            เข้าสู่ห้องจองที่นั่ง (Join Room)
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            กรอกรหัสห้องที่ได้รับจากผู้สอนหรือผู้จัดงานเพื่อเลือกที่นั่งของคุณ
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleJoin} className="space-y-4">
          <div>
            <label
              htmlFor="room-code-input"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              รหัสห้อง (Room Code)
            </label>
            <input
              id="room-code-input"
              type="text"
              required
              autoFocus
              maxLength={24}
              value={roomCode}
              onChange={(e) =>
                setRoomCode(e.target.value.toUpperCase().replace(/\s+/g, ''))
              }
              placeholder="เช่น ABC123"
              className="w-full rounded-2xl border border-slate-300 bg-slate-50/50 px-4 py-3.5 text-center font-mono text-xl font-bold tracking-[0.2em] text-slate-900 uppercase outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/15"
            />
          </div>

          <button
            type="submit"
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <span>เข้าดูผังที่นั่ง</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="mt-6 flex flex-col gap-2.5 border-t border-slate-100 pt-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <Link
            to="/cancel"
            className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 hover:underline"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>ตรวจสอบ / ยกเลิกการจองด้วยรหัสยกเลิก</span>
          </Link>

          <Link
            to="/admin/login"
            className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-900"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>สำหรับผู้ดูแลระบบ</span>
          </Link>
        </div>
      </div>
    </div>
  )
}
