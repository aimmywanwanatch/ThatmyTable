import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Navbar } from './components/Navbar'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AuthProvider } from './contexts/AuthContext'
import { AdminBookingsPage } from './pages/admin/AdminBookingsPage'
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage'
import { AdminLayoutEditorPage } from './pages/admin/AdminLayoutEditorPage'
import { AdminLoginPage } from './pages/admin/AdminLoginPage'
import { StudentCancelPage } from './pages/student/StudentCancelPage'
import { StudentEntryPage } from './pages/student/StudentEntryPage'
import { StudentRoomPage } from './pages/student/StudentRoomPage'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <div className="relative min-h-screen text-slate-900">
          {/* Soft background glow behind the page content */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
          >
            <div className="absolute -left-24 top-10 h-72 w-72 rounded-full bg-white/50 blur-3xl" />
            <div className="absolute -right-16 top-1/3 h-80 w-80 rounded-full bg-brand-300/40 blur-3xl" />
            <div className="absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-brand-200/40 blur-3xl" />
          </div>
          <Navbar />
          <main>
            <Routes>
              {/* Student routes */}
              <Route path="/" element={<StudentEntryPage />} />
              <Route path="/room/:roomCode" element={<StudentRoomPage />} />
              <Route path="/cancel" element={<StudentCancelPage />} />

              {/* Admin routes */}
              <Route path="/admin/login" element={<AdminLoginPage />} />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute>
                    <AdminDashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/rooms/:roomId/layout"
                element={
                  <ProtectedRoute>
                    <AdminLayoutEditorPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/rooms/:roomId/bookings"
                element={
                  <ProtectedRoute>
                    <AdminBookingsPage />
                  </ProtectedRoute>
                }
              />

              {/* Fallback */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </AuthProvider>
  )
}
