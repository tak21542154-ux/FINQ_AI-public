import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { login, clearTokens, ApiError } from '../api'
import { setAdminFlag } from '../auth'

export default function Login() {
  const navigate = useNavigate()
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    if (!id || !pw) { setError('아이디와 비밀번호를 입력하세요'); return }
    setLoading(true)
    setError('')
    try {
      // 백엔드 /api/auth/login 호출 → 토큰 저장
      const res = await login(id, pw)
      // 어드민 권한 확인 (is_admin === true 여야 입장)
      if (!res.user?.is_admin) {
        clearTokens()
        setError('관리자 권한이 없는 계정입니다.')
        return
      }
      setAdminFlag(true)
      navigate('/', { replace: true })
    } catch (err) {
      if (err instanceof ApiError) {
        // 401/403 = 자격 실패, 그 외 = 서버 오류
        setError(
          err.status === 401 || err.status === 403
            ? '아이디 또는 비밀번호가 올바르지 않습니다.'
            : `로그인 실패: ${err.message}`,
        )
      } else {
        // fetch 자체 실패 = 오프라인/백엔드 연결 실패 → 입장 차단
        setError('백엔드 연결에 실패했습니다. 네트워크를 확인하세요.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-dvh bg-alpha-bg flex flex-col items-center justify-center px-6">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="text-5xl mb-2">α</div>
          <h1 className="text-xl font-bold text-alpha-text">알파 어드민</h1>
          <p className="text-sm text-alpha-muted mt-1">관리자 로그인</p>
        </div>

        <form onSubmit={handleLogin} className="space-y-3">
          <input
            type="text"
            value={id}
            onChange={(e) => setId(e.target.value)}
            placeholder="아이디"
            className="w-full px-4 py-3 rounded-xl border text-sm focus:outline-none focus:border-alpha-red"
          />
          <input
            type="password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder="비밀번호"
            className="w-full px-4 py-3 rounded-xl border text-sm focus:outline-none focus:border-alpha-red"
          />
          {error && <p className="text-red-500 text-xs">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className={`w-full py-3 rounded-xl font-medium text-white ${
              loading ? 'bg-gray-300' : 'bg-alpha-red active:bg-red-800'
            }`}
          >
            {loading ? '로그인 중...' : '로그인'}
          </button>
        </form>
      </div>
    </div>
  )
}
