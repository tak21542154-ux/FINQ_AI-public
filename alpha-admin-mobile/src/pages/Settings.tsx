import { useNavigate } from 'react-router-dom'
import Header from '../components/Header'
import { logout } from '../auth'

export default function Settings() {
  const navigate = useNavigate()
  return (
    <div>
      <Header title="⚙️ 설정" />
      <div className="p-4 space-y-3">
        <div className="bg-white rounded-xl p-4 shadow-sm">
          <h3 className="font-bold text-sm mb-3">알림 설정</h3>
          <div className="space-y-3">
            <label className="flex items-center justify-between">
              <span className="text-sm">신규 가입 알림</span>
              <input type="checkbox" defaultChecked className="w-5 h-5 accent-alpha-red" />
            </label>
            <label className="flex items-center justify-between">
              <span className="text-sm">체험 신청 알림</span>
              <input type="checkbox" defaultChecked className="w-5 h-5 accent-alpha-red" />
            </label>
            <label className="flex items-center justify-between">
              <span className="text-sm">만료 D-3 알림</span>
              <input type="checkbox" defaultChecked className="w-5 h-5 accent-alpha-red" />
            </label>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 shadow-sm">
          <h3 className="font-bold text-sm mb-3">앱 정보</h3>
          <div className="space-y-2 text-sm text-alpha-muted">
            <div className="flex justify-between">
              <span>버전</span>
              <span>1.0.0</span>
            </div>
            <div className="flex justify-between">
              <span>빌드</span>
              <span>2026.03.28</span>
            </div>
          </div>
        </div>

        <button
          onClick={() => {
            // 토큰/권한 삭제 후 로그인 화면으로
            logout()
            navigate('/login', { replace: true })
          }}
          className="w-full bg-gray-100 text-red-500 py-3 rounded-xl font-medium mt-4"
        >
          로그아웃
        </button>
      </div>
    </div>
  )
}
