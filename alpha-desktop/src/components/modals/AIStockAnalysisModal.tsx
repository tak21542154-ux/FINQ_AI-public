import { useEffect, useState } from 'react'
import { fetchStockAnalysis, type AIStockAnalysis } from '../../api/backend'
import { analysisFieldLabel, sectionView } from '../../lib/aiAnalysisLabels'
import { PERSPECTIVE_OPTIONS, perspectiveParam } from '../../lib/analysisPerspective'
import { analysisSourceNote } from '../../lib/analysisSourceNote'
import { apiErrorText } from '../../lib/apiErrorText'
import { formatCoinQty } from '../../lib/coinPriceText'

interface Props {
  code: string
  name: string
  asset: 'stock' | 'coin'
  /** 지금 활성 계좌의 자산군 — 분석 소스(업비트 KRW)와 다른 시장인지 판정한다. */
  assetClass?: string | null
  /** 지금 계좌가 보는 거래소 표시명(`krExchangeLabel`·`exchangeDisplayName`). */
  accountLabel?: string | null
  /** ccxt 통일 심볼 — 글로벌(USDT) 계좌만. 백엔드가 이걸 받아야 그 거래소를 본다. */
  symbol?: string | null
  /** ccxt 거래소 id — 글로벌(USDT) 계좌만. */
  exchange?: string | null
  onClose: () => void
}

// §178 기본 고지 — 백엔드가 disclaimer 를 안 내려도 반드시 노출.
const DEFAULT_DISCLAIMER =
  '본 분석은 투자 참고용이며 매수추천·투자자문이 아닙니다. 투자 판단과 책임은 본인에게 있습니다.'

// KRX 색: 등락/수익률처럼 부호 의미가 있는 값만 색을 입힌다(상승=빨강/하락=파랑).
// 그 외 숫자는 중립(색 왜곡 금지).
function isSignedKey(key: string): boolean {
  const k = key.toLowerCase()
  return (
    k.includes('change') || k.includes('rate') || k.includes('pct') ||
    k.includes('return') || k.includes('pnl') ||
    key.includes('등락') || key.includes('수익') || key.includes('변동')
  )
}

/**
 * 숫자 한 칸의 글자.
 *
 * ★맨몸 `toLocaleString()` 은 0 이 아닌 값을 `0` 이라고 쓴다★ 기본값이 소수 3자리다.
 * 이 모달은 코인에도 열린다(`StockInfoBar.tsx:535` 가 `asset={isCoin ? 'coin' : 'stock'}`).
 * 백엔드는 코인 호가 현재가를 `round(mid, 4)` 로 내려보내므로(`stock_analysis_ai.py:257`)
 * 저가 코인은 `0.0004` 가 그대로 온다 — 화면에는 `0` 으로 찍혔다. 있는 값을 없다고
 * 말한 것이다(§178). `KRW-BTT 0.000401` 은 이 코드베이스가 이미 실측으로 못박은
 * 실제 가격이다(`lib/coinPriceText.ts` 주석 · `24c0afcb`).
 *
 * ★표기를 새로 만들지 않았다★ 자릿수 판단은 코인 잔량이 쓰는 `formatCoinQty`
 * (유효숫자 4자리 · 8자리 상한 · 그래도 0 이면 `<0.00000001`) 한 벌 그대로다.
 *
 * ★사라질 때만 손댄다★ 기본 표기가 값을 지우지 않는 숫자는 **한 글자도 안 바뀐다** —
 * `1,234,567.89` 도 `-1.234` 도 `0` 도 전과 같다.
 */
function numberText(value: number): string {
  const text = value.toLocaleString()
  if (value !== 0 && Number(text.replace(/,/g, '')) === 0) return formatCoinQty(value)
  return text
}

// 임의 값(문자열/숫자/불리언/배열/객체)을 안전하게 렌더 — 백엔드 하위 구조 미확정 방어.
function RenderValue({ value, signed }: { value: unknown; signed?: boolean }) {
  if (value === null || value === undefined || value === '') {
    return <span className="text-slate-600">—</span>
  }
  if (typeof value === 'number') {
    if (signed) {
      const cls = value > 0 ? 'text-profit' : value < 0 ? 'text-loss' : 'text-slate-300'
      return <span className={`font-mono ${cls}`}>{value > 0 ? '+' : ''}{numberText(value)}</span>
    }
    return <span className="font-mono text-slate-200">{numberText(value)}</span>
  }
  if (typeof value === 'boolean') {
    return <span className="text-slate-300">{value ? '예' : '아니오'}</span>
  }
  if (typeof value === 'string') {
    return <span className="text-slate-300 whitespace-pre-wrap break-words">{value}</span>
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-slate-600">—</span>
    return (
      <ul className="space-y-1">
        {value.map((v, i) => (
          <li key={i} className="text-slate-300 flex gap-2">
            <span className="text-slate-600 shrink-0">·</span>
            <RenderValue value={v} />
          </li>
        ))}
      </ul>
    )
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
    if (entries.length === 0) return <span className="text-slate-600">—</span>
    // ★키를 그대로 찍지 않는다★ 종전에는 `{k}` 를 라벨로 써서 고객이 `vol_ratio`·
    // `bb_pos`·`market_cap_eok` 같은 백엔드 JSON 키를 읽어야 했다. 사전에 없는 키는
    // `analysisFieldLabel` 이 그대로 돌려주므로 백엔드가 필드를 늘려도 안 깨진다.
    return (
      <div className="space-y-1.5">
        {entries.map(([k, v]) => (
          <div key={k} className="flex items-start justify-between gap-3 text-xs">
            <span className="text-slate-500 shrink-0">{analysisFieldLabel(k)}</span>
            <span className="text-right min-w-0">
              <RenderValue value={v} signed={isSignedKey(k)} />
            </span>
          </div>
        ))}
      </div>
    )
  }
  return <span className="text-slate-300">{String(value)}</span>
}

// 섹션 카드 — 값이 비면 정직한 빈 상태.
//
// ★§178★ 종전의 빈 상태 판정은 "객체가 비었는가" 뿐이었다. 그런데 백엔드는 데이터가
// 없을 때 `{available:false, note:"일봉 데이터 없음 (실데이터 미연결)", indicators:{},
// interpretation:[]}` 처럼 **비어 있지 않은 객체**를 내린다. 그래서 이 판정을 통과하지
// 못하고 `available | 아니오` · `note | 일봉 데이터 없음…` 두 줄로 그려졌다 —
// 왜 비었는지가 `note` 라는 영문 키 아래 묻혔고, 값이 있을 때조차 `available | 예` ·
// `note | —` 두 줄이 늘 붙었다. 판정은 `sectionView` 가 하고 여기서는 그리기만 한다.
function SectionCard({ title, dot, value }: { title: string; dot: string; value: unknown }) {
  const view = sectionView(value)
  return (
    <div className="bg-navy-800 border border-navy-700 rounded-xl p-4">
      <div className="flex items-center gap-2 mb-3">
        <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
        <h3 className="text-sm font-semibold text-slate-200">{title}</h3>
      </div>
      {view.kind === 'empty' ? (
        <div className="text-xxs text-slate-500">데이터가 없습니다.</div>
      ) : view.kind === 'unavailable' ? (
        // 사유를 지어내지 않고 백엔드가 준 문장 그대로 — 왜 비었는지가 이 카드의 전부다.
        <div className="text-xxs text-slate-400 break-words leading-relaxed">{view.note}</div>
      ) : (
        <div className="text-xs leading-relaxed">
          {view.kind === 'rows' ? (
            <>
              {view.note && (
                // 값이 있으면서 사유도 함께 온 경우(호가 '잔량 없음 — 현재가만 제공').
                // 버리면 고객이 왜 잔량이 비었는지 모른다.
                <div className="text-xxs text-slate-500 break-words mb-2">{view.note}</div>
              )}
              <div className="space-y-1.5">
                {view.entries.map(([k, v]) => (
                  <div key={k} className="flex items-start justify-between gap-3 text-xs">
                    <span className="text-slate-500 shrink-0">{analysisFieldLabel(k)}</span>
                    <span className="text-right min-w-0">
                      <RenderValue value={v} signed={isSignedKey(k)} />
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <RenderValue value={view.value} />
          )}
        </div>
      )}
    </div>
  )
}

export default function AIStockAnalysisModal({
  code, name, asset, assetClass, accountLabel, symbol, exchange, onClose,
}: Props) {
  const [data, setData] = useState<AIStockAnalysis | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // 분석 관점(렌즈) — '' 는 기본 종합분석. 고르면 아래 effect 가 그 렌즈로 다시 조회한다.
  const [perspective, setPerspective] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setData(null)
    fetchStockAnalysis(code, {
      name, asset, assetClass, symbol, exchange,
      perspective: perspectiveParam(perspective),
    })
      .then((r) => { if (!cancelled) setData(r) })
      // ㋕ᵈ‴: 사유만 — 바로 위 제목이 「분석을 불러오지 못했습니다」라고 이미 말하므로
      //   이 줄에는 내부 경로·JSON 없이 사유만 남긴다(㋕ᵇ `TemplateDetailModal:162` 과 같은 판단).
      .catch((e) => { if (!cancelled) setError(apiErrorText(e, '잠시 후 다시 시도해주세요')) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [code, name, asset, assetClass, symbol, exchange, perspective])

  const isRule = data?.source === 'rule'
  /* ★어느 시장의 숫자인지 창이 말한다★ 판정은 순수 모듈에 있다.
     ★2026-09-03 조각 ㋿¹⁸★ 백엔드가 이제 글로벌(USDT) 계좌는 그 거래소 실데이터를
     보므로, 「업비트 KRW」를 미리 적으면 그 사이 그것이 거짓이 된다. 그래서
     **응답이 온 뒤에만** 적는다 — 응답의 `source_market` 이 실제로 본 시장이다.
     불러오는 중·실패 때는 적지 않는다(아직 본 시장이 없다). */
  const sourceNote = data
    ? analysisSourceNote({ asset, assetClass, accountLabel, sourceMarket: data.source_market })
    : ({ kind: 'none' } as const)
  const disclaimer = data?.disclaimer || DEFAULT_DISCLAIMER

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50"
      onClick={onClose}
    >
      <div
        className="bg-navy-900 border border-navy-700 rounded-2xl w-full max-w-2xl shadow-2xl max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="flex items-start justify-between p-6 pb-4 border-b border-navy-700">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-bright flex items-center gap-2">
              <span>🤖</span>
              <span className="truncate">AI 종합분석</span>
            </h2>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-sm font-semibold text-slate-200 truncate">{name}</span>
              <span className="text-xxs text-slate-500 font-mono">{code}</span>
              {isRule && (
                <span className="text-xxs font-semibold px-2 py-0.5 rounded bg-warn/15 text-warn border border-warn/30">
                  AI 미연동 · 규칙기반 요약
                </span>
              )}
            </div>
            {sourceNote.kind !== 'none' && (
              <div
                className={`mt-1.5 text-xxs leading-relaxed break-words ${
                  sourceNote.kind === 'warn' ? 'text-warn' : 'text-slate-500'
                }`}
              >
                {sourceNote.kind === 'warn' ? '⚠️ ' : ''}{sourceNote.text}
              </div>
            )}
            {/* 분석 관점(렌즈) 선택 — 고르면 그 렌즈로 다시 조회한다(위 effect). */}
            <div className="flex items-center gap-2 mt-2">
              <label htmlFor="ai-analysis-perspective" className="text-xxs text-slate-500 shrink-0">분석 관점</label>
              <select
                id="ai-analysis-perspective"
                value={perspective}
                onChange={(e) => setPerspective(e.target.value)}
                className="min-w-0 bg-navy-800 border border-navy-600 rounded-md px-2 py-1 text-xxs text-slate-100 focus:outline-none focus:border-alpha-500"
              >
                <option value="">종합분석(기본)</option>
                {PERSPECTIVE_OPTIONS.map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </select>
              {data && (
                // ★화면은 응답이 말한 것만 말한다(§178)★ 고른 값이 아니라 백엔드가 실제로
                // 쓴 관점(data.perspective)을 보여준다 — 모르는 값은 조용히 기본으로
                // 접히므로, 고른 값을 그대로 띄우면 안 쓴 관점을 썼다고 거짓말하게 된다.
                <span className="text-xxs text-slate-500 truncate">
                  사용된 관점: {data.perspective?.label ?? '종합분석'}
                </span>
              )}
            </div>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300 text-xl shrink-0 ml-2">×</button>
        </div>

        {/* 본문 */}
        <div className="p-6 overflow-y-auto flex-1">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-slate-400 text-sm">
              <span className="w-2 h-2 rounded-full bg-alpha-500 animate-pulse" />
              분석을 불러오는 중…
            </div>
          ) : error ? (
            <div className="bg-loss/10 border border-loss/30 rounded-lg p-4">
              <div className="text-sm font-semibold text-loss mb-1">분석을 불러오지 못했습니다</div>
              <div className="text-xxs text-slate-400 break-words">{error}</div>
            </div>
          ) : data ? (
            <div className="space-y-3">
              <SectionCard title="기술적 분석" dot="bg-alpha-500" value={data.technical} />
              <SectionCard title="기본적 · 재무" dot="bg-blue-500" value={data.fundamental} />
              <SectionCard title="호가" dot="bg-slate-400" value={data.orderbook} />
              <SectionCard title="AI 종합 코멘트" dot="bg-brandGreen-400" value={data.ai_comment} />
            </div>
          ) : (
            <div className="text-sm text-slate-500 py-16 text-center">표시할 분석이 없습니다.</div>
          )}
        </div>

        {/* §178 고지 — 하단 고정 */}
        <div className="px-6 py-3 border-t border-navy-700 bg-navy-950/50 rounded-b-2xl">
          <p className="text-xxs text-slate-500 leading-relaxed">⚠️ {disclaimer}</p>
        </div>
      </div>
    </div>
  )
}
