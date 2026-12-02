import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import Header from '../components/Header'
import KpiCard from '../components/KpiCard'
import Chart from '../components/Chart'
import type { DashboardData, Trial } from '../api'
import { adminApi, ApiError } from '../api'

export default function Dashboard() {
  const navigate = useNavigate()
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    loadDashboard()
  }, [])

  async function loadDashboard() {
    setLoading(true)
    setError('')
    try {
      const res = await adminApi.getDashboard()
      setData(res)
    } catch (err) {
      // 가짜 데이터로 덮지 않는다. 명시적 에러 표시.
      if (err instanceof ApiError && err.status === 401) {
        navigate('/login', { replace: true })
        return
      }
      setData(null)
      setError(
        err instanceof ApiError
          ? `데이터를 불러오지 못했습니다 (${err.message})`
          : '백엔드 연결에 실패했습니다. 네트워크를 확인하세요.',
      )
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-alpha-red border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (error || !data) {
    return (
      <div>
        <Header title="α 알파 어드민" right={<span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">끊김</span>} />
        <div className="p-6 text-center">
          <div className="text-4xl mb-3">⚠️</div>
          <p className="text-sm text-alpha-muted mb-4">{error || '표시할 데이터가 없습니다'}</p>
          <button
            onClick={loadDashboard}
            className="px-4 py-2 rounded-xl bg-alpha-red text-white text-sm font-medium"
          >
            다시 시도
          </button>
        </div>
      </div>
    )
  }

  const chartData = data.signupTrend.map((d) => ({ name: d.date, value: d.count }))

  return (
    <div>
      <Header title="α 알파 어드민" right={<span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">연결됨</span>} />
      <div className="p-4 space-y-4">
        {/* KPI 2x2 */}
        <div className="grid grid-cols-2 gap-3">
          <KpiCard icon="📝" label="오늘 가입" value={data.todaySignups} />
          <KpiCard icon="🎯" label="체험 신청" value={data.trialRequests} />
          <KpiCard
            icon="💰"
            label="이번달 MRR"
            value={`₩${(data.monthlyMrr / 10000).toFixed(0)}만`}
          />
          <KpiCard icon="👥" label="활성 고객" value={data.activeCustomers} />
        </div>

        {/* 7일 가입 추이 */}
        <div className="bg-white rounded-2xl p-4 shadow-sm">
          <h3 className="text-sm font-bold text-alpha-text mb-3">📈 7일 가입 추이</h3>
          <Chart type="line" data={chartData} />
        </div>

        {/* 최근 체험신청 */}
        <div className="bg-white rounded-2xl p-4 shadow-sm">
          <h3 className="text-sm font-bold text-alpha-text mb-3">🎯 최근 체험 신청</h3>
          <div className="space-y-3">
            {data.recentTrials.length === 0 ? (
              <div className="text-center py-4 text-alpha-muted text-sm">최근 체험 신청이 없습니다</div>
            ) : (
              data.recentTrials.slice(0, 5).map((trial: Trial) => (
                <div key={trial.id} className="flex items-center justify-between py-2 border-b border-gray-50 last:border-0">
                  <div>
                    <div className="font-medium text-sm">{trial.name}</div>
                    <div className="text-xs text-alpha-muted">{trial.createdAt}</div>
                  </div>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${
                    trial.status === '대기'
                      ? 'bg-yellow-100 text-yellow-700'
                      : trial.status === '체험중'
                      ? 'bg-blue-100 text-blue-600'
                      : 'bg-green-100 text-green-600'
                  }`}>
                    {trial.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
