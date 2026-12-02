/**
 * PaperStrategyForm — 모의투자 전략매매 등록 폼(Phase 2, 2026-11-02).
 *
 * ★재사용 방식★ 실전 `StrategyForm.tsx` 가 이미 가진 레이아웃 primitives
 * (`Row`·`Help`·`inputCls`·`selCls`)만 가져다 쓰고, 상태·제출은 이 폼이 독립적으로
 * 가진다. 실전 폼은 라이선스 한도·예수금·인스턴스 연결·NXT 거래소 라우팅·조건검색식
 * 종목대조처럼 **증권사 계좌가 있어야만 뜻이 있는** 점검을 수십 군데에서 한다 —
 * 모의투자에는 그 중 어느 것도 적용되지 않는다. 그 점검들을 실전 폼 안에서 "모의
 * 모드" 분기로 끄는 대신(그 파일 전역에 분기를 심어야 해서 실자금 제출 경로를
 * 건드릴 위험이 커진다), 이 폼을 따로 두어 **실전 제출 경로(`StrategyForm.tsx`의
 * `handleSave`·`createScheduled` 호출)는 0바이트도 바뀌지 않는다.**
 *
 * Phase 1 엔진이 실제로 평가하는 것만 입력칸으로 둔다 — 진입(시장가/지정가)·
 * 물타기(DCA, 회차·하락폭·배수)·목표선(절반매도 포함)·손절선·보유선·반복매매·
 * 유효기간. 자동보유선·분할매수/매도·종가매수/매도·신용거래는 등록은 받지만
 * 아직 효과가 없는 칸(`unevaluated_fields`)이라 애초에 보여주지 않는다
 * (§178: 조용한 미지원보다 "없는 칸"이 낫다).
 *
 * 검증·클램프는 순수 함수(`lib/paperStrategyFormSubmit.buildPaperStrategyBody`)
 * 한 곳에 있다 — 여기서는 문자열 상태만 들고 있다가 그 함수에 넘긴다.
 */
import { useState } from 'react'
import { Row, Help, inputCls, selCls } from './StrategyForm'
import { registerPaperStrategy, PAPER_MARKETS, type PaperMarket } from '../../api/backend'
import { apiErrorText } from '../../lib/apiErrorText'
import { buildPaperStrategyBody, type PaperStrategyFormInput } from '../../lib/paperStrategyFormSubmit'
import { toastSuccess, toastError } from '../Toast'

export interface PaperStrategyFormProps {
  market: PaperMarket
  /** 지금 PaperTradingPanel 이 고른 종목코드 — 없으면 등록을 막는다. */
  symbol: string
  symbolName?: string
}

export default function PaperStrategyForm({ market, symbol, symbolName }: PaperStrategyFormProps) {
  const meta = PAPER_MARKETS[market]
  const sizeUnit = meta.currency === 'USD' ? 'USDT' : '원'

  const [entryPrice, setEntryPrice] = useState('')
  const [entrySizeValue, setEntrySizeValue] = useState('')
  const [dcaMaxTiers, setDcaMaxTiers] = useState('1')
  const [dcaDropPct, setDcaDropPct] = useState('0')
  const [dcaMultiplier, setDcaMultiplier] = useState('1')
  const [targetPct, setTargetPct] = useState('2.0')
  const [stopLossPct, setStopLossPct] = useState('1.5')
  const [useHoldLine, setUseHoldLine] = useState(false)
  const [holdLinePct, setHoldLinePct] = useState('')
  const [useHalfSell, setUseHalfSell] = useState(false)
  const [recursive, setRecursive] = useState(false)
  const [recursiveMaxCycles, setRecursiveMaxCycles] = useState('')
  const [expiresInDays, setExpiresInDays] = useState('5')

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    setError('')
    const input: PaperStrategyFormInput = {
      market, symbol, symbolName: symbolName ?? '',
      entryPrice, entrySizeValue,
      dcaMaxTiers, dcaDropPct, dcaMultiplier,
      targetPct, stopLossPct,
      useHoldLine, holdLinePct,
      useHalfSell,
      recursive, recursiveMaxCycles,
      expiresInDays,
    }
    const built = buildPaperStrategyBody(input)
    if (!built.ok) { setError(built.reason); return }
    setSubmitting(true)
    try {
      const r = await registerPaperStrategy(built.body)
      toastSuccess(`모의 전략이 등록되었습니다 — ${r.symbol_name || r.symbol} · ${meta.label} · ${r.status_label}`)
      // 다음 입력을 위해 투입금·가격류만 비운다 — 손절/목표 등 자주 재사용하는
      // 값은 남긴다(실전 폼의 "등록 후 폼 유지" 관례와 같다, inline 모드).
      setEntryPrice('')
    } catch (e) {
      const text = apiErrorText(e, '전략을 등록하지 못했습니다.')
      setError(text)
      toastError(text)
    } finally {
      setSubmitting(false)
    }
  }

  if (!symbol) {
    return (
      <div className="rounded-lg bg-navy-800 p-3 text-xxs text-slate-500">
        종목을 먼저 선택해 주세요 — 위에서 고른 종목으로 전략을 등록합니다.
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <div className="rounded-lg bg-navy-800 px-3 py-2 text-xxs text-slate-400">
        <span className="text-slate-200 font-mono">{symbol}</span>
        {symbolName ? ` ${symbolName}` : ''} · {meta.label} 모의계좌에 등록합니다 — 실제 주문은 나가지 않습니다.
      </div>

      <Row label="1차매수가" help="비우면 시장가로 진입합니다. 채우면 그 가격 이하로 떨어질 때 진입합니다.">
        <input
          type="number" value={entryPrice} onChange={(e) => setEntryPrice(e.target.value)}
          placeholder="시장가 진입" className={`${inputCls} w-24`}
        />
        <span className="text-xxs text-slate-500">{meta.currency === 'USD' ? '$' : '원'} (비우면 시장가)</span>
      </Row>

      <Row label="1회 투입금" help="차수 1회당 투입할 금액(또는 수량)입니다.">
        <input
          type="number" value={entrySizeValue} onChange={(e) => setEntrySizeValue(e.target.value)}
          className={`${inputCls} w-24`}
        />
        <span className="text-xxs text-slate-500">{sizeUnit}</span>
      </Row>

      <Row label="회차" help="물타기 최대 차수(1~10). 하락폭이 0이면 2차 이후는 평가하지 않습니다.">
        <select value={dcaMaxTiers} onChange={(e) => setDcaMaxTiers(e.target.value)} className={selCls}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>{n}차</option>
          ))}
        </select>
      </Row>

      <Row label="하락폭" help="직전 차수 체결가 대비 몇 %가 더 떨어지면 다음 차수를 매수할지(0~50%).">
        <input
          type="number" value={dcaDropPct} onChange={(e) => setDcaDropPct(e.target.value)}
          className={`${inputCls} w-16`}
        />
        <span className="text-xxs text-slate-500">%</span>
      </Row>

      <Row label="배수" help="다음 차수의 투입금 = 직전 차수 투입금 × 배수(1~10).">
        <input
          type="number" value={dcaMultiplier} onChange={(e) => setDcaMultiplier(e.target.value)}
          className={`${inputCls} w-16`}
        />
      </Row>

      <Row label="목표선" help="평균단가 대비 이 수익률에 닿으면 익절합니다.">
        <input
          type="number" value={targetPct} onChange={(e) => setTargetPct(e.target.value)}
          className={`${inputCls} w-16`}
        />
        <span className="text-xxs text-slate-500">%</span>
      </Row>

      <Row label="손절선" help="평균단가 대비 이 손실률에 닿으면 전량 청산합니다. 보유선을 켜면 이 값 대신 보유선을 씁니다.">
        <input
          type="number" value={stopLossPct} onChange={(e) => setStopLossPct(e.target.value)}
          className={`${inputCls} w-16`}
        />
        <span className="text-xxs text-slate-500">%</span>
      </Row>

      <Row label="보유선" help="켜면 손절선 대신 이 수익률선으로 청산 기준을 바꿉니다(0.1~90%).">
        <label className="flex items-center gap-1 text-xxs text-slate-400">
          <input type="checkbox" checked={useHoldLine} onChange={(e) => setUseHoldLine(e.target.checked)} />
          사용
        </label>
        {useHoldLine && (
          <>
            <input
              type="number" value={holdLinePct} onChange={(e) => setHoldLinePct(e.target.value)}
              className={`${inputCls} w-16`}
            />
            <span className="text-xxs text-slate-500">%</span>
          </>
        )}
      </Row>

      <Row label="절반매도" help="목표선에 닿으면 보유 수량의 절반만 먼저 팔고 나머지는 계속 들고 갑니다.">
        <label className="flex items-center gap-1 text-xxs text-slate-400">
          <input type="checkbox" checked={useHalfSell} onChange={(e) => setUseHalfSell(e.target.checked)} />
          목표선에서 절반만 매도
        </label>
      </Row>

      <Row label="반복매매" help="전량 청산 후 같은 조건으로 다시 진입합니다.">
        <label className="flex items-center gap-1 text-xxs text-slate-400">
          <input type="checkbox" checked={recursive} onChange={(e) => setRecursive(e.target.checked)} />
          사용
        </label>
        {recursive && (
          <>
            <input
              type="number" value={recursiveMaxCycles} onChange={(e) => setRecursiveMaxCycles(e.target.value)}
              placeholder="0" className={`${inputCls} w-16`}
            />
            <span className="text-xxs text-slate-500">회(0=무제한)</span>
          </>
        )}
      </Row>

      <Row label="유효기간" help="진입 조건을 기다리는 기간(1~30일). 이 기간이 지나면 미진입 전략은 자동 취소됩니다.">
        <input
          type="number" value={expiresInDays} onChange={(e) => setExpiresInDays(e.target.value)}
          className={`${inputCls} w-16`}
        />
        <span className="text-xxs text-slate-500">일</span>
      </Row>

      {error && (
        <p role="alert" className="text-xxs text-loss px-1">{error}</p>
      )}

      <button
        type="button" onClick={() => void submit()} disabled={submitting}
        className="w-full py-2 rounded-lg text-xs font-semibold bg-alpha-600 text-white hover:brightness-110 disabled:opacity-40 transition-colors"
      >
        {submitting ? '등록 중…' : '모의 전략 등록'}
      </button>

      <p className="text-xxs text-slate-600 px-1">
        등록 직후에는 진입하지 않습니다 — 이 화면이 모의계좌를 조회할 때마다 조건을
        평가합니다(포트폴리오 패널의 [전략] 탭에서 진행 상태를 볼 수 있습니다).
      </p>
    </div>
  )
}
