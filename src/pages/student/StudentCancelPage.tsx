import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  Search,
  Trash2,
} from 'lucide-react'
import { SupabaseSetupBanner } from '../../components/SupabaseSetupBanner'
import { isSupabaseConfigured, requireSupabase } from '../../lib/supabase'
import {
  clearLocalBookingToken,
  formatThaiDateTime,
  mapRpcErrorMessage,
} from '../../lib/utils'
import type { StudentBookingConfirmation } from '../../types/database'

export function StudentCancelPage() {
  const [searchParams] = useSearchParams()
  const initialToken = searchParams.get('token') ?? ''

  const [token, setToken] = useState(initialToken)
  const [booking, setBooking] = useState<StudentBookingConfirmation | null>(null)
  const [loading, setLoading] = useState(Boolean(initialToken))
  const [cancelling, setCancelling] = useState(false)
  const [confirmStep, setConfirmStep] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cancelledDone, setCancelledDone] = useState(false)

  const lookupBooking = useCallback(
    async (targetToken: string, showSpinner = true) => {
      const clean = targetToken.trim()
      if (!clean) return
      if (showSpinner) setLoading(true)
      setError(null)
      setBooking(null)
      setCancelledDone(false)
      setConfirmStep(false)
      try {
      const sb = requireSupabase()
      const { data, error: rpcErr } = await sb.rpc(
        'get_student_booking_by_token',
        { p_cancellation_token: clean },
      )
      if (rpcErr) throw rpcErr
      const res = data as {
        ok: boolean
        error_code?: string
        booking?: StudentBookingConfirmation
      }
      if (!res.ok || !res.booking) {
        setError(mapRpcErrorMessage(res.error_code))
        return
      }
      setBooking(res.booking)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบรหัสยกเลิกได้',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!initialToken || !isSupabaseConfigured) return
    const id = window.setTimeout(() => {
      void lookupBooking(initialToken, false)
    }, 0)
    return () => window.clearTimeout(id)
  }, [initialToken, lookupBooking])

  if (!isSupabaseConfigured) {
    return (
      <div className="px-4 py-8">
        <SupabaseSetupBanner />
      </div>
    )
  }

  const handleLookup = (e: FormEvent) => {
    e.preventDefault()
    lookupBooking(token)
  }

  const handleConfirmCancel = async () => {
    const clean = token.trim()
    if (!clean) return
    setCancelling(true)
    setError(null)
    try {
      const sb = requireSupabase()
      const { data, error: rpcErr } = await sb.rpc('cancel_student_booking', {
        p_cancellation_token: clean,
      })
      if (rpcErr) throw rpcErr
      const res = data as { ok: boolean; error_code?: string }
      if (!res.ok) {
        setError(mapRpcErrorMessage(res.error_code))
        return
      }
      if (booking?.room_code) {
        clearLocalBookingToken(booking.room_code)
      }
      setCancelledDone(true)
      setConfirmStep(false)
      await lookupBooking(clean)
      setCancelledDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ยกเลิกการจองไม่สำเร็จ')
    } finally {
      setCancelling(false)
    }
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-8 sm:py-12">
      <div className="app-panel p-6 sm:p-8">
        <div className="mb-5">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>กลับหน้าหลัก</span>
          </Link>
          <h1 className="mt-3 text-xl font-bold text-brand-950">
            ตรวจสอบ / ยกเลิกการจองที่นั่ง
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            กรอกรหัสยกเลิกการจอง (Cancellation Token) ที่ได้รับหลังยืนยันการจอง
          </p>
        </div>

        <form onSubmit={handleLookup} className="space-y-3">
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="วางรหัสยกเลิก (Cancellation Token)"
              className="soft-input w-full py-2.5 pl-9 pr-3 font-mono text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="brand-gradient flex w-full items-center justify-center gap-1.5 rounded-[18px] px-4 py-3 text-sm font-semibold text-white shadow-[0_18px_30px_-20px_rgba(98,54,189,0.95)] transition hover:brightness-110 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            <span>ค้นหาข้อมูลการจอง</span>
          </button>
        </form>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        {cancelledDone && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>ยกเลิกการจองสำเร็จแล้ว ที่นั่งถูกคืนสู่สถานะว่างเรียบร้อย</span>
          </div>
        )}

        {booking && (
          <div className="mt-6 space-y-4 border-t border-slate-100 pt-5">
            <div className="space-y-2.5 rounded-[26px] bg-brand-50/70 p-4 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">ห้อง</span>
                <span className="font-semibold text-slate-900">
                  {booking.room_name} ({booking.room_code})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">โต๊ะ / ที่นั่ง</span>
                <span className="font-bold text-brand-700">
                  {booking.table_name} • ที่นั่ง {booking.seat_number}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">ผู้จอง</span>
                <span className="font-semibold text-slate-900">
                  {booking.student_name}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">สถานะ</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    booking.status === 'active'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {booking.status === 'active' ? 'จองสำเร็จ (Active)' : 'ยกเลิกแล้ว'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">เวลาจอง</span>
                <span className="text-slate-700">
                  {formatThaiDateTime(booking.created_at)}
                </span>
              </div>
            </div>

            {booking.status === 'active' ? (
              !confirmStep ? (
                <button
                  type="button"
                  onClick={() => setConfirmStep(true)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>ขอยกเลิกการจองนี้</span>
                </button>
              ) : (
                <div className="rounded-[26px] border border-rose-200 bg-rose-50 p-4">
                  <p className="text-xs font-semibold text-rose-900">
                    ยืนยันการยกเลิกที่นั่ง {booking.table_name} ที่นั่ง {booking.seat_number} ใช่หรือไม่?
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={handleConfirmCancel}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      {cancelling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      <span>ยืนยันยกเลิก</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmStep(false)}
                      className="rounded-xl border border-white/70 bg-white/85 backdrop-blur-xl px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-brand-50/70"
                    >
                      ยกเลิกคำสั่ง
                    </button>
                  </div>
                </div>
              )
            ) : (
              <Link
                to={`/room/${encodeURIComponent(booking.room_code)}`}
                className="brand-gradient flex w-full items-center justify-center gap-1.5 rounded-[18px] px-4 py-3 text-sm font-semibold text-white shadow-[0_18px_30px_-20px_rgba(98,54,189,0.95)] transition hover:brightness-110"
              >
                <span>กลับไปยังห้อง {booking.room_code}</span>
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
