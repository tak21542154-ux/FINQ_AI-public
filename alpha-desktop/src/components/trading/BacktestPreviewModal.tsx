/**
 * BacktestPreviewModal — 과거 성과 미리보기(읽기 전용)
 *
 * 전략 등록 폼에서 현재 입력한 종목·조건으로 POST /api/backtest/simulate 를 호출해
 * 과거 캔들 기준 성과(승률·MDD·총수익·평균수익·거래수 + 최근 체결)를 보여준다.
 * 전략 저장과는 완전히 별개이며 아무것도 등록/변경하지 않는다.
 *
 * 컴플라이언스(§178):
 *   - 백엔드 응답 숫자를 그대로 표시한다. 가짜/하드코딩 수치 없음.
 *   - 캔들 부족(status='insufficient_data')이면 "데이터 부족"으로 정직 표기(가짜 수치 금지).
 *   - 수익보장·투자권유 문구 금지. "과거 데이터 기준 참고 통계이며 미래 수익을 보장하지
 *     않습니다" 고지 항상 표시. 시스템트레이딩 표기('자동매매' 아님).
 */
import { useEffect, useState } from 'react'
import { runBacktestSimulate, type BacktestSimRequest, type BacktestSimResult } from '../../api/backend'
import { backtestHoldout, HOLDOUT_SCOPE_NOTE } from '../../lib/backtestHoldout'
import { apiErrorText } from '../../lib/apiErrorText'
import { splitBoldParts } from '../../lib/scheduledEntry'
import { assetClassLabel } from '../../lib/assetClassLabel'
import { backtestSourceNote, backtestShortfallSourceNote } from '../../lib/backtestExchange'
import {
  avgReturnText,
  backtestPriceText,
  backtestPriceHeader,
  noTradeStatNote,
  unmeasurableColor,
  nearMissText,
  winRateText,
} from '../../lib/backtestPreviewStats'
import { closedScheduledMoreView } from '../../lib/closedScheduledList'

export interface BacktestPreviewModalProps {
  open: boolean
  request: BacktestSimRequest | null   // 열릴 때 이 요청으로 백테스트 실행
  label?: string                        // 헤더 표시용 (예: "삼성전자 (005930)")
  /**
   * 이 미리보기가 **원래 설정과 다르게 돌아간 부분**(§178). 전략마켓 상세가 넣는다.
   * 엔진이 모르는 진입 조건은 시장가로 바뀌고 트레일링·절반매도는 계산에서 빠지는데,
   * 그 말이 화면에 없으면 고객은 아래 승률·손익을 **자기가 고른 전략의 성과**로 읽는다.
   * 비어 있으면 아무것도 그리지 않는다 — 없는 경고를 만들지 않는다.
   */
  approxNotes?: string[]
  /**
   * 위 경고 제목이 가리키는 **대상의 이름**. 전략마켓은 '템플릿' 이지만 조건검색
   * 화면에는 템플릿이 없다 — 거기서 '이 템플릿' 이라고 적으면 고객이 화면에서
   * 찾을 수 없는 것을 가리킨다. 안 넘기면 기존 그대로 '템플릿'.
   */
  approxSubject?: string
  onClose: () => void
}

const DISCLAIMER =
  '과거 데이터 기준 참고 통계이며 미래 수익을 보장하지 않습니다. 투자 판단과 그 결과의 책임은 투자자 본인에게 있습니다.'

const fmtPct = (n: number, d = 2) => `${n >= 0 ? '+' : ''}${n.toFixed(d)}%`
/**
 * 진입가·청산가 표기 → `backtestPriceText`(순수). ★자산군마다 통화가 다르다★
 * `crypto` 는 업비트 원화, `futures` 는 ccxt USDT 선물이다 — 둘을 같은 표로
 * 찍으면 저가 코인 선물의 진입가·청산가가 **둘 다 `0`** 이 된다.
 * 주식 표기는 한 글자도 바뀌지 않았다(상세는 lib 주석).
 *
 * 자릿수만으로는 통화를 알 수 없어 표 헤더에 통화를 적는다 → `backtestPriceHeader`.
 * 칸마다 「원」을 붙이면 자릿수가 밀려 읽기 어려워지므로 **헤더에 한 번만** 적는다.
 */
const fmtPrice = backtestPriceText

// KRX 관례: 수익(+)=text-profit, 손실(-)=text-loss
const pnlColor = (n: number) => (n > 0 ? 'text-profit' : n < 0 ? 'text-loss' : 'text-slate-300')

function exitReasonLabel(reason: string): string {
  switch (reason) {
    case 'take_profit': return '익절'
    case 'stop_loss': return '손절'
    // 보유선(목표가보유선)으로 끊긴 거래 — 손절선이 아니라 보유선이 잘랐다는 뜻이다.
    case 'hold_line_stop': return '보유선'
    case 'period_end': return '기간종료'
    default: return reason || '-'
  }
}

/**
 * 체결표가 처음 그리는 줄 수. 고치기 전 `slice(0, 20)` 그대로다.
 * 가상화 없는 `table` 이라 [더 보기] 는 끝까지 뛰지 않고 직전의 두 배로만 늘린다
 * (`closedScheduledMoreView` — 저사양 PC 에서 한 번에 수백 줄이 만들어지지 않게).
 */
const BACKTEST_TRADE_ROWS = 20

export default function BacktestPreviewModal({ open, request, label, approxNotes, approxSubject = '템플릿', onClose }: BacktestPreviewModalProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<BacktestSimResult | null>(null)
  // 체결표에 지금 그리는 줄 수. 결과가 바뀌면 다시 처음 20줄로 돌아간다.
  const [tradeRows, setTradeRows] = useState(BACKTEST_TRADE_ROWS)

  // 열릴 때(또는 요청이 바뀔 때) 백테스트 실행. 닫히면 상태 초기화.
  useEffect(() => {
    if (!open || !request) {
      setResult(null)
      setError(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    setResult(null)
    setTradeRows(BACKTEST_TRADE_ROWS)
    runBacktestSimulate(request)
      .then((res) => { if (!cancelled) setResult(res) })
      // 사유만 남긴다 — 바로 위 제목이 '백테스트를 불러오지 못했습니다' 라고 이미 말한다.
      // `runBacktestSimulate` 는 `apiFetch` 한 줄 래퍼라 실패가
      // `/api/backtest/simulate → 400: {"detail":"…"}` 로 오는데, 내부 API 경로와 JSON
      // 껍데기는 고객이 읽을 말이 아니다(조각 ㋕ᶠ¹¹ — 형제 `TemplateDetailModal:165` 와 같은 자리).
      .catch((e) => { if (!cancelled) setError(apiErrorText(e, '잠시 후 다시 시도해주세요')) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [open, request])

  if (!open) return null

  const notice = result?.notice || DISCLAIMER
  const insufficient = result?.status === 'insufficient_data'
  const ok = result?.status === 'ok'
  // 최근 체결(엔진은 과거→최신 순으로 반환) — 최신이 위로 오도록 뒤집는다.
  const allTrades = ok ? [...(result?.trades ?? [])].reverse() : []
  // 전 구간을 뭉친 위 숫자만으로는 '과거에만 맞는 규칙' 을 가려낼 수 없다.
  // 이미 받은 응답(`period`·`trades`)만으로 갈라 다시 잰다 — 새 요청 0건.
  const holdout = backtestHoldout(result)
  // 어느 거래소 캔들로 돌았는지 — 백엔드가 에코한 값만 적는다(구버전이면 null → 안 그린다).
  const sourceNote = backtestSourceNote(result?.exchange)
  // 「데이터 부족」 갈래 — 봉이 한 건도 안 온 회차에 «어느 거래소에 물었는지» 한 줄.
  // 서버 사유는 「오타가 없는지 … 상장폐지·거래정지」라고만 하는데, 빗썸에만 있는
  // 코인을 업비트 캔들로 물으면 멀쩡한 종목이 그 문장을 받는다(조각 ᶜ 실측 197종).
  const shortfallSourceNote = backtestShortfallSourceNote(result?.exchange, result?.period?.bars)
  const recentTrades = allTrades.slice(0, tradeRows)
  // 위 '거래수' 카드는 `trade_count` 를 찍는데 표는 잘려 있었다 — 몇 건을 감췄는지 말한다.
  const tradeMore = closedScheduledMoreView({ total: allTrades.length, shown: recentTrades.length })
  /**
   * 헤더 한 줄 — `label`(부르는 화면이 넘기는 이름) + 이 미리보기가 무엇인지.
   * ★한 줄에 강제돼 있다(`truncate`)★ 아래 실측은 카드가 **680px 고정이던 때**의 값이다 —
   * 조각 ㋿⁵⁹ 가 카드를 rem 으로 돌린 뒤로는 배율을 올리면 상자도 같이 넓어져 잘림이 줄지만,
   * `label` 이 길면 100% 에서 잘리는 것은 그대로다(폭이 아니라 길이 문제라 여기서 안 고친다).
   * 앞의 `label` 이 길면 뒤가 잘리는데, 잘려 나가는 것이 하필 **`(읽기 전용 · 등록 아님)`**
   * — 이 화면이 주문을 내는 곳이 아니라는 말이다. 실측(Electron·Pretendard, 48조합):
   * `KBSTAR 미국장기국채선물레버리지(합성 H) (069500)` 는 **115% 에서 이미** 그 괄호가
   * 사라지고 145% 에서 241.7px 이 안 보인다. 전략마켓 상세가 넘기는 label 은
   * `${detail.title} · ${btSymbol}`(`TemplateDetailModal.tsx:579`)이고 제목은
   * `ShareTemplateModal.tsx:250` 이 **80자까지** 받는다 — 그 상한이면 100% 에서도
   * 327.1px 이 잘려 **종목코드까지** 안 보인다. `title` 이 없어 hover 로도 못 읽었다.
   * 폭은 안 건드린다(줄 넘침은 0 — 잘림만 문제다). 값은 아래 한 줄과 **같은 문자열**이다.
   */
  const headerNote = `${label ? `${label} · ` : ''}과거 데이터로 조건·전략을 검증합니다 (읽기 전용 · 등록 아님)`

  /**
   * ★카드 폭은 배율을 따라간다 — 42.5rem 은 100% 에서 **정확히 680px** 이다(조각 ㋿⁵⁹ 실측)★
   * 종전에는 680px 고정이라 큰글씨(115/130/145%)를 켜도 카드가 한 픽셀도 안 커졌는데,
   * 안쪽 본문 padding(`p-5`)과 글자는 전부 rem 이라 **같이 커졌다** → 표가 쓸 수 있는 폭이
   * 배율이 오를수록 되레 **줄었다**(632 → 614px, 145%). 그 상태로 아래 「최근 체결」 표만
   * rem 으로 바꾸면 최악 내용에서 셀 13개가 여러 줄로 접혀 행 높이가 27.9 → 108.3px 로
   * 솟는다(192조합 실측). 카드를 rem 으로 돌리면 680 → 986px(145%), 표 가용폭 632 → 920px
   * 이 되어 접힘이 **0** 이 된다. `max-w-[94vw]` 는 그대로다 — 창 최소폭 1280
   * (`electron/main.ts:325`)에서 94vw = 1203px 이라 986px 은 한 번도 물지 않는다.
   */
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-navy-900 border border-navy-700 rounded-2xl w-[42.5rem] max-w-[94vw] max-h-[90vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── 헤더 ── */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-navy-700 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-bright truncate">📊 과거 성과 미리보기</h2>
            <p className="text-xxs text-slate-400 mt-0.5 truncate" title={headerNote}>
              {headerNote}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-bright hover:bg-navy-700 w-8 h-8 flex items-center justify-center rounded-lg transition-colors shrink-0"
            aria-label="닫기"
          >
            ✕
          </button>
        </div>

        {/* ── 본문 ── */}
        <div className="flex-1 overflow-auto p-5 space-y-4">
          {/* 원래 설정과 다르게 돌린 부분 — 숫자는 그대로 두고 사유만 밝힌다(§178) */}
          {(approxNotes?.length ?? 0) > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2">
              <div className="text-xxs font-bold text-amber-200">⚠️ 아래 수치는 이 {approxSubject} 그대로의 성과가 아닙니다</div>
              <ul className="mt-1 space-y-0.5 list-disc list-inside">
                {/* `**굵게**` 를 그대로 찍지 않는다 — 문구는 한 글자도 안 바꾸고 조각만 나눈다 */}
                {approxNotes!.map((n, i) => (
                  <li key={i} className="text-xxs text-amber-100/90 leading-relaxed">
                    {splitBoldParts(n).map((part, j) =>
                      part.bold
                        ? <strong key={j} className="font-bold text-amber-50">{part.text}</strong>
                        : <span key={j}>{part.text}</span>,
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {/* 로딩 */}
          {loading && (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-slate-400">
              <svg className="animate-spin w-7 h-7 text-alpha-500" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              <span className="text-xs">과거 캔들로 시뮬레이션 중...</span>
            </div>
          )}

          {/* 오류 */}
          {!loading && error && (
            <div className="flex flex-col items-center justify-center py-14 gap-2 text-center">
              <div className="text-2xl">⚠️</div>
              <div className="text-sm font-semibold text-loss">백테스트를 불러오지 못했습니다</div>
              <div className="text-xxs text-slate-500 max-w-[80%] break-words">{error}</div>
            </div>
          )}

          {/* 데이터 부족 — 정직한 빈 상태(가짜 수치 없음) */}
          {!loading && !error && insufficient && (
            <div className="flex flex-col items-center justify-center py-12 gap-2 text-center">
              <div className="text-3xl">📭</div>
              <div className="text-sm font-semibold text-slate-200">데이터 부족</div>
              <div className="text-xxs text-slate-400 max-w-[85%] leading-relaxed">
                {result?.reason || '과거 캔들이 충분하지 않아 성과를 계산할 수 없습니다.'}
              </div>
              {/* 봉이 한 건도 안 왔을 때 — 물어본 거래소를 모를 수 없게 한다.
                  ★사유를 반박하지 않는다★ 원인은 화면이 못 가른다(§178) — 빠져 있던
                  사실만 옆에 세운다. 거래소를 모르면(구버전 백엔드·주식 갈래) 안 그린다. */}
              {shortfallSourceNote && (
                <div className="text-xxs text-amber-300/80 max-w-[85%] leading-relaxed">
                  {shortfallSourceNote}
                </div>
              )}
              {result?.period && (
                <div className="text-xxs text-slate-600 font-mono mt-1">
                  수집 캔들 {result.period.bars}봉
                  {result.period.start ? ` · ${String(result.period.start).slice(0, 10)}` : ''}
                  {result.period.end ? ` ~ ${String(result.period.end).slice(0, 10)}` : ''}
                  {sourceNote ? ` · ${sourceNote}` : ''}
                </div>
              )}
              <div className="text-xxs text-slate-600 mt-1">가짜 수치를 만들지 않습니다.</div>
            </div>
          )}

          {/* 정상 결과 */}
          {!loading && !error && ok && (
            <>
              {/* 요약 카드: 승률 · MDD · 총수익 · 평균수익 · 거래수 */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {/* 거래 0건이면 승률은 0% 가 아니라 「잴 수 없음」 이다(§178) — `backtestPreviewStats` 참고 */}
                <StatCard label="승률" value={winRateText(result)}
                  sub={`${result?.win_count ?? 0}승 ${result?.loss_count ?? 0}패`}
                  color={unmeasurableColor(result) ?? ((result?.win_rate ?? 0) >= 50 ? 'text-profit' : 'text-slate-200')} />
                <StatCard label="총수익률" value={fmtPct(result?.total_return_pct ?? 0)}
                  color={pnlColor(result?.total_return_pct ?? 0)} />
                <StatCard label="최대낙폭(MDD)" value={`-${(result?.mdd_pct ?? 0).toFixed(2)}%`}
                  sub="기간 내 최대 하락" color="text-loss" />
                {/* 거래당 평균 — 나눌 거래가 없으면 평균도 없다 */}
                <StatCard label="평균수익" value={avgReturnText(result)}
                  sub="거래당 평균"
                  color={unmeasurableColor(result) ?? pnlColor(result?.avg_return_pct ?? 0)} />
                <StatCard label="거래수" value={`${result?.trade_count ?? 0}건`}
                  sub={result?.sharpe != null ? `샤프 ${result.sharpe.toFixed(2)}` : undefined}
                  color="text-slate-200" />
              </div>

              {/* 위 두 칸의 `-` 가 무슨 뜻인지 — 설명 없는 `-` 는 고장으로 읽힌다 */}
              {noTradeStatNote(result) && (
                <div className="text-xxs text-slate-500 leading-relaxed">{noTradeStatNote(result)}</div>
              )}

              {/* "안 샀다" 다음에 고객이 할 일 — 기준까지 얼마나 모자랐는지.
                  근거가 없으면 백엔드가 `near_miss` 를 안 실어서 이 줄은 안 나온다. */}
              {nearMissText(result) && (
                <div className="text-xxs text-amber-300/80 leading-relaxed bg-navy-800 border border-navy-700 rounded-lg px-3 py-2">
                  {nearMissText(result)}
                </div>
              )}

              {/* 앞 구간 / 뒤 구간 — 위 숫자는 전 구간을 뭉친 값이라 '표본 안' 만 보여 준다.
                  잘 나온 결과일수록 의심할 근거가 화면에 없던 자리다. 판정은 `backtestHoldout`. */}
              {holdout.kind === 'ok' && holdout.front && holdout.back ? (
                <div className="bg-navy-800 border border-navy-700 rounded-lg px-3 py-2 space-y-2 finq-holdout-cq">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xxs text-slate-400 font-semibold">앞 구간 / 뒤 구간</span>
                    {holdout.splitDate && (
                      <span className="text-xxs text-slate-500 font-mono">{holdout.splitDate} 에서 자름</span>
                    )}
                  </div>
                  {/* ★좁고 큰글씨면 2열이 1열로 내려간다 — 공용 `HoldoutBlock` 과 같은 한 벌★
                      이 모달은 `w-[42.5rem]` 이라 지금 재 본 폭에서는 새지 않았지만, 같은
                      그림을 두 자리가 그리는데 한쪽만 안전장치를 달면 조용히 갈린다
                      (`holdoutCqParity.test.ts` 가 두 소스를 견준다). */}
                  <div className="grid grid-cols-2 gap-2 finq-holdout-grid">
                    {[holdout.front, holdout.back].map((seg) => (
                      <div key={seg.label} className="rounded-md bg-navy-900 border border-navy-700 px-2 py-1.5">
                        <div className="text-xxs text-slate-500">{seg.label} · {seg.tradeCount}건</div>
                        <div className={`text-sm font-mono ${seg.winRatePct === null ? 'text-slate-500' : 'text-slate-200'}`}>
                          {/* 거래 0건이면 승률은 0% 가 아니라 잴 수 없는 값이다(§178) */}
                          {seg.winRatePct === null ? '-' : `${seg.winRatePct}%`}
                        </div>
                        {/* ★이름표와 그 숫자는 한 줄에 둔다 — 공용 `HoldoutBlock` 과 같은 한 벌★ */}
                        <div className="text-xxs text-slate-500 whitespace-nowrap">
                          평균 {seg.avgReturnPct === null ? '-' : `${seg.avgReturnPct > 0 ? '+' : ''}${seg.avgReturnPct}%`}
                        </div>
                        {/* 누적 — 승률·평균이 못 보여 주는 것을 보여 준다. 작게 여러 번 벌고
                            크게 한 번 잃으면 승률은 높은데 여기가 마이너스다. */}
                        <div
                          className={`text-xxs font-mono whitespace-nowrap ${
                            seg.cumReturnPct === null ? 'text-slate-500' : pnlColor(seg.cumReturnPct)
                          }`}
                        >
                          누적 {seg.cumReturnPct === null ? '-' : `${seg.cumReturnPct > 0 ? '+' : ''}${seg.cumReturnPct.toFixed(2)}%`}
                        </div>
                        {/* ★낙폭·샤프 — 이 두 칸은 백엔드가 자산곡선에서 잰 값이다★
                            승률·평균·누적이 못 보여 주는 것을 보여 준다. 뒤 구간에서
                            낙폭만 깊어지는 규칙은 승률·누적이 멀쩡해도 고객이 못 버틴다.
                            못 받은 회(구버전 백엔드·못 가른 회)에는 ★0픽셀★ 이다(§178). */}
                        {(seg.mddPct !== null || seg.sharpe !== null) && (
                          <div className="text-xxs text-slate-500 font-mono">
                            {/* 쌍 둘이 각자 안 갈라진다 — 줄바꿈은 ⟪· 앞뒤⟫ 에서만 일어난다. */}
                            <span className="whitespace-nowrap">
                              낙폭 {seg.mddPct === null ? '-' : `-${seg.mddPct.toFixed(2)}%`}
                            </span>
                            {' · '}
                            <span className="whitespace-nowrap">
                              샤프 {seg.sharpe === null ? '-' : seg.sharpe.toFixed(2)}
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {holdout.note && (
                    <div className="text-xxs text-amber-300/80 leading-relaxed">{holdout.note}</div>
                  )}
                  {holdout.returnNote && (
                    <div className="text-xxs text-amber-300/80 leading-relaxed">{holdout.returnNote}</div>
                  )}
                  <div className="text-xxs text-slate-500 leading-relaxed">{HOLDOUT_SCOPE_NOTE}</div>
                </div>
              ) : holdout.note ? (
                <div className="text-xxs text-slate-500 leading-relaxed">{holdout.note}</div>
              ) : null}

              {/* 기간 메타 */}
              {result?.period && (
                <div className="text-xxs text-slate-500 font-mono">
                  {assetClassLabel(result?.asset_class)} {result?.symbol ?? ''} ·{' '}
                  {result.period.start ? String(result.period.start).slice(0, 10) : '-'} ~{' '}
                  {result.period.end ? String(result.period.end).slice(0, 10) : '-'} · {result.period.bars}봉 ({result.period.interval}){sourceNote ? ` · ${sourceNote}` : ''}
                </div>
              )}

              {/* 최근 체결 리스트 */}
              <div>
                <div className="text-xxs text-slate-400 font-semibold mb-2">
                  최근 체결 {recentTrades.length > 0 ? `(최신 ${recentTrades.length}건)` : ''}
                </div>
                {recentTrades.length === 0 ? (
                  <div className="bg-navy-800 border border-navy-700 rounded-lg px-3 py-4 text-center text-xxs text-slate-500">
                    기간 내 체결된 거래가 없습니다.
                  </div>
                ) : (
                  <div className="rounded-lg overflow-hidden border border-navy-700">
                    {/* 0.6875rem = 100% 에서 11px(0픽셀 변화). 위 카드가 rem 이라 145%·최악
                        내용에서도 필요폭 730.4 < 가용 920px — 접힘 0/192(조각 ㋿⁵⁹ 실측).
                        가격 칸에 통화를 붙인 뒤 다시 쟀다(조각 ⓐ-2‴ᵖᶜ⁷′ · 창폭 1280~1920 ×
                        배율 100~145% × 헤더 4종 = 64조합): 최악은 1280px·115% 로
                        (USDT) 588.9 · (달러) 589.3 < 가용 734 — 여유 145px, 접힘 0/64.
                        「(원)」은 필요폭이 **0픽셀** 늘었다(그 칸은 110,997,000 이 더 넓다). */}
                    <table className="w-full text-[0.6875rem] font-mono">
                      <thead>
                        <tr className="bg-navy-850 text-slate-500">
                          <th className="py-1.5 px-2 text-left font-medium">진입일</th>
                          <th className="py-1.5 px-2 text-left font-medium">청산일</th>
                          <th className="py-1.5 px-2 text-right font-medium">{backtestPriceHeader('진입가', result?.asset_class)}</th>
                          <th className="py-1.5 px-2 text-right font-medium">{backtestPriceHeader('청산가', result?.asset_class)}</th>
                          <th className="py-1.5 px-2 text-right font-medium">수익률</th>
                          <th className="py-1.5 px-2 text-right font-medium">보유</th>
                          <th className="py-1.5 px-2 text-center font-medium">청산</th>
                        </tr>
                      </thead>
                      <tbody>
                        {recentTrades.map((t, i) => (
                          <tr key={i} className="border-t border-navy-800 text-slate-300">
                            <td className="py-1 px-2 text-slate-500">{String(t.entry_date).slice(0, 10)}</td>
                            <td className="py-1 px-2 text-slate-500">{String(t.exit_date).slice(0, 10)}</td>
                            <td className="py-1 px-2 text-right">{fmtPrice(t.entry_price, result?.asset_class)}</td>
                            <td className="py-1 px-2 text-right">{fmtPrice(t.exit_price, result?.asset_class)}</td>
                            <td className={`py-1 px-2 text-right font-semibold ${pnlColor(t.pnl_pct)}`}>{fmtPct(t.pnl_pct)}</td>
                            <td className="py-1 px-2 text-right text-slate-500">{t.holding_days}일</td>
                            <td className="py-1 px-2 text-center text-slate-500">{exitReasonLabel(t.exit_reason)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {/* ★잘렸으면 잘렸다고 말한다★ 위 '거래수' 카드가 약속한 수만큼 표가 안 보이던 자리(§178). */}
                {tradeMore && (
                  <div className="mt-2 flex flex-col gap-1.5">
                    <div className="text-xxs text-slate-500">{tradeMore.note}</div>
                    {/* ★버튼은 «더 늘릴 것이 있을 때만» 선다(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹²⁾)★
                        여기(백테스트)는 서버 캡이 없어 `label` 이 `null` 인 회가 오지
                        않지만, 판정을 문구가 아니라 값으로 한다 — 갈래가 늘어난 날
                        「0건 더 보기」가 서는 자리를 만들지 않는다. */}
                    {tradeMore.label !== null && tradeMore.nextShown !== null && (
                      <button
                        onClick={() => setTradeRows(tradeMore.nextShown as number)}
                        className="w-full py-1.5 bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-xxs rounded-lg transition-colors"
                      >
                        {tradeMore.label}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* ── 고지 + 닫기 ── */}
        <div className="px-5 py-3 border-t border-navy-700 shrink-0 space-y-2.5">
          <p className="text-[0.625rem] text-slate-500 leading-relaxed">⚠️ {notice}</p>
          <div className="flex justify-end">
            <button
              onClick={onClose}
              className="px-5 py-2 bg-navy-800 hover:bg-navy-700 border border-navy-600 text-slate-300 text-sm rounded-lg transition-colors"
            >
              닫기
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function StatCard({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div className="bg-navy-800 rounded-xl p-3">
      <div className="text-xxs text-slate-500 mb-1">{label}</div>
      <div className={`text-sm font-bold font-mono ${color ?? 'text-slate-200'}`}>{value}</div>
      {sub && <div className="text-xxs text-slate-500 mt-0.5">{sub}</div>}
    </div>
  )
}
