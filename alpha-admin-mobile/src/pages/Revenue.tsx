import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import Header from '../components/Header'
import KpiCard from '../components/KpiCard'
import Chart from '../components/Chart'
import type { RevenueData } from '../api'
import { adminApi, ApiError } from '../api'

export default function Revenue() {
  const navigate = useNavigate()
  const [data, setData] = useState<RevenueData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    loadRevenue()
  }, [])

  async function loadRevenue() {
    setLoading(true)
    setError('')
    try {
      const res = await adminApi.getRevenue()
      setData(res)
    } catch (err) {
      // 가짜 MRR 로 덮지 않는다. 실데이터 실패 시 명시적 에러.
      if (err instanceof ApiError && err.status === 401) {
        navigate('/login', { replace: true })
        return
      }
      setData(null)
      setError(
        err instanceof ApiError
          ? `매출 데이터를 불러오지 못했습니다 (${err.message})`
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
        <Header title="💰 매출 현황" right={<span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">끊김</span>} />
        <div className="p-6 text-center">
          <div className="text-4xl mb-3">⚠️</div>
          <p className="text-sm text-alpha-muted mb-4">{error || '표시할 매출 데이터가 없습니다'}</p>
          <button
            onClick={loadRevenue}
            className="px-4 py-2 rounded-xl bg-alpha-red text-white text-sm font-medium"
          >
            다시 시도
          </button>
        </div>
      </div>
    )
  }

  const barData = data.monthlyRevenue.map((d) => ({
    name: d.month.split('/')[1] + '월',
    value: d.amount / 10000,
  }))

  const pieData = data.gradeBreakdown.map((d) => ({
    name: d.grade,
    value: d.amount,
  }))

  return (
    <div>
      <Header title="💰 매출 현황" right={<span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">연결됨</span>} />
      <div className="p-4 space-y-4">
        <KpiCard
          icon="💰"
          label="월 반복 매출 (MRR)"
          value={`₩${(data.mrr / 10000).toFixed(0)}만`}
        />

        <div className="bg-white rounded-2xl p-4 shadow-sm">
          <h3 className="text-sm font-bold text-alpha-text mb-3">📊 월별 매출 추이 (만원)</h3>
          <Chart type="bar" data={barData} />
        </div>

        <div className="bg-white rounded-2xl p-4 shadow-sm">
          <h3 className="text-sm font-bold text-alpha-text mb-3">🎯 등급별 매출 비율</h3>
          <Chart type="pie" data={pieData} />
          <div className="mt-3 space-y-2">
            {data.gradeBreakdown.map((g) => (
              <div key={g.grade} className="flex items-center justify-between text-sm">
                <span className="text-alpha-muted">{g.grade}</span>
                <div className="flex items-center gap-2">
                  <span className="font-medium">₩{(g.amount / 10000).toFixed(0)}만</span>
                  <span className="text-xs text-alpha-muted">({g.ratio}%)</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
