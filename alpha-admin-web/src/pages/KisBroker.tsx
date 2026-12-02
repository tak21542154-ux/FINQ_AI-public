/**
 * KIS Broker — 한국투자증권 KIS REST API 검증 + 테스트 (v9.4)
 *
 * 어드민이 환경변수 등록 후 즉시 확인 가능:
 *   - 키 등록 상태 (mock vs live)
 *   - 토큰 발급 + 잔고 조회 (실 API 호출)
 *   - 모의계좌 1주 매수 시뮬
 *
 * ⚠ 실거래는 ScheduledStrategy 사용자 사전 동의 경로만 허용 (자본시장법 §6)
 */
import { useEffect, useState } from 'react'
import { get, post } from '../lib/api'

interface KisStatus {
  configured: boolean
  env: {
    KIS_APP_KEY: boolean
    KIS_APP_SECRET: boolean
    KIS_ACCOUNT_NO: boolean
    KIS_USE_MOCK: string
  }
  mode: string
  note: string
}

interface KisTestResult {
  connected: boolean
  mode: string
  balance: {
    total_asset: number
    available_cash: number
    stock_value: number
    total_pnl: number
  }
  note: string
}

interface OrderResult {
  success: boolean
  order_no: string
  filled_qty: number
  message: string
  note: string
}

export default function KisBroker() {
  const [status, setStatus] = useState<KisStatus | null>(null)
  const [testResult, setTestResult] = useState<KisTestResult | null>(null)
  const [orderResult, setOrderResult] = useState<OrderResult | null>(null)
  const [testing, setTesting] = useState(false)
  const [ordering, setOrdering] = useState(false)
  const [error, setError] = useState('')

  const [orderCode, setOrderCode] = useState('005930')
  const [orderQty, setOrderQty] = useState(1)

  const loadStatus = async () => {
    setError('')
    try {
      const r = await get<KisStatus>('/api/admin/brokers/kis/status')
      setStatus(r)
    } catch (e: any) {
      setError(e.message || '상태 로드 실패')
    }
  }

  useEffect(() => { loadStatus() }, [])

  const runTest = async () => {
    setTesting(true)
    setError('')
    setTestResult(null)
    try {
      const r = await post<KisTestResult>('/api/admin/brokers/kis/test', null)
      setTestResult(r)
    } catch (e: any) {
      setError(e.message || '연결 테스트 실패')
    } finally {
      setTesting(false)
    }
  }

  const runOrderTest = async () => {
    if (!confirm(`모의계좌에서 ${orderCode} ${orderQty}주 매수 시뮬레이션을 실행할까요?`)) return
    setOrdering(true)
    setError('')
    setOrderResult(null)
    try {
      const r = await post<OrderResult>(
        `/api/admin/brokers/kis/test-order?code=${orderCode}&qty=${orderQty}`,
        null,
      )
      setOrderResult(r)
    } catch (e: any) {
      setError(e.message || '주문 테스트 실패')
    } finally {
      setOrdering(false)
    }
  }

  const isLive = status?.env.KIS_USE_MOCK?.toLowerCase() === 'false'

  return (
    <div className="p-6 space-y-6 text-text-primary">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">🔌 한국투자증권 KIS API</h1>
        <button onClick={loadStatus} className="px-3 py-1.5 text-sm bg-surface hover:bg-gray-700 rounded">
          🔄 새로고침
        </button>
      </div>

      {error && <div className="p-3 bg-red-900/40 text-red-300 rounded">⚠ {error}</div>}

      {/* 상태 카드 */}
      {status && (
        <div className={`p-5 rounded ${status.configured ? 'bg-surface border-l-4 border-green-500' : 'bg-surface border-l-4 border-yellow-500'}`}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold">환경 상태</h2>
            <span className={`px-3 py-1 text-xs font-semibold rounded ${
              isLive ? 'bg-red-700 text-white' : 'bg-blue-700 text-white'
            }`}>
              {status.mode}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-3 text-sm">
            <EnvCell label="APP Key" set={status.env.KIS_APP_KEY} />
            <EnvCell label="APP Secret" set={status.env.KIS_APP_SECRET} />
            <EnvCell label="계좌번호" set={status.env.KIS_ACCOUNT_NO} />
            <EnvCell label="모드" value={status.env.KIS_USE_MOCK} />
          </div>
          <p className="text-xs text-text-muted mt-3 italic">{status.note}</p>

          {isLive && (
            <div className="mt-3 p-3 bg-red-900/40 text-red-300 rounded text-xs">
              ⚠️ <b>실전 모드 활성</b> — 모든 매매는 실 계좌에 영향. 모의계좌 매수 시뮬레이션은 자동 차단됩니다.
              실거래는 ScheduledStrategy 동의 경로만 허용.
            </div>
          )}
        </div>
      )}

      {/* 연결 테스트 */}
      <div className="p-5 bg-surface rounded">
        <h2 className="text-lg font-bold mb-3">🧪 연결 테스트</h2>
        <p className="text-sm text-text-muted mb-3">
          OAuth 토큰 발급 + 잔고 조회 호출. 환경변수가 모두 설정되어 있어야 합니다.
        </p>
        <button
          onClick={runTest}
          disabled={testing || !status?.configured}
          className="px-4 py-2 bg-alpha-red hover:bg-red-700 disabled:bg-gray-700 disabled:cursor-not-allowed text-white rounded"
        >
          {testing ? '연결 중...' : '▶ 토큰 발급 + 잔고 조회'}
        </button>

        {testResult && (
          <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <BalCell label="총 자산" value={testResult.balance.total_asset.toLocaleString() + '원'} />
            <BalCell label="가용 현금" value={testResult.balance.available_cash.toLocaleString() + '원'} />
            <BalCell label="주식 평가" value={testResult.balance.stock_value.toLocaleString() + '원'} />
            <BalCell label="평가 손익" value={testResult.balance.total_pnl.toLocaleString() + '원'} />
          </div>
        )}
        {testResult && (
          <div className="mt-3 p-2 text-xs text-green-300 bg-green-900/30 rounded">
            ✓ {testResult.note}
          </div>
        )}
      </div>

      {/* 매수 시뮬 (모의 모드만) */}
      {!isLive && (
        <div className="p-5 bg-surface rounded">
          <h2 className="text-lg font-bold mb-3">📦 모의계좌 매수 시뮬</h2>
          <p className="text-sm text-text-muted mb-3">
            모의투자 계좌에서 시장가 매수 1주 시뮬. 실 계좌엔 영향 없음.
          </p>
          <div className="flex gap-3 items-end">
            <div>
              <label className="text-xs text-text-muted">종목코드</label>
              <input
                type="text"
                value={orderCode}
                onChange={(e) => setOrderCode(e.target.value)}
                className="block px-3 py-2 bg-inputBg text-text-primary rounded text-sm"
                maxLength={6}
              />
            </div>
            <div>
              <label className="text-xs text-text-muted">수량</label>
              <input
                type="number"
                value={orderQty}
                onChange={(e) => setOrderQty(Math.max(1, Math.min(10, Number(e.target.value))))}
                className="block px-3 py-2 bg-inputBg text-text-primary rounded text-sm w-20"
                min={1}
                max={10}
              />
            </div>
            <button
              onClick={runOrderTest}
              disabled={ordering || !status?.configured}
              className="px-4 py-2 bg-alpha-red hover:bg-red-700 disabled:bg-gray-700 text-white rounded"
            >
              {ordering ? '주문 중...' : '▶ 매수 시뮬'}
            </button>
          </div>

          {orderResult && (
            <div className={`mt-4 p-3 rounded ${
              orderResult.success ? 'bg-green-900/30 text-green-300' : 'bg-red-900/30 text-red-300'
            }`}>
              <div className="font-semibold">
                {orderResult.success ? '✓ 주문 성공' : '✗ 주문 실패'}
              </div>
              <div className="text-xs mt-1">
                주문번호: <span className="font-mono">{orderResult.order_no || '-'}</span> ·
                체결 {orderResult.filled_qty} 주 ·
                {orderResult.message}
              </div>
              <div className="text-xs mt-1 italic">{orderResult.note}</div>
            </div>
          )}
        </div>
      )}

      {/* 가이드 */}
      <div className="p-4 bg-surface rounded">
        <h3 className="text-md font-bold mb-2">🚀 시작하기</h3>
        <ol className="list-decimal pl-5 space-y-1 text-sm text-text-muted">
          <li>
            <a href="https://apiportal.koreainvestment.com/" target="_blank" rel="noopener noreferrer" className="text-alpha-red underline">
              apiportal.koreainvestment.com
            </a>{' '}에서 모의계좌 발급 (무료, 가상 시드 1억원)
          </li>
          <li><code className="bg-inputBg px-2 py-0.5 rounded">.env</code> 에 <code className="bg-inputBg px-2 py-0.5 rounded">KIS_APP_KEY / KIS_APP_SECRET / KIS_ACCOUNT_NO</code> 등록</li>
          <li>백엔드 재시작 → 본 페이지에서 "토큰 발급" 클릭 → 잔고 1억원 조회 확인</li>
          <li>모의계좌 매수 시뮬 통과 → 모바일에서 ScheduledStrategy 등록</li>
          <li>실전 전환: <code className="bg-inputBg px-2 py-0.5 rounded">KIS_USE_MOCK=false</code> + 백엔드 재시작 (단, 소액부터 검증)</li>
        </ol>
        <p className="text-xs text-text-muted italic mt-3">
          상세 가이드: <code className="bg-inputBg px-2 py-0.5 rounded">docs/KIS_API_SETUP.md</code>
        </p>
      </div>
    </div>
  )
}

function EnvCell({ label, set, value }: { label: string; set?: boolean; value?: string }) {
  return (
    <div className="p-3 bg-inputBg rounded">
      <div className="text-xs text-text-muted">{label}</div>
      <div className="mt-1 font-semibold">
        {value !== undefined ? value : (set ? '✓ 설정됨' : '✗ 미설정')}
      </div>
    </div>
  )
}

function BalCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-3 bg-inputBg rounded">
      <div className="text-xs text-text-muted">{label}</div>
      <div className="mt-1 font-semibold text-alpha-red">{value}</div>
    </div>
  )
}
