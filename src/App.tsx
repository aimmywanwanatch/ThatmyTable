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
        <div className="min-h-screen bg-slate-50 text-slate-900">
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
