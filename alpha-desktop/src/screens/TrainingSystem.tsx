/**
 * TrainingSystem — 트레이닝 시스템 (백테스트)
 *
 * 기간 선택 + 종목 입력 + 전략 파라미터 설정 → 결과 테이블
 * 원본 알파시스템 백테스트 파라미터와 동일
 */

import { useState, useCallback, useEffect, useRef } from 'react'
import { API_BASE } from '../lib/config'
import {
  toTrainingOutcome,
  httpFailureReason,
  networkFailureReason,
  timeoutFailureReason,
  TRAINING_REQUEST_TIMEOUT_MS,
  winRateText,
  progressPercent,
  progressLabel,
  summaryScopeLabel,
  resultOrderNote,
  failureCountLabel,
  failureOrderNote,
  backtestDaysFromRange,
  backtestRangeNote,
  splitEnteredCodes,
  unsendableFailureReason,
  duplicateMergeNotice,
  insertByInputOrder,
  type TrainingOutcome,
  type TrainingTrade,
} from '../lib/backtestRun'
import { buyAmountNote } from '../lib/backtestAmount'
import HoldoutBlock from '../components/common/HoldoutBlock'
import type { HoldoutState } from '../lib/backtestHoldout'
import { trainingHoldoutTally, TRAINING_HOLDOUT_TALLY_SCOPE } from '../lib/trainingHoldoutTally'
// ★손익은 `Math.round(v/10000)만` 이면 안 된다★ 이 화면의 기본 파라미터로는 한 거래
// 손익이 ≈4,166원이라 전부 `+0만` 으로 찍혔다(바로 옆 수익률은 `+5.00%`). 판정은
// 순수 함수에 있다 — `backtestProfitText`.
import { backtestProfitText, backtestProfitTitle } from '../lib/backtestProfitText'
import { ENTRY_SIGNAL_NOTE, dropTriggerNote, holdRatioNote, isAppliedBacktestParam, unappliedParamNote, unappliedParamSummary } from '../lib/backtestParamScope'

// ── 타입 ──────────────────────────────────────────────────────────────────────

interface BacktestParams {
  // 기간
  dateFrom: string
  dateTo: string
  // 종목 (최대 5개)
  stocks: string
  // 전략 파라미터 (원본 동일)
  pd_amt: number       // 종목당 투자금 (엔진의 initial_amount — 차수마다가 아니라 그 종목에 들어가는 전부)
  dgap: number         // 기준가 대비 하락% (차수 진입)
  limit_step: number   // 최대 차수
  target: number       // 목표수익률 %
  target_gravity: number  // 절반매도 기준
  cut: number          // 손절선 %
  bsec: number         // 분할매수 간격(초)
  bcnt: number         // 분할매수 횟수
  holdv: number        // 엔진의 hold_ratio — 목표 매도 때 **팔고 남길 비율(%)**. 0~100.
  multi_from: number   // N차부터 배수 적용
  multi_val: number    // 배수값
}

interface BacktestResult {
  shcode: string
  hname: string
  total_trades: number
  win_trades: number
  profit: number
  profit_rate: number
  max_drawdown: number
  total_invested: number
  cut_count: number
  detail: TrainingTrade[]
  /** 이 종목 하나를 앞 구간 / 뒤 구간으로 갈라 다시 잰 값(`TrainingRow.holdout`). */
  holdout: HoldoutState
}

/** 실행하지 못한 종목 — 숫자 대신 사유를 낸다(§178). */
interface BacktestFailure {
  shcode: string
  /** 아는 경우의 종목명. 모르면 코드와 같다. */
  hname: string
  reason: string
  /**
   * 이 줄이 대표하는 **종목 수**. 줄과 종목은 1:1 이 아니다 — 실행 전에 걸러진 줄은
   * 여러 코드를 한 줄로 묶고(`0059, 12345`), 입력이 비었을 때 뜨는 안내 줄은 0종목이다.
   * 머리줄이 '종목 N개' 를 정직하게 세려면 이 값이 필요하다(§178). 없으면 1로 본다.
   */
  count?: number
  /** 실행 전에 걸러져 맨 앞에 남은 줄인지 — 이 줄은 입력 순서를 매길 수 없다. */
  upfront?: boolean
}

// ── 컴포넌트 ──────────────────────────────────────────────────────────────────

const DEFAULT_PARAMS: BacktestParams = {
  dateFrom: '2025-01-01',
  dateTo: '2025-12-31',
  stocks: '005930\n000660\n035720',
  pd_amt: 500_000,
  dgap: 5.0,
  limit_step: 3,
  target: 5.0,
  target_gravity: 50,
  cut: -7.0,
  bsec: 10,
  bcnt: 10,
  // ★-3.0 에서 0 으로 옮겼다 — 결과 숫자는 한 값도 안 바뀐다★ 엔진의 매도 수량 하한
  // (`min(int(qty * (1 - h/100)), qty)`) 때문에 0 이하는 전부 전량매도로 같다.
  // 실측은 `backtestParamScope.holdRatioNote` 주석에 있다. 0 은 그 범위의 대표값이면서
  // 새로 연 0~100 범위 안에 있는 유일한 값이다.
  holdv: 0,
  multi_from: 3,
  multi_val: 4,
}

// 전략 파라미터 칸 — 화면이 그리는 목록이자 '몇 칸이 반영 안 되는지' 를 세는 목록이다.
// 한 곳에서만 정의해야 둘이 어긋나지 않는다.
const PARAM_FIELDS = [
  { key: 'pd_amt' as const, label: '종목당 투자금', suffix: '원', step: 100000, min: 100000 },
  // ★label 이 코드 이름이었다★ 엔진의 `drop_rate` 는 '평단가 대비 하락률' 이고
  // 1차에는 걸리지 않는다 — 무엇을 재는지는 칸 아래 dropTriggerNote 가 말한다.
  { key: 'dgap' as const, label: '추가 매수 하락률', suffix: '%', step: 0.5, min: 1 },
  { key: 'limit_step' as const, label: '최대 차수', suffix: '차', step: 1, min: 1, max: 10 },
  { key: 'target' as const, label: '목표수익률', suffix: '%', step: 0.5, min: 0.5 },
  { key: 'target_gravity' as const, label: '절반매도 기준', suffix: '%', step: 10, min: 0, max: 100 },
  { key: 'cut' as const, label: '손절선', suffix: '%', step: 0.5, max: 0 },
  { key: 'bsec' as const, label: '분할매수 간격', suffix: '초', step: 5, min: 1 },
  { key: 'bcnt' as const, label: '분할매수 횟수', suffix: '회', step: 1, min: 1 },
  // ★이름도 범위도 엔진이 실제로 하는 일로 맞췄다★ 예전엔 label 이 문자 그대로 'holdv',
  // 입력이 `max: 0` 이라 **넣을 수 있는 모든 값이 같은 결과**(전량매도)였다.
  // 엔진이 실제로 쓰는 0~100 을 열면 고객이 분할 익절을 백테스트로 잴 수 있다.
  { key: 'holdv' as const, label: '매도 후 남길 비율', suffix: '%', step: 10, min: 0, max: 100 },
  { key: 'multi_from' as const, label: '배수 시작 차수', suffix: '차', step: 1, min: 1 },
  { key: 'multi_val' as const, label: '배수값', suffix: '배', step: 1, min: 1 },
]

const PARAM_FIELD_KEYS = PARAM_FIELDS.map((f) => f.key)

// 거래 상세 내역 표 — 넓은 창의 표와 좁은 창의 카드가 같은 것을 쓴다(문구가 갈리지 않게).
// 칸은 엔진이 실제로 주는 것만 둔다: 백테스트 엔진(backtester.py)은 **매도 시점만** 기록하므로
// '매수가'는 구조적으로 언제나 0 이었고 '차수'는 1 로 고정돼 있었다 — 둘 다 뺐다.
// 대신 엔진이 매 거래에 담아 주는 수익률(pnl_pct)을 넣었다.
/** 좁은 카드 안의 라벨·값 한 줄. 값은 숫자 중간을 절대 끊지 않는다. */
function TradeStat({ label, value, className = '', title }: { label: string; value: string; className?: string; title?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-1">
      <span className="text-xxs text-slate-500 shrink-0">{label}</span>
      <span className={`text-xxs font-mono whitespace-nowrap ${className || 'text-slate-300'}`} title={title}>{value}</span>
    </div>
  )
}

function TradeDetailTable({ detail, narrow = false }: { detail: TrainingTrade[]; narrow?: boolean }) {
  if (detail.length === 0) {
    return (
      <div className="text-xxs text-slate-500 py-1">
        기간 안에 체결된 거래가 없습니다.
      </div>
    )
  }
  const caption = (
    <div className="text-xxs text-slate-500 mb-2">거래 상세 내역 (최근 {detail.length}건)</div>
  )

  // ★좁은 창에서는 6칸 표가 폭 안에 안 들어간다 — 실측(2026-08-28)★
  // 뜨는 자리: 트레이닝 플로팅 창(`ToolWindow.tsx:27` 최소 360px). 좁은 쪽 표 폭 =
  // 360 − 2(창 테두리) − 32(결과 영역 `p-4`, :517) − 24(카드 `px-3`) = **302px**.
  // 넣어야 하는 폭(`text-xxs`=12px, 모노 7.2px/자 · 한글 전각 12px):
  //   날짜 `2026-08-28` ~66 + 매도가 `1,609,000` 64.8 + 수량 `100,000` 50.4
  //   + 손익 `+1234만` 55.2 + 수익률 `+12.34%` 50.4 + 사유 `목표가` 36 = **322.8px**.
  //   (2026-09-02 · 조각 ㋔¹⁷ — 손익 칸이 `+1,234.5만원` 으로 넓어졌다: 8×7.2 + 2×12 =
  //    **81.6px**. 6칸 합계는 349.2px 이 되어 좁은 쪽 302px 을 더 크게 넘는다 —
  //    아래 카드 분기가 그래서 더 필요해졌지, 덜 필요해지지 않았다.)
  // (매도가는 지어낸 값이 아니다 — `fdr.DataReader('207940')` 로 잰 실제 일봉 종가
  //  최대 1,609,000 이다. 엔진이 `float(row['Close'])` 를 그대로 준다.)
  // 게다가 이 표는 셀에 가로 padding 이 없어(`py-1` 뿐) 폭이 모자라면 칸이 min-content 로
  // 붙는다 — 우측정렬 숫자 둘이 **0px 간격으로 맞닿아** `1,609,000100,000` 으로 읽힌다(§178).
  // 부모가 `overflow-y-auto`(:517)라 CSS 상 가로도 auto 가 되어 가로 스크롤로 덮여 있었다.
  // → 이 백로그 항목이 지시한 대로 스크롤로 덮지 않고 **칸을 줄이고 줄을 나눈다.**
  // 값은 하나도 빼지 않았다(날짜·매도가·수량·손익·수익률·사유 여섯 개 그대로).
  if (narrow) {
    return (
      <>
        {caption}
        <div className="flex flex-col gap-1.5">
          {detail.map((d, i) => (
            <div key={i} className="rounded-lg bg-navy-800/60 px-2 py-1.5">
              <div className="flex items-baseline gap-1.5">
                <span className="text-xxs text-slate-400 whitespace-nowrap">{d.date}</span>
                <span className={`ml-auto text-xxs shrink-0 ${d.reason === '목표가' ? 'text-profit' : 'text-loss'}`}>
                  {d.reason}
                </span>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5">
                <TradeStat label="매도가" value={d.sell_price.toLocaleString()} />
                <TradeStat label="수량" value={d.qty.toLocaleString()} />
                <TradeStat
                  label="손익"
                  value={backtestProfitText(d.profit)}
                  title={backtestProfitTitle(d.profit)}
                  className={`font-bold ${d.profit >= 0 ? 'text-profit' : 'text-loss'}`}
                />
                <TradeStat
                  label="수익률"
                  value={`${d.pnl_pct >= 0 ? '+' : ''}${d.pnl_pct.toFixed(2)}%`}
                  className={d.pnl_pct >= 0 ? 'text-profit' : 'text-loss'}
                />
              </div>
            </div>
          ))}
        </div>
      </>
    )
  }

  return (
    <>
      {caption}
      <table className="w-full text-xxs">
        <thead>
          <tr className="text-slate-600 border-b border-navy-700">
            <th className="text-left py-1">날짜</th>
            <th className="text-right py-1">매도가</th>
            <th className="text-right py-1">수량</th>
            <th className="text-right py-1">손익</th>
            <th className="text-right py-1">수익률</th>
            <th className="text-right py-1">사유</th>
          </tr>
        </thead>
        <tbody>
          {detail.map((d, i) => (
            <tr key={i} className="border-b border-navy-800">
              <td className="text-slate-400 py-1">{d.date}</td>
              <td className="text-right font-mono text-slate-300">{d.sell_price.toLocaleString()}</td>
              <td className="text-right font-mono text-slate-300">{d.qty.toLocaleString()}</td>
              <td
                className={`text-right font-mono font-bold ${d.profit >= 0 ? 'text-profit' : 'text-loss'}`}
                title={backtestProfitTitle(d.profit)}
              >
                {backtestProfitText(d.profit)}
              </td>
              <td className={`text-right font-mono ${d.pnl_pct >= 0 ? 'text-profit' : 'text-loss'}`}>
                {d.pnl_pct >= 0 ? '+' : ''}{d.pnl_pct.toFixed(2)}%
              </td>
              <td className={`text-right ${d.reason === '목표가' ? 'text-profit' : 'text-loss'}`}>
                {d.reason}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

export default function TrainingSystem() {
  const [params, setParams] = useState<BacktestParams>(DEFAULT_PARAMS)
  const [results, setResults] = useState<BacktestResult[]>([])
  const [failures, setFailures] = useState<BacktestFailure[]>([])
  // 중복을 합쳤다는 안내. 실행은 됐으므로 '결과를 내지 못한 종목' 상자에 넣지 않는다.
  const [mergeNotice, setMergeNotice] = useState('')
  const [running, setRunning] = useState(false)
  const [activeDetail, setActiveDetail] = useState<string | null>(null)
  // 진행은 **끝난 종목 수**로만 센다(§178). 예전에는 200ms 마다 +7 씩 올리는 타이머라
  // 2.6초면 90 에 닿고 종목이 몇 개 끝났든 거기 머물렀다 — 진행이 아니라 애니메이션이었다.
  const [doneCount, setDoneCount] = useState(0)
  const [totalCount, setTotalCount] = useState(0)
  const progress = progressPercent(doneCount, totalCount)

  // 한 번에 실행하는 종목 수 상한. 종목마다 백엔드 요청이 하나씩 나간다.
  const MAX_CODES = 10

  const handleRun = useCallback(async () => {
    if (running) return
    setRunning(true)
    setResults([])
    setFailures([])
    setMergeNotice('')
    setDoneCount(0)

    // ★기준이 길이에서 모양으로 바뀌었다(2026-08-28 실측)★ 예전 `s.length >= 5` 는
    // 실제로 결과가 나오는 `AAPL`·`TSLA`·`F`·`KO`(84봉 확인)를 막고, 한 번도 결과를
    // 낸 적 없는 `12345`·`00593`(전부 404)은 백엔드까지 보내 고객을 기다리게 했다.
    // 이제 숫자만이면 6자리를 요구하고, 글자가 섞였으면 길이를 보지 않는다.
    const { codes, unsendable, overLimit, duplicates, entered } = splitEnteredCodes(
      params.stocks,
      MAX_CODES,
    )
    setTotalCount(codes.length)

    // ★같은 종목을 두 번 적으면 두 번 돌았다★ 결과 표에 똑같은 줄이 둘 생기고 상한도
    // 두 칸을 먹었다. 이제 한 번만 돌리되, 합쳤다는 사실을 숨기지 않는다(§178).
    setMergeNotice(duplicateMergeNotice(duplicates))

    // 실행 전에 이미 아는 사유는 기다릴 것 없이 먼저 띄운다.
    const upfront: BacktestFailure[] = []
    if (entered === 0) {
      upfront.push({
        shcode: '-',
        hname: '-',
        reason: '종목 코드를 입력한 뒤 실행해 주세요 (예: 005930 · AAPL).',
        // 한 종목도 안 적힌 것을 '1개' 로 세지 않는다 — 안내 줄이지 종목이 아니다.
        count: 0,
        upfront: true,
      })
    }
    // ★못 보낸 이유가 다르면 다른 줄로 말한다★ 자릿수가 틀린 국내 코드와 종목코드로
    // 읽을 수 없는 글자는 고객이 할 일이 다르다 — 한 문장으로 뭉뚱그리지 않는다.
    if (unsendable.length > 0) {
      const grouped = new Map<string, string[]>()
      for (const token of unsendable) {
        const reason = unsendableFailureReason(token)
        grouped.set(reason, [...(grouped.get(reason) || []), token])
      }
      for (const [reason, tokens] of grouped) {
        upfront.push({
          shcode: tokens.join(', '),
          hname: tokens.join(', '),
          reason,
          // 한 줄에 묶었어도 못 낸 종목은 묶인 개수만큼이다.
          count: tokens.length,
          upfront: true,
        })
      }
    }
    if (overLimit.length > 0) {
      upfront.push({
        shcode: overLimit.join(', '),
        hname: overLimit.join(', '),
        reason: `한 번에 ${MAX_CODES}개까지 실행합니다 — 이 종목들은 실행하지 않았습니다.`,
        count: overLimit.length,
        upfront: true,
      })
    }
    if (upfront.length > 0) setFailures(upfront)

    // ★기간 설정이 여기서 처음으로 요청에 실린다★ 예전에는 `days: 60` 이 상수로
    // 박혀 있어, 고객이 시작일을 언제로 잡든 결과는 최근 60일이었다(§178).
    // 백엔드가 받는 것은 기간이 아니라 '오늘로부터 며칠 전까지' 하나뿐이다 —
    // 시작일만 반영되고 종료일은 못 반영한다. 그 사실은 기간 칸 아래에서 밝힌다.
    const backtestDays = backtestDaysFromRange(params.dateFrom, new Date())

    // ★종목마다 따로 돌린다★ 예전에는 첫 종목 하나만 백엔드에 보내고 그 결과를
    // 나머지 종목 이름에 그대로 복사했다 — 000660 자리에 005930 의 성과가 찍혔다(§178).
    const runOne = async (code: string): Promise<TrainingOutcome> => {
        // ★한 종목이 멈춰도 나머지는 나온다★ fetch 는 스스로 끊지 않으므로
        // 종목마다 상한을 걸어 둔다 — 안 그러면 그 종목의 줄이 끝내 안 뜨고
        // [실행] 버튼도 영영 잠긴 채로 남는다.
        const ctrl = new AbortController()
        let timedOut = false
        const timer = window.setTimeout(() => {
          timedOut = true
          ctrl.abort()
        }, TRAINING_REQUEST_TIMEOUT_MS)
        try {
          const r = await fetch(`${API_BASE}/api/backtest/run`, {
            method: 'POST',
            signal: ctrl.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              stock_code: code,
              days: backtestDays,
              drop_rate: params.dgap,
              multiplier: params.multi_val,
              max_rounds: params.limit_step,
              target_rate: params.target,
              stop_loss: params.cut,
              hold_ratio: params.holdv,
              split_count: params.bcnt,
              initial_amount: params.pd_amt,
            }),
          })
          // 응답을 못 받았으면 이름도 못 받은 것이다 — 코드를 그대로 쓴다.
          if (!r.ok) {
            return { ok: false, shcode: code, hname: code, reason: httpFailureReason(r.status) }
          }
          return toTrainingOutcome(code, await r.json())
        } catch {
          // ★목업으로 떨어뜨리지 않는다★ 서버에 못 닿았으면 숫자가 아니라 사유를 낸다.
          // 상한에 걸린 것과 못 닿은 것은 고객이 할 일이 다르므로 갈라서 말한다.
          const reason = timedOut ? timeoutFailureReason() : networkFailureReason()
          return { ok: false, shcode: code, hname: code, reason }
        } finally {
          window.clearTimeout(timer)
        }
    }

    // ★도착하는 대로 그리되, 자리는 입력한 순서다★ 예전에는 `Promise.all` 이 다 끝난
    // 뒤에야 한꺼번에 그려서, 느린 한 종목 때문에 이미 끝난 종목의 결과도 화면에 못
    // 나왔다. 그래서 도착하는 대로 뒤에 붙이게 바꿨는데, 이번에는 빠른 종목이 위로
    // 올라와 **같은 종목 묶음을 두 번 돌리면 표의 줄 순서가 매번 달라졌다** — 두 실행을
    // 나란히 놓고 비교할 수가 없었다. 이제 도착한 줄을 입력 순서 자리에 끼워 넣는다.
    await Promise.all(
      codes.map(async (code) => {
        const o = await runOne(code)
        if (o.ok) {
          const row = { ...o.row, total_invested: params.pd_amt }
          setResults((rows) => insertByInputOrder(rows, row, codes))
        } else {
          const fail = { shcode: o.shcode, hname: o.hname, reason: o.reason }
          setFailures((fails) => insertByInputOrder(fails, fail, codes))
        }
        setDoneCount((d) => d + 1)
      }),
    )

    setRunning(false)
  }, [params, running])

  const setParam = <K extends keyof BacktestParams>(key: K, value: BacktestParams[K]) => {
    setParams((p) => ({ ...p, [key]: value }))
  }

  // ── 좁은 창 판정 ────────────────────────────────────────────────────────────
  // 이 화면은 매매탭(전폭)만이 아니라 부가서비스 플로팅 창(ToolWindowHost)에도 뜨고,
  // 그 창은 가로 360px 까지 줄어든다(ToolWindow.tsx `Math.max(360, ...)`).
  // 좌측 파라미터 열이 `w-64`(256px) 고정이라 창을 좁히면 우측 결과 영역이 100px 남짓만
  // 남아 요약 4칸·성과표 7칸이 통째로 가로 스크롤 밖으로 밀려났다.
  // 2 (창 테두리) + 256 (파라미터 열) + 1 (border-r) + 32 (p-4) + 요약 4칸 440 = 731
  // → 여유를 두고 760px. 그 아래에서는 가로 스크롤로 덮지 않고 칸 수를 줄여 폭 안에 넣는다.
  const NARROW_W = 760
  const rootRef = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0
      if (w > 0) setNarrow(w < NARROW_W)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const scopeLabel = summaryScopeLabel(running, results.length, totalCount)
  const orderNote = resultOrderNote(running, totalCount)
  // ★상자의 머리줄은 줄 수가 아니라 종목 수를 센다★ 묶음 줄 하나가 여러 종목이다.
  const failureLabel = failureCountLabel(failures)
  const failureUpfront = failures.filter((f) => f.upfront).length
  const failureOrder = failureOrderNote(running, failures.length - failureUpfront, failureUpfront)
  const totalProfit = results.reduce((s, r) => s + r.profit, 0)
  const totalInvested = results.reduce((s, r) => s + r.total_invested, 0)
  const totalProfitRate = totalInvested > 0 ? (totalProfit / totalInvested) * 100 : 0
  const totalWin = results.reduce((s, r) => s + r.win_trades, 0)
  const totalTrades = results.reduce((s, r) => s + r.total_trades, 0)
  // ★요약 4칸은 전 구간을 뭉친 값이라 '표본 안' 만 보여 준다★ 앞/뒤 비교는 종목을
  // 하나씩 펴야 보였다 — 종목이 서른이면 서른 번 펴야 뒤 구간에서 무너진 것이 있는지
  // 알 수 있었다. 표 전체를 한 날짜로 가르는 것은 종목마다 구간이 달라 틀린 수라,
  // 종목마다 이미 갈라 둔 판정을 **세기만** 한다(판정 0줄 변경).
  const holdoutTally = trainingHoldoutTally(results.map((r) => r.holdout))

  return (
    <div ref={rootRef} className="flex flex-col h-full bg-navy-950 overflow-hidden">

      {/* ── 헤더 ───────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-navy-800 shrink-0">
        <div>
          <h1 className="text-base font-bold text-slate-200">📊 트레이닝 시스템</h1>
          <p className="text-xxs text-slate-500">전략 백테스트 — 과거 데이터 기반 성과 분석</p>
        </div>
        <button
          onClick={handleRun}
          disabled={running}
          className="flex items-center gap-2 px-4 py-2 bg-alpha-500 hover:bg-alpha-600 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
        >
          {running ? (
            <>
              <svg className="animate-spin w-3.5 h-3.5" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              분석 중...
            </>
          ) : (
            <>▶ 백테스트 실행</>
          )}
        </button>
      </div>

      <div className={`flex-1 flex overflow-hidden ${narrow ? 'flex-col' : ''}`}>

        {/* ── 좌측 파라미터 패널 ──────────────────────────── */}
        <div
          className={`overflow-y-auto p-3 space-y-4 shrink-0 ${
            narrow ? 'w-full max-h-[45%] border-b border-navy-800' : 'w-64 border-r border-navy-800'
          }`}
        >

          {/* 기간 설정 */}
          <div>
            <div className="text-xxs font-semibold text-slate-400 mb-2 uppercase tracking-wider">기간 설정</div>
            <div className="space-y-2">
              {(['dateFrom', 'dateTo'] as const).map((key) => (
                <div key={key}>
                  <label className="text-xxs text-slate-500 mb-1 block">{key === 'dateFrom' ? '시작일' : '종료일'}</label>
                  <input
                    type="date"
                    value={params[key]}
                    onChange={(e) => setParam(key, e.target.value)}
                    className="w-full bg-navy-800 border border-navy-600 rounded-lg px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
              ))}
            </div>
            {/* ★적힌 기간과 실제로 도는 구간이 다르면 그 차이를 밝힌다★
                종료일은 백엔드가 지원하지 않아 결과는 언제나 오늘까지다. */}
            <div className="text-xxs text-slate-500 mt-1.5 leading-relaxed">
              {backtestRangeNote(params.dateFrom, params.dateTo, new Date())}
            </div>
          </div>

          {/* 종목 입력 */}
          <div>
            <div className="text-xxs font-semibold text-slate-400 mb-2 uppercase tracking-wider">종목 코드</div>
            <textarea
              value={params.stocks}
              onChange={(e) => setParam('stocks', e.target.value)}
              placeholder="005930&#10;000660&#10;035720"
              rows={4}
              className="w-full bg-navy-800 border border-navy-600 rounded-lg px-2 py-1.5 text-xs text-slate-200 font-mono placeholder-slate-600 focus:outline-none focus:border-blue-500 resize-none transition-colors"
            />
            <div className="text-xxs text-slate-600 mt-1">줄바꿈 또는 쉼표로 구분 (최대 10개)</div>
          </div>

          {/* 전략 파라미터 */}
          <div>
            <div className="text-xxs font-semibold text-slate-400 mb-2 uppercase tracking-wider">전략 파라미터</div>
            {/* ★11칸 중 어느 칸도 '언제 사는지' 를 정하지 않는다★ 진입 신호는 엔진에
                고정돼 있고 요청 body 에는 진입 조건을 담을 자리조차 없다. 결과를
                자기 전략의 승률로 읽기 전에 무엇으로 산 숫자인지 알아야 한다(§178). */}
            <div className="text-xxs text-amber-500/90 mb-2 leading-relaxed">
              {ENTRY_SIGNAL_NOTE}
            </div>
            {/* ★칸을 하나하나 눌러 보기 전에 알 수 있어야 한다★ 이 11칸 중 4칸은 백테스트
                결과를 한 값도 바꾸지 않는다 — 그 사실을 목록 위에서 먼저 말한다(§178). */}
            {unappliedParamSummary(PARAM_FIELD_KEYS) !== '' && (
              <div className="text-xxs text-amber-500/90 mb-2 leading-relaxed">
                {unappliedParamSummary(PARAM_FIELD_KEYS)}
              </div>
            )}
            <div className="space-y-2">
              {PARAM_FIELDS.map(({ key, label, suffix, step, min, max }) => {
                const applied = isAppliedBacktestParam(key)
                return (
                <div key={key}>
                  <label className={`text-xxs mb-1 block ${applied ? 'text-slate-500' : 'text-slate-600'}`}>{label}</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      value={params[key] as number}
                      step={step}
                      min={min}
                      max={max}
                      onChange={(e) => setParam(key, parseFloat(e.target.value) || 0)}
                      className={`flex-1 bg-navy-800 border rounded-lg px-2 py-1 text-xs font-mono focus:outline-none focus:border-blue-500 transition-colors ${applied ? 'border-navy-600 text-slate-200' : 'border-navy-700 text-slate-500'}`}
                    />
                    <span className="text-xxs text-slate-500 shrink-0 w-4">{suffix}</span>
                  </div>
                  {/* ★이 칸이 무엇인지 숫자로 밝힌다★ 엔진은 이 금액을 `initial_amount`(종목당 총
                      자본금)으로 받아 `initial_amount / max_rounds * multiplier` 로 나눴다 —
                      '1회 매수금액'이 아니다(§178). */}
                  {key === 'pd_amt' && (
                    <div className="text-xxs text-slate-500 mt-1 leading-relaxed">
                      {buyAmountNote(params.pd_amt, params.limit_step, params.multi_val)}
                    </div>
                  )}
                  {/* ★무엇을 기준으로 재는 하락률인지 그 자리에서 말한다★ 평단가 기준이고
                      1차에는 아예 걸리지 않는다 — "5% 내려야 산다" 로 읽으면 틀린다. */}
                  {key === 'dgap' && dropTriggerNote(params.dgap) !== '' && (
                    <div className="text-xxs text-slate-500 mt-1 leading-relaxed">
                      {dropTriggerNote(params.dgap)}
                    </div>
                  )}
                  {/* ★이 칸이 지금 값으로 무엇을 하는지 그 자리에서 말한다★ 0 은 전량매도,
                      1~99 는 분할 익절, 100 은 매도 없음 — 범위를 연 이상 어느 쪽인지
                      고객이 돌려 보기 전에 알아야 한다(§178). */}
                  {key === 'holdv' && holdRatioNote(params.holdv) !== '' && (
                    <div className="text-xxs text-slate-500 mt-1 leading-relaxed">
                      {holdRatioNote(params.holdv)}
                    </div>
                  )}
                  {/* ★튜닝하고 있다고 믿게 두지 않는다★ 값은 그대로 둔다(막지 않는다) —
                      바꿔도 결과가 안 달라진다는 사실만 그 자리에서 말한다. */}
                  {!applied && (
                    <div className="text-xxs text-amber-500/90 mt-1 leading-relaxed">
                      {unappliedParamNote(key)}
                    </div>
                  )}
                </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* ── 우측 결과 영역 ───────────────────────────────── */}
        <div className="flex-1 overflow-y-auto p-4">

          {/* 진행 바 */}
          {running && (
            <div className="mb-4">
              <div className="flex justify-between text-xxs text-slate-500 mb-1">
                <span>{progressLabel(doneCount, totalCount)}</span>
                <span>{progress}%</span>
              </div>
              <div className="h-1.5 bg-navy-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-500 rounded-full transition-all duration-200"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* 결과 없음 — 아직 실행 전 */}
          {!running && results.length === 0 && failures.length === 0 && !mergeNotice && (
            <div className="flex flex-col items-center justify-center h-full text-slate-600 gap-3">
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1">
                <polyline points="22,12 18,12 15,21 9,3 6,12 2,12" />
              </svg>
              <div className="text-sm">파라미터를 설정하고 백테스트를 실행하세요</div>
            </div>
          )}

          {/* 중복을 합쳤다는 안내 — 실행은 됐다. 실패 상자와 섞지 않는다. */}
          {mergeNotice && (
            <div className="mb-3 rounded-lg border border-navy-700 bg-navy-800/40 px-3 py-2 text-xxs text-slate-400">
              {mergeNotice}
            </div>
          )}

          {/* 실행하지 못한 종목 — §178: 숫자를 지어내지 않고 사유를 그대로 말한다.
              실행 중에도 띄운다 — 이미 사유가 정해진 종목을 끝까지 숨길 이유가 없다. */}
          {failures.length > 0 && (
            <div className="mb-4 rounded-xl border border-navy-700 bg-navy-800/60 overflow-hidden">
              <div className="px-3 py-2 border-b border-navy-700">
                <div className="text-xs font-semibold text-slate-300">{failureLabel}</div>
                {/* ★어디부터 입력 순서인지 밝힌다★ 맨 앞 묶음 줄은 입력 순서가 아니다 —
                    결과 표와 같은 문구를 그대로 붙이면 그 줄에는 거짓이 된다(§178). */}
                {failureOrder && (
                  <div className="mt-0.5 text-xxs font-normal text-slate-500">{failureOrder}</div>
                )}
              </div>
              <div className="divide-y divide-navy-700/50">
                {failures.map((f, i) => (
                  <div key={`${f.shcode}-${i}`} className="px-3 py-2">
                    {f.hname !== f.shcode && (
                      <div className="text-xs font-medium text-slate-200 break-all">{f.hname}</div>
                    )}
                    <div className="text-xs font-mono text-slate-300 break-all">{f.shcode}</div>
                    <div className="text-xxs text-slate-500 mt-0.5">{f.reason}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 결과 요약 */}
          {results.length > 0 && (
            <>
              {/* ★이 4칸이 몇 종목을 더한 값인지 밝힌다★ 실행 중에는 도착한 종목만
                  더해지므로 값이 오르내린다 — 그걸 최종값으로 읽지 않게 한다(§178).
                  다 끝났는데 사유로 빠진 종목이 있으면 그 사실도 여기서 말한다. */}
              {scopeLabel && (
                <div className="mb-2 text-xxs text-slate-400">{scopeLabel}</div>
              )}
              <div className={`grid gap-2 mb-4 ${narrow ? 'grid-cols-2' : 'grid-cols-4'}`}>
                {[
                  { label: '총 손익', value: backtestProfitText(totalProfit), title: backtestProfitTitle(totalProfit), color: totalProfit >= 0 ? 'text-profit' : 'text-loss' },
                  { label: '수익률', value: `${totalProfitRate >= 0 ? '+' : ''}${totalProfitRate.toFixed(2)}%`, color: totalProfitRate >= 0 ? 'text-profit' : 'text-loss' },
                  { label: '승률', value: `${totalTrades > 0 ? ((totalWin / totalTrades) * 100).toFixed(1) : 0}%`, color: 'text-slate-200' },
                  { label: '거래수', value: `${totalTrades}건`, color: 'text-slate-200' },
                ].map(({ label, value, color, title }) => (
                  <div key={label} className="bg-navy-800 rounded-xl p-3 text-center">
                    <div className="text-xxs text-slate-500 mb-1">{label}</div>
                    <div className={`text-sm font-bold font-mono ${color}`} title={title}>{value}</div>
                  </div>
                ))}
              </div>

              {/* 앞/뒤 구간 종목 세기 — 위 4칸으로는 '과거에만 맞는 규칙' 을 의심할
                  근거가 화면에 없다. 종목을 펴지 않고도 뒤 구간에서 갈린 종목이 몇
                  개인지 여기서 읽는다. ★한쪽으로 밀지 않는다★ 나빠진 쪽만이 아니라
                  좋아진 쪽도 같은 잣대로 센다. */}
              {holdoutTally && (
                <div className="bg-navy-800/60 rounded-xl px-3 py-2 mb-4">
                  <div className="text-xxs text-slate-300 leading-relaxed">{holdoutTally.note}</div>
                  <div className="text-xxs text-slate-500 leading-relaxed mt-1">{TRAINING_HOLDOUT_TALLY_SCOPE}</div>
                </div>
              )}

              {/* 종목별 성과 — 좁은 창에서는 표 7칸(약 448px)이 폭 안에 안 들어간다.
                  가로 스크롤로 덮지 않고 종목마다 줄을 나눠 카드로 쌓는다. 값은 하나도 안 뺐다. */}
              {narrow && (
                <div className="mb-4 flex flex-col gap-1.5">
                  <div>
                    <div className="text-xs font-semibold text-slate-300">종목별 성과</div>
                    {/* ★줄이 왜 그 자리에 있는지 말한다★ 입력 순서로 앉히기만 하고
                        말하지 않으면, 실행 중에 앞선 종목이 늦게 도착할 때 보고 있던
                        줄이 아래로 밀리는 이유를 고객이 알 수 없다. */}
                    {orderNote && (
                      <div className="text-xxs text-slate-500 mt-0.5 leading-relaxed">{orderNote}</div>
                    )}
                  </div>
                  {results.map((r) => (
                    <div key={r.shcode} className="bg-navy-800 rounded-xl overflow-hidden">
                      <div
                        className="px-3 py-2 cursor-pointer hover:bg-navy-700/30 transition-colors"
                        onClick={() => setActiveDetail(activeDetail === r.shcode ? null : r.shcode)}
                      >
                        <div className="flex items-baseline gap-1.5">
                          {/* 창을 좁히고 큰글씨를 켜면 이 줄에서 줄어들 수 있는 칸은 이름 하나뿐이다
                              (종목코드·펼침표시는 `shrink-0`). 이 화면은 `ToolWindowHost:19` 플로팅
                              창이라 `ToolWindow:27` 이 360px 까지 드래그를 허용한다 — 실측(창폭 6종 ×
                              배율 4 × 굵기 2 × 종목 4종 = 192행)에서 창360·145% 두 행이 10.6px 잘려
                              `블리츠웨이엔터테인먼트` 의 끝글자가 안 보였는데 `title` 이 없어 hover
                              로도 못 읽었다. 칸이 0 이 되는 구간은 없으므로(최소 182.4px) 폭은
                              안 건드리고 hover 로 끝까지 읽히게만 한다. */}
                          <span className="text-xs font-medium text-slate-200 truncate min-w-0" title={r.hname}>{r.hname}</span>
                          <span className="text-xxs text-slate-600 font-mono shrink-0">{r.shcode}</span>
                          <span className="ml-auto text-xs text-slate-600 shrink-0">
                            {activeDetail === r.shcode ? '▲' : '▼'}
                          </span>
                        </div>
                        <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5">
                          <div className="flex items-baseline justify-between gap-1">
                            <span className="text-xxs text-slate-500 shrink-0">손익</span>
                            <span
                              className={`text-xxs font-mono font-bold whitespace-nowrap ${r.profit >= 0 ? 'text-profit' : 'text-loss'}`}
                              title={backtestProfitTitle(r.profit)}
                            >
                              {backtestProfitText(r.profit)}
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between gap-1">
                            <span className="text-xxs text-slate-500 shrink-0">수익률</span>
                            <span className={`text-xxs font-mono whitespace-nowrap ${r.profit_rate >= 0 ? 'text-profit' : 'text-loss'}`}>
                              {r.profit_rate >= 0 ? '+' : ''}{r.profit_rate.toFixed(2)}%
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between gap-1">
                            <span className="text-xxs text-slate-500 shrink-0">거래</span>
                            <span className="text-xxs text-slate-300 whitespace-nowrap">{r.total_trades}</span>
                          </div>
                          <div className="flex items-baseline justify-between gap-1">
                            <span className="text-xxs text-slate-500 shrink-0">승률</span>
                            <span className="text-xxs text-slate-300 whitespace-nowrap">
                              {winRateText(r.win_trades, r.total_trades)}
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between gap-1">
                            <span className="text-xxs text-slate-500 shrink-0">손절</span>
                            <span className="text-xxs text-loss whitespace-nowrap">{r.cut_count}건</span>
                          </div>
                        </div>
                      </div>
                      {activeDetail === r.shcode && (
                        <div className="bg-navy-900/50 px-3 py-2 space-y-2">
                          {/* 앞 구간 / 뒤 구간 — 위 요약은 전 구간을 뭉친 값이라 '표본 안' 만
                              보여 준다. 매매화면 백테스트와 **같은 잣대·같은 그림**이다. */}
                          <HoldoutBlock state={r.holdout} />
                          <TradeDetailTable detail={r.detail} narrow />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* 종목별 결과 테이블 — 넓을 때 */}
              {!narrow && (
                <div className="bg-navy-800 rounded-xl overflow-hidden mb-4">
                  <div className="px-3 py-2 border-b border-navy-700">
                    <span className="text-xs font-semibold text-slate-300">종목별 성과</span>
                    {/* 위 카드 목록과 같은 문구 — 좁은 창과 넓은 창이 다른 말을 하지 않는다. */}
                    {orderNote && (
                      <div className="text-xxs text-slate-500 mt-0.5 leading-relaxed">{orderNote}</div>
                    )}
                  </div>
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-navy-700 text-xxs text-slate-500">
                        <th className="text-left px-3 py-2">종목</th>
                        <th className="text-right px-3 py-2">거래</th>
                        <th className="text-right px-3 py-2">승률</th>
                        <th className="text-right px-3 py-2">손익</th>
                        <th className="text-right px-3 py-2">수익률</th>
                        <th className="text-right px-3 py-2">손절</th>
                        <th className="px-3 py-2"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {results.map((r) => (
                        <>
                          <tr
                            key={r.shcode}
                            className="border-b border-navy-700/50 hover:bg-navy-700/30 cursor-pointer transition-colors"
                            onClick={() => setActiveDetail(activeDetail === r.shcode ? null : r.shcode)}
                          >
                            <td className="px-3 py-2">
                              <div className="text-xs font-medium text-slate-200">{r.hname}</div>
                              <div className="text-xxs text-slate-600 font-mono">{r.shcode}</div>
                            </td>
                            <td className="text-right px-3 py-2 text-xs text-slate-300">{r.total_trades}</td>
                            <td className="text-right px-3 py-2 text-xs text-slate-300">
                              {winRateText(r.win_trades, r.total_trades)}
                            </td>
                            <td
                              className={`text-right px-3 py-2 text-xs font-mono font-bold ${r.profit >= 0 ? 'text-profit' : 'text-loss'}`}
                              title={backtestProfitTitle(r.profit)}
                            >
                              {backtestProfitText(r.profit)}
                            </td>
                            <td className={`text-right px-3 py-2 text-xs font-mono ${r.profit_rate >= 0 ? 'text-profit' : 'text-loss'}`}>
                              {r.profit_rate >= 0 ? '+' : ''}{r.profit_rate.toFixed(2)}%
                            </td>
                            <td className="text-right px-3 py-2 text-xs text-loss">{r.cut_count}건</td>
                            <td className="px-3 py-2 text-slate-600 text-xs">
                              {activeDetail === r.shcode ? '▲' : '▼'}
                            </td>
                          </tr>
                          {activeDetail === r.shcode && (
                            <tr key={`detail-${r.shcode}`} className="bg-navy-900/50">
                              <td colSpan={7} className="px-3 py-2">
                                {/* 좁은 창과 같은 것을 같은 자리에 — 두 쪽이 다른 말을 하지 않는다. */}
                                <div className="space-y-2">
                                  <HoldoutBlock state={r.holdout} />
                                  <TradeDetailTable detail={r.detail} />
                                </div>
                              </td>
                            </tr>
                          )}
                        </>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
