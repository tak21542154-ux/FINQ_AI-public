/**
 * launchOverview — 매일 1회 뜨는 '오늘의 매매 시작' 창(DailyLaunchModal)의
 * 포트폴리오 개요가 **측정한 값만** 말하게 하는 판정 한 벌.
 *
 * 왜 있나(2026-08-28 실측):
 * - `TradingInstance.todayProfit` 을 실제로 채우는 곳은 `useBackendWS.handleInstanceSync`
 *   (백엔드 `instance_sync` broadcast, 1~3초 주기) **하나뿐**이다. 나머지 생성 경로
 *   (`Step2Broker`·`InstanceAddModal`·`useInstanceHydrate`)는 전부 `0` 으로 시작하고,
 *   `useAppStore` 의 persist `partialize` 는 `instanceOrder`·`favoriteInstanceIds` 만
 *   담으므로 **앱을 켤 때마다 0 에서 다시 시작한다.**
 * - 그런데 이 창은 로그인 직후(`screen === 'main'`) 바로 뜬다. 즉 스냅샷이 오기 전
 *   화면에는 오늘 손익이 **초록 `+0`** 으로 찍혔다 — 재 본 적 없는 숫자를 집계 결과처럼
 *   보여 준 것이다(§178). 고객은 그것을 확인하고 [실행하기]를 누른다.
 *
 * 판정은 화면에서 떼어 순수 함수로 둔다(잔고 탭 `balanceSummaryState.ts` 와 같은 한 벌).
 */
import { scheduledCurrency } from '../api/backend'
import type { TradingInstance } from '../types'
import { instanceListEmptyView, type InstanceListEmptyKind } from './instanceListEmptyState'

export type PnlView =
  /** 스냅샷을 한 번도 못 받았다 — 숫자를 내지 않는다 */
  | { kind: 'unsynced' }
  /** 백엔드가 실제로 보내 준 값 */
  | { kind: 'value'; profit: number; up: boolean }

/**
 * 인스턴스 하나의 '오늘 손익' 표기 갈래.
 *
 * ★플래그보다 데이터가 우선★ `pnlSynced` 가 아직 안 켜졌어도 `todayProfit` 이
 * 0 이 아니면 그 값은 어딘가에서 실제로 들어온 것이다 — 숨기지 않는다(막는 쪽으로
 * 틀리면 고객이 보유한 손익이 화면에서 사라진다).
 */
/**
 * 손익 스냅샷을 한 건도 못 받았을 때 화면이 내는 사유 한 줄 — **한 벌만 둔다.**
 *
 * 왜 상수인가(2026-09-05 조각 ㋿¹⁷¹): 이 문장은 통합 대시보드 KPI 「오늘 수익」 타일이
 * 쓰고 있었는데, 같은 화면 아래 「분산 포트폴리오 현황」 표의 '오늘 수익' 칸은
 * `instancePnlView` 를 거치지 않고 `+0 원`(초록) 을 찍었다 — **한 화면에서 두 값이
 * 서로 모순됐다**(§178). 표도 같은 갈래를 타게 하면서 문구를 새로 짓지 않으려고
 * 그 자리에 있던 문장을 그대로 끌어올렸다(글자 0개 변경).
 */
export const PNL_UNSYNCED_NOTE =
  '오늘 손익은 계좌 동기화가 끝나면 표시됩니다 — 아직 받지 못했습니다.'

export function instancePnlView(
  inst: Pick<TradingInstance, 'todayProfit'> & { pnlSynced?: boolean },
): PnlView {
  const profit = inst.todayProfit
  if (!inst.pnlSynced && !profit) return { kind: 'unsynced' }
  return { kind: 'value', profit, up: profit >= 0 }
}

/** 목록 전체에서 손익을 한 건이라도 받았는가 — 안내 한 줄을 낼지 정한다. */
export function anyPnlSynced(instances: Array<Pick<TradingInstance, 'todayProfit'> & { pnlSynced?: boolean }>): boolean {
  return instances.some((i) => instancePnlView(i).kind === 'value')
}

/**
 * 창 머리의 요약 문구에 낼 수 있는 것만 센다.
 *
 * ★'전략 N개' 는 세지 않는다★ `TradingInstance.runningStrategies` 는
 * 타입·초기값(0)만 있고 **이 앱 어디에도 쓰는 곳(writer)이 없다** — 전략이 실제로
 * 돌고 있어도 영원히 0 이다. 그래서 이 창은 그 숫자를 말하지 않는다.
 */
export function launchOverviewCounts(instances: TradingInstance[]): {
  total: number
  running: number
} {
  return {
    total: instances.length,
    running: instances.filter((i) => i.status === 'running').length,
  }
}

/**
 * 이 창 「현재 매매 포트폴리오」의 **빈 자리**가 무슨 말을 할지 정한다 (조각 ㋿⁹⁴).
 *
 * ★고치기 전에 있던 것★ `DailyLaunchModal.tsx` 는 `instances.length === 0` 하나로 갈라
 *  언제나 「아직 등록된 인스턴스가 없습니다. 증권사/거래소를 연결하면 여기에 표시됩니다.」를
 *  띄웠다. 그런데 이 창은 `App.tsx:65` 에서 `screen === 'main'` 이 되는 **즉시** 뜨고,
 *  목록을 채우는 `setInstances` 는 `useInstanceHydrate.ts:100` 이 **조회에 성공했을 때만**
 *  부른다(스토어 초기값 `[]`, persist `partialize` 대상도 아니다). 즉 계좌를 걸어 둔 고객도
 *  **앱을 켤 때마다 반드시 거치는 이 창**에서 먼저 '없습니다' 를 읽었다 — 그것도 하루의
 *  첫 화면에서, [실행하기] 를 누르기 직전에(§178).
 *
 * ★새 문구를 만들지 않는다★ 못 읽음 갈래의 한 줄은 통합 대시보드 목록 빈 자리
 *  (`instanceListEmptyView`) 문장 **그대로**다 — 같은 원인을 같은 말로 해야 고객이 두
 *  문제로 읽지 않는다. 반대로 «읽었고 정말 없음» 갈래는 이 창의 종전 문장을 **한 글자도
 *  바꾸지 않는다**: 이 창에는 '우측 상단' 이 없어 대시보드 문장을 그대로 쓸 수 없다.
 *
 * ★플래그보다 데이터가 우선★ 판정을 새로 만들지 않고 `instanceListEmptyView` 를 그대로
 *  받으므로, 항목이 하나라도 있으면 `loaded` 가 false 여도 «있음»(`ready`)이다 — 실제
 *  계좌를 숨기지 않는다.
 *
 * ★동의 버튼은 건드리지 않는다★ 목록을 못 읽었다고 [실행하기/아니오] 를 막으면 그날의
 *  매매 자체가 막힌다. 이 함수는 **개요 자리에 무슨 말을 쓸지**만 정한다.
 */
export function launchOverviewEmptyView(input: {
  count: number
  loaded?: boolean
}): { kind: InstanceListEmptyKind; text: string } {
  const view = instanceListEmptyView(input)
  if (view.kind !== 'empty') return view
  return {
    kind: 'empty',
    text: '아직 등록된 인스턴스가 없습니다. 증권사/거래소를 연결하면 여기에 표시됩니다.',
  }
}

/**
 * 통합 대시보드 상단 '오늘 수익' KPI 타일의 표기 갈래.
 *
 * 왜 따로 있나(2026-08-28 실측): 이 타일은 **인스턴스 합산**이라 위 `instancePnlView`
 * 의 두 갈래로는 부족하다 — 셋을 구분해야 한다.
 *  (A) 한 건도 못 받음 — `UnifiedDashboard.tsx:376~381` 이 `+0 원`(초록) · `+0.00%`
 *      를 찍었다. `todayProfit` 을 채우는 곳은 `useBackendWS.handleInstanceSync`
 *      하나뿐이고 persist 대상도 아니라, **앱을 켤 때마다 반드시 거치는 화면**이다.
 *      재 본 적 없는 숫자를 집계 결과처럼 말한 것(§178).
 *  (B) 일부만 받음 — 받은 것만 합산하고 **몇 개 기준인지 밝힌다.** 못 받은 인스턴스를
 *      0 으로 섞어 넣으면 합계가 조용히 작아진다.
 *  (C) 전부 받음 — 종전과 같은 화면(0줄 변경).
 *
 * 비율은 **합산에 든 인스턴스의 평가금액**만 분모로 쓴다(안 센 계좌의 자산으로 나누면
 * 수익률이 실제보다 작게 나온다). 평가금액을 아직 못 읽어 분모가 0 이면 `rate` 는
 * `null` 이고 화면은 % 줄을 아예 내지 않는다 — 지어내지 않는다.
 */
export type TodayPnlAggregate =
  /** 인스턴스가 하나도 없다 */
  | { kind: 'none' }
  /** 인스턴스는 있는데 손익 스냅샷을 한 건도 못 받았다 */
  | { kind: 'unsynced'; total: number }
  /** 일부만 받았다 — 받은 것만 합산했다 */
  | { kind: 'partial'; profit: number; rate: number | null; syncedCount: number; total: number }
  /** 전부 받았다 */
  | { kind: 'ready'; profit: number; rate: number | null }

export function todayPnlAggregate(
  rows: Array<{ todayProfit: number; pnlSynced?: boolean; asset: number }>,
): TodayPnlAggregate {
  const total = rows.length
  if (total === 0) return { kind: 'none' }
  const synced = rows.filter((r) => instancePnlView(r).kind === 'value')
  if (synced.length === 0) return { kind: 'unsynced', total }
  const profit = synced.reduce((a, r) => a + (r.todayProfit || 0), 0)
  const asset = synced.reduce((a, r) => a + (r.asset || 0), 0)
  const rate = asset > 0 ? (profit / asset) * 100 : null
  if (synced.length < total) return { kind: 'partial', profit, rate, syncedCount: synced.length, total }
  return { kind: 'ready', profit, rate }
}

/**
 * 통합 대시보드 상단 '총 수익률' KPI 타일(+ 도넛 중앙 %)의 표기 갈래.
 *
 * 왜 따로 있나(2026-08-28 실측): 이 타일의 재료는 인스턴스별 `todayProfitRate` 다
 * (`UnifiedDashboard.pnlWon()` 이 평가금액에서 원금을 역산한다). 그런데 그 값을
 * 채우는 곳은 `useBackendWS.handleInstanceSync`(`snap.pnl_rate`) **하나뿐**이고
 * persist 대상도 아니라, 스냅샷 전에는 전 인스턴스가 `0` 이다. 그래서 종전 화면은
 * **초록 `+0.00%` · `+0 원`** 을 찍었다 — 재 본 적 없는 숫자를 집계 결과처럼 말한 것
 * (§178). '오늘 수익' 타일(`todayPnlAggregate`)과 **같은 병·같은 갈래**라 갈래 이름과
 * 문구를 그대로 맞춘다(같은 사실을 한 화면에서 다르게 말하지 않는다).
 *
 * 합산은 **받은 인스턴스만** 한다. 못 받은 것을 `rate 0` 으로 섞으면 그 계좌의
 * 평가금액이 원금에 그대로 들어가 **분모만 커져 수익률이 조용히 작아진다.**
 *
 * ★플래그보다 데이터가 우선★ `pnlSynced` 가 아직 안 켜졌어도 손익(`todayProfit`)이나
 * 수익률(`todayProfitRate`)이 0 이 아니면 그 값은 어딘가에서 실제로 들어온 것이다 —
 * 숨기지 않는다(막는 쪽으로 틀리면 고객이 보유한 손익이 화면에서 사라진다).
 */
export type TotalPnlAggregate =
  /** 인스턴스가 하나도 없다 */
  | { kind: 'none' }
  /** 인스턴스는 있는데 수익률 스냅샷을 한 건도 못 받았다 */
  | { kind: 'unsynced'; total: number }
  /** 일부만 받았다 — 받은 것만 합산했다 */
  | { kind: 'partial'; pnl: number; rate: number | null; syncedCount: number; total: number }
  /** 전부 받았다 */
  | { kind: 'ready'; pnl: number; rate: number | null }

/**
 * 평가손익 금액 근사: 수익률(%)과 현재 평가금액에서 원금을 역산 → (평가액 − 원금).
 *
 * ★타일에서도 쓴다★ (2026-09-03 조각 ㋿¹⁷ᵃ²ʳ) 통합 대시보드 「총 수익률」 타일이 이
 * 금액을 **통화별로 나눠** 내야 해서 같은 산식을 바깥에서 부른다 — 산식을 두 벌로
 * 적으면 두 줄이 서로 다른 값을 말하게 된다. export 로 열었을 뿐 **한 글자도 안 바뀌었다.**
 */
export function pnlWonOf(asset: number, ratePct: number): number {
  const rate = ratePct / 100
  if (1 + rate === 0) return 0
  return asset - asset / (1 + rate)
}

/**
 * 「총 수익률」 합산에 **실제로 들어가는 행**만 남긴다.
 *
 * ★왜 함수로 열었나★ (2026-09-03 조각 ㋿¹⁷ᵃ²ʳ) 같은 타일이 금액을 통화별로 나눠
 * 내려면 바깥에서도 **같은 집합**을 합산해야 한다. 판정을 두 벌로 적으면 갈라져서
 * 큰 줄(%)과 작은 줄(금액)이 서로 다른 계좌를 기준으로 말하게 된다.
 * 아래 `totalPnlAggregate` 가 쓰던 필터 그대로다 — **규칙은 한 글자도 안 바뀌었다.**
 */
export function totalPnlSyncedRows<
  T extends { todayProfit: number; todayProfitRate: number; pnlSynced?: boolean },
>(rows: T[]): T[] {
  return rows.filter((r) => instancePnlView(r).kind === 'value' || (r.todayProfitRate || 0) !== 0)
}

export function totalPnlAggregate(
  rows: Array<{ todayProfit: number; todayProfitRate: number; pnlSynced?: boolean; asset: number }>,
): TotalPnlAggregate {
  const total = rows.length
  if (total === 0) return { kind: 'none' }
  const synced = totalPnlSyncedRows(rows)
  if (synced.length === 0) return { kind: 'unsynced', total }
  const pnl = synced.reduce((a, r) => a + pnlWonOf(r.asset || 0, r.todayProfitRate || 0), 0)
  const asset = synced.reduce((a, r) => a + (r.asset || 0), 0)
  const principal = asset - pnl
  // 평가금액을 아직 못 읽어 원금이 0 이하면 비율을 지어내지 않는다(금액만 낸다).
  const rate = principal > 0 ? (pnl / principal) * 100 : null
  if (synced.length < total) return { kind: 'partial', pnl, rate, syncedCount: synced.length, total }
  return { kind: 'ready', pnl, rate }
}

/**
 * 수익률을 **통화별로** 낸다 (조각 ㋿¹⁰⁹ — BACKLOG 의 ㋿¹⁰⁸′).
 *
 * ★왜 필요한가★ 위 `totalPnlAggregate` 는 자산군을 안 보고 `pnl`·`asset` 을 더한 뒤
 *   `pnl / (asset − pnl)` 을 낸다. `asset`(=`effAsset`)이 내는 값은 **계좌 정산 통화
 *   그대로**라(미국주식 USD · 글로벌 현물/선물 USDT · 국내주식·원화마켓 KRW) 키움과
 *   바이낸스 선물을 같이 쓰는 고객에게 그 비율은 **달러를 원으로 읽은 분모**로 나눈 수다.
 *   「총 수익률」 타일은 이미 통화가 둘이면 %를 안 내는데(`UnifiedDashboard`),
 *   도넛 중앙에 넘기던 `totalPnlPct` 만 그 갈래를 안 거쳐 같은 화면이 두 말을 했다(§178).
 *
 * ★환율로 합치지 않는다★ 실환율을 못 구하는 시간이 있고(㋿¹⁰²~㋿¹⁰⁷) 폴백 상수로
 *   나눈 비율은 **틀린 줄 모르고** 보게 된다. 통화 안에서의 비율은 환율 없이도 참이다.
 *
 * 판정·필터·산식은 **한 벌 그대로** 쓴다 — 통화로 갈라 `totalPnlAggregate` 를 다시
 * 부를 뿐이다(못 받은 인스턴스를 `rate 0` 으로 섞지 않는 규칙도 그대로 따라온다).
 * 통화 판정은 「총 평가금액」 타일·도넛이 쓰는 `scheduledCurrency` 한 벌이다.
 *
 * @returns 행이 하나도 없는 통화는 **키 자체가 없다**(`undefined`). 행은 있는데 비율을
 *          못 낸 통화는 `null` — '없다'와 '못 쟀다'를 가른다.
 */
/**
 * 도넛 중앙 %자리에 숫자 대신 적는 사유 (조각 ㋿¹⁰⁹).
 *
 * ★어휘는 이미 있는 것을 쓴다★ 「통화가 달라 …합치지 않습니다」는 「총 수익률」 타일과
 * 도넛 중앙(`assetDonutTotal`)·범례(`assetDonutGroups.DONUT_SPLIT_NOTE`)가 쓰는 그 말이다.
 * 빈 `—` 만 남기지 않는다 — 무엇 때문에 못 냈는지 화면이 말해야 한다.
 */
export const DONUT_PNL_MIXED_NOTE =
  '통화가 달라 손익률은 합치지 않습니다 — 위 「총 수익률」에서 통화별 금액을 보세요.'

export function totalPnlPctByCurrency(
  rows: Array<{
    todayProfit: number
    todayProfitRate: number
    pnlSynced?: boolean
    asset: number
    assetClass?: string | null
  }>,
): Partial<Record<'KRW' | 'USD', number | null>> {
  const out: Partial<Record<'KRW' | 'USD', number | null>> = {}
  for (const currency of ['KRW', 'USD'] as const) {
    const inCur = rows.filter((r) => scheduledCurrency(r.assetClass) === currency)
    if (inCur.length === 0) continue
    const agg = totalPnlAggregate(inCur)
    out[currency] = agg.kind === 'partial' || agg.kind === 'ready' ? agg.rate : null
  }
  return out
}
