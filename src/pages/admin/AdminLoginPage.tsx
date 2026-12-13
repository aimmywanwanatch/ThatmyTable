import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, KeyRound, Loader2, Mail, ShieldCheck, UserPlus } from 'lucide-react'
import { useAuth } from '../../contexts/useAuth'
import { isSupabaseConfigured } from '../../lib/supabase'
import { SupabaseSetupBanner } from '../../components/SupabaseSetupBanner'

export function AdminLoginPage() {
  const { user, loading, signIn, signUp } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const redirectTo =
    (location.state as { from?: string } | null)?.from ?? '/admin'

  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  if (!isSupabaseConfigured) {
    return (
      <div className="px-4 py-8">
        <SupabaseSetupBanner />
      </div>
    )
  }

  if (!loading && user) {
    return <Navigate to={redirectTo} replace />
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setNotice(null)

    const trimmedEmail = email.trim()
    if (!trimmedEmail || !password) {
      setError('กรุณากรอกอีเมลและรหัสผ่านให้ครบถ้วน')
      return
    }
    if (mode === 'signup' && password.length < 6) {
      setError('รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร')
      return
    }

    setSubmitting(true)
    if (mode === 'login') {
      const res = await signIn(trimmedEmail, password)
      setSubmitting(false)
      if (res.error) {
        setError(`เข้าสู่ระบบไม่สำเร็จ: ${res.error}`)
        return
      }
      navigate(redirectTo, { replace: true })
    } else {
      const res = await signUp(trimmedEmail, password)
      setSubmitting(false)
      if (res.error) {
        setError(`สร้างบัญชีไม่สำเร็จ: ${res.error}`)
        return
      }
      if (res.needsConfirmation) {
        setNotice(
          'สร้างบัญชีเรียบร้อยแล้ว กรุณาตรวจสอบอีเมลเพื่อยืนยันบัญชีก่อนเข้าสู่ระบบ',
        )
        setMode('login')
      } else {
        navigate(redirectTo, { replace: true })
      }
    }
  }

  return (
    <div className="relative mx-auto flex min-h-[calc(100vh-72px)] max-w-md flex-col justify-center px-4 py-10">
      <div className="app-panel p-6 sm:p-8">
        <div className="mb-6 text-center">
          <div className="brand-gradient mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-[10px] text-[#3f2410]">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-bold text-brand-950">
            {mode === 'login'
              ? 'เข้าสู่ระบบผู้ดูแล (Admin Login)'
              : 'สมัครบัญชีผู้ดูแล (Admin Sign Up)'}
          </h1>
          <p className="mt-1 text-sm text-[#8f6a4d]">
            สำหรับผู้สอนและผู้จัดกิจกรรมเพื่อสร้างห้องและจัดการผังที่นั่ง
          </p>
        </div>

        <div className="mb-5 grid grid-cols-2 rounded-[8px] bg-brand-100/70 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setMode('login')
              setError(null)
            }}
            className={`rounded-[6px] py-2 transition ${
              mode === 'login'
                ? 'bg-white text-[#4a2b18] shadow-sm'
                : 'text-[#6f4a2c] hover:text-[#4a2b18]'
            }`}
          >
            เข้าสู่ระบบ
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup')
              setError(null)
            }}
            className={`rounded-[6px] py-2 transition ${
              mode === 'signup'
                ? 'bg-white text-[#4a2b18] shadow-sm'
                : 'text-[#6f4a2c] hover:text-[#4a2b18]'
            }`}
          >
            สร้างบัญชีใหม่
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-[8px] border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        {notice && (
          <div className="mb-4 rounded-[8px] border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
            {notice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="admin-email"
              className="mb-1.5 block text-xs font-semibold text-[#5c3a22]"
            >
              อีเมล (Email)
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a98a70]" />
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teacher@school.ac.th"
                className="soft-input w-full py-2.5 pl-9 pr-3 text-sm text-[#4a2b18]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="mb-1.5 block text-xs font-semibold text-[#5c3a22]"
            >
              รหัสผ่าน (Password)
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a98a70]" />
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="soft-input w-full py-2.5 pl-9 pr-11 text-sm text-[#4a2b18]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                aria-pressed={showPassword}
                title={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-[6px] text-[#8f6a4d] transition hover:bg-brand-100/70 hover:text-[#4a2b18]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="brand-gradient flex w-full items-center justify-center gap-2 rounded-[8px] px-4 py-3 text-sm font-semibold text-[#3f2410] transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : mode === 'signup' ? (
              <UserPlus className="h-4 w-4" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            <span>
              {mode === 'login' ? 'เข้าสู่ระบบ' : 'สร้างบัญชีผู้ดูแล'}
            </span>
          </button>
        </form>
      </div>
    </div>
  )
}
