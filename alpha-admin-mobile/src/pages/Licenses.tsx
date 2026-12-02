import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import Header from '../components/Header'
import Modal from '../components/Modal'
import type { License } from '../api'
import { adminApi, ApiError } from '../api'

export default function Licenses() {
  const navigate = useNavigate()
  const [licenses, setLicenses] = useState<License[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<License | null>(null)
  const [extendDays, setExtendDays] = useState('30')

  useEffect(() => {
    loadLicenses()
  }, [])

  async function loadLicenses() {
    setLoading(true)
    setError('')
    try {
      const res = await adminApi.getLicenses()
      setLicenses(res.licenses)
    } catch (err) {
      // 가짜 라이센스로 덮지 않는다. 실패 시 명시적 에러.
      if (err instanceof ApiError && err.status === 401) {
        navigate('/login', { replace: true })
        return
      }
      setLicenses([])
      setError(
        err instanceof ApiError
          ? `라이센스를 불러오지 못했습니다 (${err.message})`
          : '백엔드 연결에 실패했습니다. 네트워크를 확인하세요.',
      )
    } finally {
      setLoading(false)
    }
  }

  async function handleExtend() {
    if (!selected) return
    try {
      await adminApi.updateLicense(selected.id, { extendDays: parseInt(extendDays) })
      setSelected(null)
      loadLicenses()
    } catch (err) {
      alert(err instanceof ApiError ? `연장 처리 실패: ${err.message}` : '연장 처리에 실패했습니다')
    }
  }

  const statusColor = (status: string) => {
    if (status === '활성') return 'bg-green-100 text-green-700'
    if (status === '만료') return 'bg-red-100 text-red-600'
    return 'bg-gray-100 text-gray-600'
  }

  return (
    <div>
      <Header
        title="🔑 라이센스 관리"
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
              onClick={loadLicenses}
              className="px-4 py-2 rounded-xl bg-alpha-red text-white text-sm font-medium"
            >
              다시 시도
            </button>
          </div>
        ) : licenses.length === 0 ? (
          <div className="text-center py-8 text-alpha-muted text-sm">라이센스가 없습니다</div>
        ) : (
          licenses.map((lic) => (
            <div
              key={lic.id}
              onClick={() => setSelected(lic)}
              className="bg-white rounded-xl p-4 shadow-sm active:scale-[0.98] transition-transform cursor-pointer"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-bold text-sm">{lic.customerName}</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-alpha-muted">
                    {lic.grade}
                  </span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${statusColor(lic.status)}`}>
                    {lic.status}
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs text-alpha-muted">
                <span>{lic.startDate} ~ {lic.endDate}</span>
                <span className={`font-medium ${lic.dDay <= 7 ? 'text-red-500' : ''}`}>
                  {lic.dDay > 0 ? `D-${lic.dDay}` : `만료 ${Math.abs(lic.dDay)}일`}
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={`${selected?.customerName} 라이센스`}
      >
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <span className="text-alpha-muted">등급</span>
                <div className="font-medium">{selected.grade}</div>
              </div>
              <div>
                <span className="text-alpha-muted">상태</span>
                <div className="font-medium">{selected.status}</div>
              </div>
              <div>
                <span className="text-alpha-muted">시작일</span>
                <div className="font-medium">{selected.startDate}</div>
              </div>
              <div>
                <span className="text-alpha-muted">만료일</span>
                <div className="font-medium">{selected.endDate}</div>
              </div>
            </div>

            <div>
              <label className="text-sm text-alpha-muted block mb-1">연장 기간</label>
              <div className="flex gap-2">
                {['7', '14', '30', '90'].map((d) => (
                  <button
                    key={d}
                    onClick={() => setExtendDays(d)}
                    className={`flex-1 py-2 rounded-lg text-sm font-medium ${
                      extendDays === d
                        ? 'bg-alpha-red text-white'
                        : 'bg-gray-100 text-alpha-muted'
                    }`}
                  >
                    {d}일
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={handleExtend}
              className="w-full bg-alpha-red text-white py-3 rounded-xl font-medium"
            >
              🔑 {extendDays}일 연장하기
            </button>
          </div>
        )}
      </Modal>
    </div>
  )
}
