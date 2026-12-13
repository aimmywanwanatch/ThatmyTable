import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Armchair,
  KeyRound,
  MousePointerClick,
  ShieldCheck,
  Sparkles,
  Ticket,
  Users,
} from 'lucide-react'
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
    <div className="mx-auto flex min-h-[calc(100vh-96px)] max-w-6xl flex-col justify-center px-4 py-10 sm:px-6">
      <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:items-stretch">
        {/* Intro panel */}
        <section className="app-hero relative overflow-hidden p-7 sm:p-10">
          <div
            aria-hidden="true"
            className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/70 blur-2xl"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-16 -left-10 h-48 w-48 rounded-full bg-[#ffd24d]/60 blur-3xl"
          />

          <div className="relative">
            <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#4a2b18] bg-white px-3 py-1 text-[11px] font-bold tracking-wide text-brand-700 uppercase shadow-[2px_2px_0_#4a2b18]">
              <Sparkles className="h-3.5 w-3.5" />
              Smart Seat Booking
            </span>

            <h1 className="mt-5 text-3xl leading-tight font-bold text-brand-950 sm:text-4xl">
              เลือกที่นั่งของคุณ
              <br />
              <span className="mt-1 inline-block bg-[#ffd24d] px-2 box-decoration-clone">
                ได้ในไม่กี่วินาที
              </span>
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-brand-900/70">
              กรอกรหัสห้องจากผู้สอน แล้วแตะเลือกที่นั่งว่างบนผังห้อง
              ระบบจะยืนยันที่นั่งของคุณทันที
            </p>

            <div className="mt-7 space-y-3">
              <div className="flex items-center gap-3 rounded-[20px] border-[2.5px] border-[#4a2b18] bg-[#ffd9ea] p-3.5 shadow-[3px_3px_0_#4a2b18]">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] border-2 border-[#4a2b18] bg-white text-[#4a2b18]">
                  <KeyboardIcon />
                </div>
                <div>
                  <div className="text-sm font-semibold text-brand-950">
                    1. กรอกรหัสห้อง
                  </div>
                  <div className="text-[11px] text-brand-900/60">
                    รับรหัสได้จากผู้สอนหรือผู้จัดงาน
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-[20px] border-[2.5px] border-[#4a2b18] bg-[#bfeee3] p-3.5 shadow-[3px_3px_0_#4a2b18]">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] border-2 border-[#4a2b18] bg-white text-[#4a2b18]">
                  <MousePointerClick className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-brand-950">
                    2. แตะที่นั่งสีเขียว
                  </div>
                  <div className="text-[11px] text-brand-900/60">
                    ที่นั่งว่างจะแสดงบนผังห้องแบบเรียลไทม์
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-[20px] border-[2.5px] border-[#4a2b18] bg-[#ffe7a1] p-3.5 shadow-[3px_3px_0_#4a2b18]">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] border-2 border-[#4a2b18] bg-white text-[#4a2b18]">
                  <Ticket className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-brand-950">
                    3. รับรหัสยกเลิกการจอง
                  </div>
                  <div className="text-[11px] text-brand-900/60">
                    เก็บไว้ใช้ยกเลิกที่นั่งของคุณภายหลัง
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Join form panel */}
        <section className="app-panel flex flex-col justify-center p-6 sm:p-9">
          <div className="mb-6 text-center">
            <div className="brand-gradient mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-[22px] text-[#3f2410]">
              <Armchair className="h-7 w-7" />
            </div>
            <h2 className="text-xl font-bold text-brand-950">
              เข้าสู่ห้องจองที่นั่ง (Join Room)
            </h2>
            <p className="mt-1.5 text-sm text-brand-900/60">
              กรอกรหัสห้องที่ได้รับจากผู้สอนหรือผู้จัดงาน
            </p>
          </div>

          {error && (
            <div className="mb-4 rounded-[18px] border border-rose-200 bg-rose-50/90 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleJoin} className="space-y-4">
            <div>
              <label
                htmlFor="room-code-input"
                className="mb-1.5 block text-xs font-semibold tracking-wide text-brand-900/70 uppercase"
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
                className="soft-input w-full px-4 py-4 text-center font-mono text-xl font-bold tracking-[0.18em] text-brand-950 uppercase placeholder:text-base placeholder:font-medium placeholder:tracking-normal placeholder:text-[#a98a70] placeholder:normal-case"
              />
            </div>

            <button
              type="submit"
              className="brand-gradient flex w-full items-center justify-center gap-2 rounded-[20px] px-5 py-3.5 text-sm font-semibold text-[#3f2410] transition hover:brightness-110 active:scale-[0.99]"
            >
              <span>เข้าดูผังที่นั่ง</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 flex flex-col gap-2.5 border-t-2 border-[#4a2b18]/15 pt-5 text-xs sm:flex-row sm:items-center sm:justify-between">
            <Link
              to="/cancel"
              className="inline-flex items-center gap-1.5 font-semibold text-brand-700 hover:underline"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>ตรวจสอบ / ยกเลิกการจอง</span>
            </Link>

            <Link
              to="/admin/login"
              className="inline-flex items-center gap-1.5 font-medium text-[#6f4a2c] hover:text-brand-800"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>สำหรับผู้ดูแลระบบ</span>
            </Link>
          </div>

          <div className="mt-5 flex items-center justify-center gap-4 text-[11px] text-brand-900/50">
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5" /> จองได้หลายคนพร้อมกัน
            </span>
            <span className="h-1 w-1 rounded-full bg-brand-300" />
            <span>อัปเดตสถานะเรียลไทม์</span>
          </div>
        </section>
      </div>
    </div>
  )
}

function KeyboardIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
      aria-hidden="true"
    >
      <rect x="2" y="6" width="20" height="12" rx="3" />
      <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
    </svg>
  )
}
