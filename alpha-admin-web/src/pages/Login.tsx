import { useState, FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../stores/authStore'

export default function Login() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const login = useAuthStore((s) => s.login)
  const navigate = useNavigate()

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login(username, password)
      navigate('/')
    } catch (err: unknown) {
      setError((err as { message?: string })?.message || '로그인에 실패했습니다.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-navy-950 relative overflow-hidden">
      {/* Background gradient orbs — ALPHA-LABEL 빨강 */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute -top-40 -right-40 w-[500px] h-[500px] rounded-full opacity-20 blur-3xl" style={{ background: 'radial-gradient(circle, #FF231F, transparent)' }} />
        <div className="absolute -bottom-40 -left-40 w-[500px] h-[500px] rounded-full opacity-10 blur-3xl" style={{ background: 'radial-gradient(circle, #FF231F, transparent)' }} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="relative w-full max-w-sm p-8 rounded-2xl bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 shadow-2xl backdrop-blur-md"
      >
        {/* Logo / heading — ALPHA-LABEL 이탤릭 α 빨강 */}
        <div className="text-center mb-8">
          <div className="text-6xl italic font-bold text-alpha-red mb-3" style={{ lineHeight: 1 }}>α</div>
          <h1 className="text-lg font-bold text-white tracking-tight">알파시스템 어드민</h1>
          <p className="text-xxs text-slate-500 mt-1 tracking-[6px] uppercase">Admin Console</p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg text-xs bg-loss/10 border border-loss/30 text-loss flex items-center gap-2">
            <span>⚠</span>
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className="block text-xxs text-slate-500 mb-1.5 font-bold tracking-wider uppercase">아이디</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              required
              className="w-full bg-navy-900 border border-navy-700 rounded-lg px-3 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-alpha-red transition-all"
            />
          </div>
          <div>
            <label className="block text-xxs text-slate-500 mb-1.5 font-bold tracking-wider uppercase">비밀번호</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              className="w-full bg-navy-900 border border-navy-700 rounded-lg px-3 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-alpha-red transition-all"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full mt-6 py-2.5 rounded-lg font-bold text-white transition-all disabled:opacity-50 bg-gradient-to-r from-alpha-red to-red-700 hover:from-red-500 hover:to-alpha-red hover:shadow-lg active:scale-[0.98]"
        >
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <span className="animate-spin">⟳</span>
              로그인 중...
            </span>
          ) : (
            '로그인'
          )}
        </button>

        <div className="mt-6 pt-4 border-t border-navy-700 text-center">
          <p className="text-xxs text-slate-600">v2.0.0 · © 2026 Alpha System</p>
        </div>
      </form>
    </div>
  )
}
