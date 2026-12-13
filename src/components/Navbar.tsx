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
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-slate-900 transition hover:opacity-85"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Armchair className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold leading-tight sm:text-base">
              Smart Seat Booking
            </div>
            <div className="text-[11px] text-slate-500">
              ระบบจองที่นั่งอัจฉริยะ
            </div>
          </div>
        </Link>

        <nav className="flex items-center gap-2">
          <Link
            to="/"
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:px-3 sm:text-sm ${
              !isAdminRoute
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Ticket className="h-4 w-4 shrink-0" />
            <span>สำหรับผู้เรียน</span>
          </Link>

          <Link
            to={user ? '/admin' : '/admin/login'}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:px-3 sm:text-sm ${
              isAdminRoute
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>ผู้ดูแล</span>
          </Link>

          {user && isAdminRoute && (
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:text-sm"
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
