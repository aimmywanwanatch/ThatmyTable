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
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 rounded-[24px] border-[3px] border-[#4a2b18] bg-[#fffaf1] px-3 py-2 shadow-[5px_5px_0_#4a2b18] sm:px-4">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-[#4a2b18] transition hover:opacity-85"
        >
          <div className="brand-gradient flex h-9 w-9 items-center justify-center rounded-[14px] text-[#4a2b18]">
            <Armchair className="h-5 w-5" strokeWidth={2.5} />
          </div>
          <div>
            <div className="font-['Kanit'] text-sm leading-tight font-bold sm:text-base">
              Smart Seat Booking
            </div>
            <div className="text-[11px] font-medium text-[#8f6a4d]">
              ระบบจองที่นั่งอัจฉริยะ
            </div>
          </div>
        </Link>

        <nav className="flex items-center gap-1.5 rounded-full border-2 border-[#4a2b18]/15 bg-[#fff2d6] p-1">
          <Link
            to="/"
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-bold whitespace-nowrap transition sm:px-3.5 sm:text-sm ${
              !isAdminRoute
                ? 'border-2 border-[#4a2b18] bg-[#ffd24d] text-[#4a2b18] shadow-[2px_2px_0_#4a2b18]'
                : 'border-2 border-transparent text-[#8f6a4d] hover:bg-white/70'
            }`}
          >
            <Ticket className="h-4 w-4 shrink-0" />
            <span>สำหรับผู้เรียน</span>
          </Link>

          <Link
            to={user ? '/admin' : '/admin/login'}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-bold whitespace-nowrap transition sm:px-3.5 sm:text-sm ${
              isAdminRoute
                ? 'border-2 border-[#4a2b18] bg-[#ffd24d] text-[#4a2b18] shadow-[2px_2px_0_#4a2b18]'
                : 'border-2 border-transparent text-[#8f6a4d] hover:bg-white/70'
            }`}
          >
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>ผู้ดูแล</span>
          </Link>

          {user && isAdminRoute && (
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#4a2b18] bg-white px-2.5 py-1.5 text-xs font-bold text-[#4a2b18] shadow-[2px_2px_0_#4a2b18] transition active:translate-x-[1px] active:translate-y-[1px] active:shadow-none sm:text-sm"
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
