import { Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import Customers from './pages/Customers'
import Licenses from './pages/Licenses'
import Trials from './pages/Trials'
import Revenue from './pages/Revenue'
import Push from './pages/Push'
import Settings from './pages/Settings'
import Login from './pages/Login'
import { isAuthenticated } from './auth'

// 로그인 우회 차단: 인증(토큰+어드민)되지 않으면 /login 으로.
function RequireAuth({ children }: { children: React.ReactNode }) {
  if (!isAuthenticated()) {
    return <Navigate to="/login" replace />
  }
  return <>{children}</>
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="customers" element={<Customers />} />
        <Route path="licenses" element={<Licenses />} />
        <Route path="trials" element={<Trials />} />
        <Route path="revenue" element={<Revenue />} />
        <Route path="push" element={<Push />} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
