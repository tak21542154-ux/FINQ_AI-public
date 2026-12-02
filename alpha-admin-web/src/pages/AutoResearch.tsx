/**
 * AutoResearch — AI 매매 연구 어드민 대시보드 (v9.2)
 *
 * - 자산군별 챔피언 카드
 * - 변형 가능 파라미터 + 허용 범위
 * - Anthropic 키 상태 + 테스트 호출
 * - 실험 이력 (kept/discarded)
 * - 새 사이클 트리거
 */
import { useEffect, useState } from 'react'
import { get, post } from '../lib/api'

type AssetClass = 'kospi' | 'crypto'

interface Champion {
  branch: string
  parent: string | null
  asset_class?: string
  status: string
  score: number
  sharpe: number
  max_drawdown_pct: number
  num_trades: number
  params: Record<string, number>
  rationale: string
  timestamp: number
}

interface BestResp {
  asset_class: string
  champion: Champion
  grade: string
  current_params: Record<string, number>
  disclaimer: string
}

interface Experiment {
  branch: string
  parent: string | null
  asset_class?: string
  status: 'kept' | 'discarded' | 'proposed' | 'running'
  score: number
  sharpe: number
  max_drawdown_pct: number
  num_trades: number
  rationale: string
  timestamp: number
}

export default function AutoResearch() {
  const [assetClass, setAssetClass] = useState<AssetClass>('kospi')
  const [champion, setChampion] = useState<BestResp | null>(null)
  const [experiments, setExperiments] = useState<Experiment[]>([])
  const [mutableParams, setMutableParams] = useState<Record<string, [number, number]>>({})
  const [anthropicAvail, setAnthropicAvail] = useState<boolean | null>(null)
  const [anthropicModel, setAnthropicModel] = useState<string>('')
  const [llmTestResult, setLlmTestResult] = useState<string>('')
  const [cycleRunning, setCycleRunning] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const [best, exps, mp, ant] = await Promise.all([
        get<BestResp>('/api/ai/autoresearch/best', { asset_class: assetClass }),
        get<{ items: Experiment[] }>('/api/ai/autoresearch/experiments', {
          asset_class: assetClass, limit: 50,
        }),
        get<{ params: Record<string, [number, number]> }>('/api/admin/ai/autoresearch/mutable-params'),
        get<{ available: boolean; model: string }>('/api/admin/ai/autoresearch/anthropic-status'),
      ])
      setChampion(best)
      setExperiments(exps.items)
      setMutableParams(mp.params)
      setAnthropicAvail(ant.available)
      setAnthropicModel(ant.model)
    } catch (e: any) {
      setError(e.message || '로드 실패')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [assetClass])

  const runCycle = async () => {
    setCycleRunning(true)
    setError('')
    try {
      await post('/api/admin/ai/autoresearch/run', null)
      await load()
    } catch (e: any) {
      setError(e.message || '사이클 실패')
    } finally {
      setCycleRunning(false)
    }
  }

  const testAnthropic = async () => {
    try {
      const res = await post<{ text: string; tokens_in: number; tokens_out: number; model: string }>(
        '/api/admin/ai/autoresearch/anthropic-test',
        null,
      )
      setLlmTestResult(`✅ ${res.model} (in ${res.tokens_in} / out ${res.tokens_out}): ${res.text}`)
    } catch (e: any) {
      setLlmTestResult(`❌ ${e.message}`)
    }
  }

  if (loading) return <div className="p-6 text-text-muted">로딩 중...</div>

  return (
    <div className="p-6 space-y-6 text-text-primary">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">🔬 AI 매매 연구</h1>
        <div className="flex gap-2">
          {(['kospi', 'crypto'] as AssetClass[]).map((a) => (
            <button
              key={a}
              onClick={() => setAssetClass(a)}
              className={`px-3 py-1.5 rounded text-sm ${
                assetClass === a ? 'bg-alpha-red text-white' : 'bg-surface text-text-muted'
              }`}
            >
              {a === 'kospi' ? '🇰🇷 KOSPI' : '₿ Crypto'}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="p-3 bg-red-900/40 text-red-300 rounded">⚠ {error}</div>}

      {/* Anthropic 상태 */}
      <div className="p-4 rounded bg-surface border-l-4 border-alpha-red">
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-bold">🤖 Anthropic Claude</h2>
          <span className={`text-sm ${anthropicAvail ? 'text-green-400' : 'text-yellow-400'}`}>
            {anthropicAvail ? `✓ 연결됨 — ${anthropicModel}` : '✗ ANTHROPIC_API_KEY 미설정'}
          </span>
        </div>
        <div className="flex gap-2">
          <button
            onClick={testAnthropic}
            disabled={!anthropicAvail}
            className="px-3 py-1.5 text-sm bg-alpha-red hover:bg-red-700 disabled:bg-gray-700 disabled:cursor-not-allowed text-white rounded"
          >
            테스트 호출
          </button>
          {llmTestResult && <span className="text-xs text-text-muted self-center">{llmTestResult}</span>}
        </div>
      </div>

      {/* 챔피언 카드 */}
      {champion && (
        <div className="p-5 rounded bg-surface border-l-4 border-alpha-red">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold">{champion.champion.branch}</h2>
            <span className="text-alpha-red font-semibold">{champion.grade}</span>
          </div>
          <div className="grid grid-cols-4 gap-3 mb-3">
            <StatCell label="점수" value={champion.champion.score.toFixed(2)} highlight />
            <StatCell label="Sharpe" value={champion.champion.sharpe.toFixed(2)} />
            <StatCell label="MaxDD" value={`${champion.champion.max_drawdown_pct.toFixed(2)}%`} />
            <StatCell label="거래" value={champion.champion.num_trades.toLocaleString()} />
          </div>
          <div className="text-xs text-text-muted italic">{champion.champion.rationale}</div>

          <div className="mt-4 flex gap-2">
            <button
              onClick={runCycle}
              disabled={cycleRunning}
              className="px-4 py-2 bg-alpha-red hover:bg-red-700 disabled:bg-gray-700 text-white rounded"
            >
              {cycleRunning ? '실행 중...' : '🚀 새 사이클 실행'}
            </button>
          </div>
        </div>
      )}

      {/* 변형 가능 파라미터 */}
      {Object.keys(mutableParams).length > 0 && (
        <div>
          <h3 className="text-lg font-bold mb-3">⚙️ 변형 가능 파라미터</h3>
          <div className="grid grid-cols-3 gap-3">
            {Object.entries(mutableParams).map(([k, [lo, hi]]) => (
              <div key={k} className="p-3 bg-surface rounded">
                <div className="text-xs text-text-muted">{k}</div>
                <div className="text-sm mt-1">
                  현재 <span className="text-alpha-red font-bold">{champion?.champion.params[k] ?? '—'}</span>
                  <span className="text-text-muted ml-2">({lo} ~ {hi})</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 실험 이력 */}
      <div>
        <h3 className="text-lg font-bold mb-3">📜 실험 이력 ({experiments.length})</h3>
        {experiments.length === 0 ? (
          <div className="text-text-muted text-sm">아직 실험이 기록되지 않았습니다.</div>
        ) : (
          <div className="space-y-2">
            {experiments.map((exp) => {
              const kept = exp.status === 'kept'
              return (
                <div
                  key={`${exp.branch}_${exp.timestamp}`}
                  className={`p-3 bg-surface rounded ${kept ? 'border-l-2 border-green-500' : ''}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{exp.branch}</span>
                    <span className={`text-xs font-semibold ${kept ? 'text-green-400' : 'text-text-muted'}`}>
                      {kept ? '✓ KEPT' : '✗ DISCARDED'}
                    </span>
                  </div>
                  <div className="flex gap-4 mt-1 text-xs text-text-muted">
                    <span>score {exp.score.toFixed(2)}</span>
                    <span>Sharpe {exp.sharpe.toFixed(2)}</span>
                    <span>DD {exp.max_drawdown_pct.toFixed(2)}%</span>
                    <span>{exp.num_trades} trades</span>
                  </div>
                  {exp.rationale && (
                    <div className="text-xs text-text-muted italic mt-1">{exp.rationale}</div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

function StatCell({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="text-center">
      <div className="text-xs text-text-muted mb-1">{label}</div>
      <div className={`font-semibold ${highlight ? 'text-alpha-red text-lg' : ''}`}>{value}</div>
    </div>
  )
}
