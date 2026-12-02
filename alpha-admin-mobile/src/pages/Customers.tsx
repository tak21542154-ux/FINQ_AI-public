import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import Header from '../components/Header'
import SearchBar from '../components/SearchBar'
import CustomerCard from '../components/CustomerCard'
import Modal from '../components/Modal'
import type { Customer } from '../api'
import { adminApi, ApiError } from '../api'

const GRADES = ['전체', '플래티넘', '골드', '실버', '체험']

export default function Customers() {
  const navigate = useNavigate()
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [grade, setGrade] = useState('전체')
  const [selected, setSelected] = useState<Customer | null>(null)

  useEffect(() => {
    loadCustomers()
  }, [search, grade])

  async function loadCustomers() {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      if (search) params.set('search', search)
      if (grade !== '전체') params.set('grade', grade)
      params.set('limit', '50')
      const res = await adminApi.getCustomers(params.toString())
      setCustomers(res.customers)
    } catch (err) {
      // 가짜 명단으로 덮지 않는다. 실패 시 명시적 에러.
      if (err instanceof ApiError && err.status === 401) {
        navigate('/login', { replace: true })
        return
      }
      setCustomers([])
      setError(
        err instanceof ApiError
          ? `고객 목록을 불러오지 못했습니다 (${err.message})`
          : '백엔드 연결에 실패했습니다. 네트워크를 확인하세요.',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <Header
        title="👥 고객 관리"
        right={
          <span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">
            {error ? '끊김' : '연결됨'}
          </span>
        }
      />
      <SearchBar placeholder="고객명, 전화번호 검색" onSearch={setSearch} />

      {/* Grade Filter */}
      <div className="flex gap-2 px-4 pb-2 overflow-x-auto">
        {GRADES.map((g) => (
          <button
            key={g}
            onClick={() => setGrade(g)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
              grade === g
                ? 'bg-alpha-red text-white'
                : 'bg-white text-alpha-muted border border-gray-200'
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {/* Customer List */}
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
              onClick={loadCustomers}
              className="px-4 py-2 rounded-xl bg-alpha-red text-white text-sm font-medium"
            >
              다시 시도
            </button>
          </div>
        ) : customers.length === 0 ? (
          <div className="text-center py-8 text-alpha-muted text-sm">검색 결과가 없습니다</div>
        ) : (
          customers.map((c) => (
            <CustomerCard
              key={c.id}
              customer={c}
              onClick={() => setSelected(c)}
            />
          ))
        )}
      </div>

      {/* Customer Detail Modal */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.name || ''}
      >
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <span className="text-alpha-muted">등급</span>
                <div className="font-medium">{selected.grade}</div>
              </div>
              <div>
                <span className="text-alpha-muted">D-Day</span>
                <div className={`font-medium ${selected.dDay <= 7 ? 'text-red-500' : ''}`}>
                  D-{selected.dDay}
                </div>
              </div>
              <div>
                <span className="text-alpha-muted">연락처</span>
                <div className="font-medium">{selected.phone}</div>
              </div>
              <div>
                <span className="text-alpha-muted">증권사</span>
                <div className="font-medium">{selected.broker}</div>
              </div>
              <div className="col-span-2">
                <span className="text-alpha-muted">만료일</span>
                <div className="font-medium">{selected.expiresAt}</div>
              </div>
            </div>
            <div className="flex gap-2">
              <a
                href={`tel:${selected.phone}`}
                className="flex-1 bg-alpha-red text-white text-center py-3 rounded-xl font-medium"
              >
                📞 전화걸기
              </a>
              <button className="flex-1 bg-gray-100 text-alpha-text py-3 rounded-xl font-medium">
                ✏️ 수정
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
