import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import Header from '../components/Header'
import Modal from '../components/Modal'
import type { Trial } from '../api'
import { adminApi, ApiError } from '../api'

const STATUS_OPTIONS = ['대기', '체험중', '전환완료', '만료']

export default function Trials() {
  const navigate = useNavigate()
  const [trials, setTrials] = useState<Trial[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<Trial | null>(null)

  useEffect(() => {
    loadTrials()
  }, [])

  async function loadTrials() {
    setLoading(true)
    setError('')
    try {
      const res = await adminApi.getTrials()
      setTrials(res.trials)
    } catch (err) {
      // 가짜 신청 명단으로 덮지 않는다. 실패 시 명시적 에러.
      if (err instanceof ApiError && err.status === 401) {
        navigate('/login', { replace: true })
        return
      }
      setTrials([])
      setError(
        err instanceof ApiError
          ? `체험 신청을 불러오지 못했습니다 (${err.message})`
          : '백엔드 연결에 실패했습니다. 네트워크를 확인하세요.',
      )
    } finally {
      setLoading(false)
    }
  }

  function handleStatusChange(trial: Trial, newStatus: string) {
    setTrials((prev) =>
      prev.map((t) => (t.id === trial.id ? { ...t, status: newStatus } : t))
    )
    setSelected(null)
  }

  const statusColor = (status: string) => {
    switch (status) {
      case '대기': return 'bg-yellow-100 text-yellow-700'
      case '체험중': return 'bg-blue-100 text-blue-600'
      case '전환완료': return 'bg-green-100 text-green-600'
      case '만료': return 'bg-red-100 text-red-600'
      default: return 'bg-gray-100 text-gray-600'
    }
  }

  return (
    <div>
      <Header
        title="🎯 체험/상담 신청"
        right={
          <span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">
            {error ? '끊김' : '연결됨'}
          </span>
        }
      />
      <div className="p-4 space-y-3">
        {loading ? (
          <div className="flex justify-center py-8">
            <div className="w-6 h-6 border-2 border-alpha-red border-t-transparent rounded-full animate-spin" />
          </div>
        ) : error ? (
          <div className="text-center py-8">
            <div className="text-3xl mb-2">⚠️</div>
            <p className="text-sm text-alpha-muted mb-4">{error}</p>
            <button
              onClick={loadTrials}
              className="px-4 py-2 rounded-xl bg-alpha-red text-white text-sm font-medium"
            >
              다시 시도
            </button>
          </div>
        ) : trials.length === 0 ? (
          <div className="text-center py-8 text-alpha-muted text-sm">체험/상담 신청이 없습니다</div>
        ) : (
          trials.map((trial) => (
            <div
              key={trial.id}
              onClick={() => setSelected(trial)}
              className="bg-white rounded-xl p-4 shadow-sm active:scale-[0.98] transition-transform cursor-pointer"
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-sm">{trial.name}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full ${statusColor(trial.status)}`}>
                  {trial.status}
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs text-alpha-muted">
                <span>{trial.phone}</span>
                <span>{trial.createdAt}</span>
              </div>
              {trial.memo && (
                <div className="text-xs text-alpha-muted mt-1">💬 {trial.memo}</div>
              )}
            </div>
          ))
        )}
      </div>

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.name || ''}
      >
        {selected && (
          <div className="space-y-4">
            <div className="text-sm space-y-2">
              <div className="flex justify-between">
                <span className="text-alpha-muted">연락처</span>
                <span className="font-medium">{selected.phone}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-alpha-muted">신청일</span>
                <span className="font-medium">{selected.createdAt}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-alpha-muted">상태</span>
                <span className={`font-medium px-2 py-0.5 rounded-full text-xs ${statusColor(selected.status)}`}>
                  {selected.status}
                </span>
              </div>
              {selected.memo && (
                <div>
                  <span className="text-alpha-muted">메모</span>
                  <div className="font-medium mt-1">{selected.memo}</div>
                </div>
              )}
            </div>

            <div>
              <label className="text-sm text-alpha-muted block mb-2">상태 변경</label>
              <div className="grid grid-cols-2 gap-2">
                {STATUS_OPTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => handleStatusChange(selected, s)}
                    className={`py-2 rounded-lg text-sm font-medium ${
                      selected.status === s
                        ? 'bg-alpha-red text-white'
                        : 'bg-gray-100 text-alpha-muted'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <a
              href={`tel:${selected.phone}`}
              className="block w-full bg-alpha-red text-white text-center py-3 rounded-xl font-medium"
            >
              📞 전화 바로걸기
            </a>
          </div>
        )}
      </Modal>
    </div>
  )
}
