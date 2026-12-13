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
        <div className="relative min-h-screen text-[#4a2b18]">
          {/* Sticker artwork on the cream backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
          >
            <img
              src="/decor/study.png"
              alt=""
              className="decor-sticker absolute bottom-8 left-2 hidden w-40 -rotate-6 opacity-90 xl:block"
            />
            <img
              src="/decor/sport.png"
              alt=""
              className="decor-sticker absolute top-24 right-2 hidden w-40 rotate-6 opacity-90 xl:block"
            />
            <img
              src="/decor/night.png"
              alt=""
              className="decor-sticker absolute right-8 bottom-6 hidden w-24 rotate-3 opacity-80 lg:block"
            />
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
