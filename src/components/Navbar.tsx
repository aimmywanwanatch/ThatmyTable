import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Armchair, LogOut, ShieldCheck, Ticket } from 'lucide-react'
import { useAuth } from '../contexts/useAuth'

export function Navbar() {
  const { user, signOut } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const isAdminRoute = location.pathname.startsWith('/admin')

  const handleSignOut = async () => {
    await signOut()
    navigate('/admin/login')
  }

  return (
    <header className="sticky top-0 z-30 px-3 pt-3 sm:px-6">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 rounded-[28px] border border-white/70 bg-white/60 px-3 py-2.5 shadow-[0_18px_40px_-30px_rgba(69,42,124,0.7)] backdrop-blur-xl sm:px-4">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-slate-900 transition hover:opacity-85"
        >
          <div className="brand-gradient flex h-9 w-9 items-center justify-center rounded-2xl text-white shadow-[0_10px_20px_-12px_rgba(98,54,189,0.9)]">
            <Armchair className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold leading-tight sm:text-base">
              Smart Seat Booking
            </div>
            <div className="text-[11px] text-brand-700/70">
              ระบบจองที่นั่งอัจฉริยะ
            </div>
          </div>
        </Link>

        <nav className="flex items-center gap-1.5 rounded-full bg-white/55 p-1">
          <Link
            to="/"
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-medium transition sm:px-3.5 sm:text-sm ${
              !isAdminRoute
                ? 'bg-white text-brand-700 shadow-[0_8px_18px_-14px_rgba(69,42,124,0.8)]'
                : 'text-slate-600 hover:bg-white/60'
            }`}
          >
            <Ticket className="h-4 w-4 shrink-0" />
            <span>สำหรับผู้เรียน</span>
          </Link>

          <Link
            to={user ? '/admin' : '/admin/login'}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-medium transition sm:px-3.5 sm:text-sm ${
              isAdminRoute
                ? 'bg-white text-brand-700 shadow-[0_8px_18px_-14px_rgba(69,42,124,0.8)]'
                : 'text-slate-600 hover:bg-white/60'
            }`}
          >
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>ผู้ดูแล</span>
          </Link>

          {user && isAdminRoute && (
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-white/70 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-white sm:text-sm"
              title={user.email ?? 'Sign out'}
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">ออกจากระบบ</span>
            </button>
          )}
        </nav>
      </div>
    </header>
  )
}
