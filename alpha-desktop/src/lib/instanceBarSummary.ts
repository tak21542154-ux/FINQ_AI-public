/**
 * instanceBarSummary — 매매화면 맨 위 인스턴스 탭줄(`InstanceTabBar`) 왼쪽에 늘 붙어
 * 있는 '전체' 요약이 **측정한 값만** 말하게 하는 판정.
 *
 * 왜 있나(2026-08-28 실측 — 백로그 조각 ㉺″ 가 시킨 '소비자 세기' 의 결과):
 * - 이 요약의 재료는 `useAppStore._calcDashboard()` 다. 그 함수는 인스턴스 전부를
 *   그냥 더한다(`:328` `totalAsset`, `:329` `todayProfit`) — **못 받은 계좌를 0 으로
 *   섞는다.**
 * - 그런데 `totalAsset` 을 채우는 곳은 `useBackendWS.handleInstanceSync`(`snap.asset`)
 *   와 코인 잔고 보정(`useInstanceHydrate:85`) 둘뿐이고, 인스턴스를 만드는 경로
 *   (`Step2Broker:87·210`·`InstanceAddModal:115`·`useInstanceHydrate:47`)는 전부 `0`
 *   으로 시작한다. `todayProfit` 도 같은 스냅샷 하나뿐이다. persist `partialize` 대상도
 *   아니라 **앱을 켤 때마다 0 에서 다시 시작한다.**
 * - 그래서 로그인 직후 매매화면 맨 위에는 `전체  0원  +0`(초록)이 찍혔다 — 재 본 적
 *   없는 숫자를 집계 결과처럼 말한 것이다(§178). 이 줄은 탭줄이라 **모든 매매화면에
 *   항상 떠 있다.**
 *
 * 갈래 이름·판정 규칙은 통합 대시보드 KPI 한 벌(`launchOverview.todayPnlAggregate`)과
 * 맞춘다 — 같은 사실을 한 앱에서 다르게 말하지 않는다.
 *
 * ★플래그보다 데이터가 우선★ `pnlSynced` 가 안 켜졌어도 값이 0 이 아니면 그 값은
 * 어딘가에서 실제로 들어온 것이다 — 숨기지 않는다(막는 쪽으로 틀리면 고객이 가진
 * 잔고가 화면에서 사라진다).
 *
 * ★통화가 다른 계좌를 한 숫자로 더하지 않는다★ (2026-09-03 조각 ㋿¹⁷)
 * `totalAsset`·`todayProfit` 은 **계좌 정산 통화 그대로** 온다 —
 * `instance_sync_engine.py:110` 이 브로커 잔고를 그대로 싣고 `useBackendWS.ts:119` 가
 * 그대로 받는다(미국주식=USD · 글로벌 현물/선물=USDT · 국내주식·코인 원화마켓=KRW).
 * 그런데 이 판정은 자산군을 안 보고 `reduce` 로 더했고 `InstanceTabBar` 는 그 합에
 * `원` 을 붙였다. 키움(원)+바이낸스(USDT)를 같이 쓰는 고객은 `전체 10,001,234원` 을
 * 봤는데 그 `1,234` 는 **달러였다**(≈1300배). 탭줄이라 모든 매매화면에 늘 떠 있다.
 * 그래서 **통화별로 나눠 더하고**, 통화가 둘이면 두 값을 그대로 나란히 낸다.
 * 통화 판정은 새로 만들지 않고 예약매매 손익·투입금이 쓰는 `scheduledCurrency`
 * 한 벌, 금액 문구는 `paperMoney` 한 벌을 그대로 쓴다(백엔드 `fx_rate.detect_currency`
 * 와 같은 구분이다. USDT 를 달러로 적는 것도 그 한 벌이 이미 정한 규약이다).
 */
import { instancePnlView } from './launchOverview'
import { paperMoney, scheduledCurrency } from '../api/backend'

/** 통화 하나의 소계. 통화가 섞이면 이 값이 둘이 된다 — 하나로 합치지 않는다. */
export type BarAmount = { currency: 'KRW' | 'USD'; value: number }

export type BarField =
  /** 한 건도 못 받았다 — 숫자를 내지 않는다 */
  | { kind: 'unsynced' }
  /**
   * 받은 것만 합산했다. `syncedCount < total` 이면 몇 개 기준인지 밝힌다.
   * `parts` 는 **통화별 소계**이고 원(KRW) 이 먼저다 — 국내 고객이 다수다.
   */
  | { kind: 'value'; parts: BarAmount[]; syncedCount: number; total: number }

export type BarSummary = {
  asset: BarField
  profit: BarField
  total: number
  /** 자산·손익 둘 다 한 건도 못 받았다 — 화면은 같은 말을 두 번 하지 않고 한 줄로 낸다. */
  allUnsynced: boolean
}

export type BarRow = {
  totalAsset: number
  todayProfit: number
  pnlSynced?: boolean
  /**
   * 평가금액 스냅샷을 받았는가 (2026-09-05 조각 ㋿¹⁷¹‴ 이 store 에 넣은 플래그).
   * `pnlSynced` 와 한 글자 같은 규약이다 — `snap.asset != null` 일 때만 켜진다.
   */
  assetSynced?: boolean
  /**
   * 코인 인스턴스의 거래소 잔고 조회에 성공했는가(빈 계좌 포함).
   * 코인은 스냅샷이 아니라 이 경로로 평가금액이 온다 — 성공했으면 `0원` 도 측정된 값이다.
   */
  coinConnected?: boolean
  /** 정산 통화를 정하는 자산군. 없으면 원(`scheduledCurrency` 의 안전 기본값). */
  assetClass?: string | null
}

/**
 * 잔고를 실제로 받았는가.
 *
 * **데이터가 플래그보다 우선이다** — 평가금액이 0 이 아니면 그 값은 어딘가에서 실제로
 * 들어온 것이다. 그 위에 '받았는데 0원' 을 알아보는 근거 셋을 더한다:
 *  · `assetSynced` — 평가금액 스냅샷이 실제로 왔다(2026-09-05 조각 ㋿¹⁷¹‴ 이 넣었다).
 *    ★종전 주석은 「그런 플래그는 없다」였다★ 그래서 아래 `pnlSynced` 로 대신했는데,
 *    이제 직접 근거가 있으므로 먼저 본다(`pnlSynced` 갈래는 그대로 남긴다 — 지우면
 *    플래그가 아직 안 붙은 경로에서 고객 잔고가 화면에서 사라진다).
 *  · `pnlSynced` — 손익 스냅샷이 왔다면 같은 스냅샷에 `asset` 이 실려 온 것이다
 *    (`handleInstanceSync` 가 둘을 한 번에 쓴다).
 *  · `coinConnected` — 코인은 스냅샷이 아니라 거래소 잔고 조회로 값이 온다. 조회에
 *    성공했으면 빈 계좌라도 **측정된 0원**이다(통합 대시보드 `isCoinConnected` 한 벌).
 *
 * ★탭줄 밖에서도 쓴다★ (2026-09-05 조각 ㋿¹⁷¹‴ᶜ) 통합 대시보드 KPI 「총 평가금액」
 * 타일이 같은 병이었다 — 못 받은 계좌를 0 으로 더해 `0원` 을 단정했고, 바로 옆 형제
 * 타일 둘과 아래 표는 같은 계좌를 「아직 받지 못했습니다」라고 말했다(한 화면 안의
 * 모순 · §178). 판정을 두 벌로 적으면 그 모순이 되살아나므로 export 로 열어 **같은
 * 함수**를 부르게 했다.
 */
export function assetMeasured(
  r: Pick<BarRow, 'totalAsset' | 'pnlSynced' | 'assetSynced' | 'coinConnected'>,
): boolean {
  return (
    (r.totalAsset || 0) !== 0 ||
    r.assetSynced === true ||
    r.pnlSynced === true ||
    r.coinConnected === true
  )
}

/**
 * 통화별 소계. 값이 0 인 통화도 **받았으면 남긴다** — 「0원」은 측정된 사실이다.
 * 순서는 원 → 달러 고정(정렬을 값에 맡기면 스냅샷마다 자리가 바뀐다).
 *
 * ★탭줄 밖에서도 쓴다★ (2026-09-03 조각 ㋿¹⁷ᵃ) 통합 대시보드 「총 평가금액」 타일이
 * 같은 병이었다(`UnifiedDashboard.tsx:247` 이 자산군을 안 보고 `reduce` 했다).
 * 그쪽은 스냅샷 갈래(`unsynced`/`partial`)를 안 쓰고 합계만 필요하므로 `BarField` 가
 * 아니라 이 함수와 아래 `amountPartsText` 를 직접 부른다 — **판정을 두 벌로 만들지
 * 않으려고** export 로 열었을 뿐, 규칙은 한 글자도 안 바뀌었다.
 */
export function sumByCurrency<T extends { assetClass?: string | null }>(
  rows: T[],
  pick: (r: T) => number,
): BarAmount[] {
  const out: BarAmount[] = []
  for (const currency of ['KRW', 'USD'] as const) {
    const inCur = rows.filter((r) => scheduledCurrency(r.assetClass) === currency)
    if (inCur.length === 0) continue
    out.push({ currency, value: inCur.reduce((a, r) => a + (pick(r) || 0), 0) })
  }
  return out
}

export function instanceBarSummary(rows: BarRow[]): BarSummary {
  const total = rows.length

  const assetRows = rows.filter(assetMeasured)
  const asset: BarField =
    assetRows.length === 0
      ? { kind: 'unsynced' }
      : {
          kind: 'value',
          parts: sumByCurrency(assetRows, (r) => r.totalAsset),
          syncedCount: assetRows.length,
          total,
        }

  const profitRows = rows.filter((r) => instancePnlView(r).kind === 'value')
  const profit: BarField =
    profitRows.length === 0
      ? { kind: 'unsynced' }
      : {
          kind: 'value',
          parts: sumByCurrency(profitRows, (r) => r.todayProfit),
          syncedCount: profitRows.length,
          total,
        }

  return {
    asset,
    profit,
    total,
    allUnsynced: asset.kind === 'unsynced' && profit.kind === 'unsynced',
  }
}

/**
 * 통화 → 표기용 자산군. 문구는 새로 만들지 않고 예약매매 손익·투입금이 쓰는
 * `paperMoney`/`scheduledPnlText` 한 벌을 그대로 태우기 위한 다리다.
 */
function marketOf(currency: 'KRW' | 'USD'): 'us_stock' | 'kr_stock' {
  return currency === 'USD' ? 'us_stock' : 'kr_stock'
}

/**
 * 평가금액 표기. 통화가 하나면 종전과 **한 글자도 같다**(`paperMoney` 의 원화 표기가
 * `1,000,000원` 으로 종전 `toLocaleString() + '원'` 과 같다). 둘이면 나란히 낸다.
 */
export function barAssetText(f: BarField): string | null {
  if (f.kind !== 'value') return null
  return amountPartsText(f.parts)
}

/**
 * 통화별 소계 → 한 줄 문구. 통화가 하나면 `paperMoney` 한 벌 그대로고, 둘이면
 * `10,000,000원 · $1,234.00` 처럼 나란히 낸다(합치지 않는다 — 환율을 지어내야 한다).
 * 소계가 하나도 없으면 `null` 이다. 「잰 통화가 없다」와 「0원이다」는 다르다(§178) —
 * 무엇을 낼지는 부르는 화면이 정한다.
 */
export function amountPartsText(parts: BarAmount[]): string | null {
  if (parts.length === 0) return null
  return parts.map((p) => paperMoney(p.value, marketOf(p.currency))).join(' · ')
}

/**
 * 오늘 손익 표기. 종전에는 **단위가 아예 없었다**(`+45` 가 달러인지 원인지 알 방법이
 * 없었다). 부호·자릿수 규약은 `scheduledPnlText` 와 같게 여기서도 `paperMoney` 를 쓴다.
 */
export function barProfitText(f: BarField): string | null {
  if (f.kind !== 'value') return null
  return profitPartsText(f.parts)
}

/**
 * 통화별 손익 소계 → 한 줄 문구. `amountPartsText` 의 손익 짝이다.
 *
 * ★표줄에서도 쓴다★ (2026-09-03 조각 ㋿¹⁷ᵃ³ᵗ) 통합 대시보드 '분산 포트폴리오 현황'
 * 표의 「오늘 수익」 열이 `toLocaleString()` 만 찍고 있었다 — 단위가 한 글자도 없어
 * 원화 계좌 행과 달러 계좌 행이 같은 열에서 구별되지 않았다. 그쪽은 행 하나가 곧
 * 자산군 하나라 스냅샷 갈래(`BarField`)가 필요 없으므로 이 함수를 직접 부른다 —
 * **부호·자릿수 규약을 두 벌로 만들지 않으려고** `barProfitText` 에서 열었을 뿐,
 * 규칙은 한 글자도 안 바뀌었다.
 */
export function profitPartsText(parts: BarAmount[]): string | null {
  if (parts.length === 0) return null
  return parts
    .map((p) => `${p.value >= 0 ? '+' : '-'}${paperMoney(Math.abs(p.value), marketOf(p.currency))}`)
    .join(' · ')
}

/**
 * 손익 색. 통화가 섞이고 **부호도 갈리면** 한쪽 색을 고르는 것이 거짓말이 된다
 * (원은 벌고 달러는 잃은 상태를 초록으로만 칠할 수 없다) — 그때는 `mixed` 로 낸다.
 * 통화가 하나면 종전과 같다(`>= 0` 이면 `up`).
 */
export function barProfitTone(f: BarField): 'up' | 'down' | 'mixed' | null {
  if (f.kind !== 'value') return null
  return profitPartsTone(f.parts)
}

/**
 * 통화별 손익 소계 → 색. `profitPartsText` 의 색 짝이다.
 *
 * ★타일에서도 쓴다★ (2026-09-03 조각 ㋿¹⁷ᵃ²ᵗ) 통합 대시보드 「오늘 수익」 타일이
 * 합계 하나의 부호(`profit >= 0`)로 색을 골랐다 — 그 합계가 원과 달러를 섞은 값이라
 * 부호 자체가 거짓일 수 있었다. 그쪽은 스냅샷 갈래(`BarField`)를 `todayPnlAggregate`
 * 에서 따로 받으므로 이 함수를 직접 부른다 — **색 규칙을 두 벌로 만들지 않으려고**
 * `barProfitTone` 에서 열었을 뿐, 규칙은 한 글자도 안 바뀌었다.
 */
export function profitPartsTone(parts: BarAmount[]): 'up' | 'down' | 'mixed' | null {
  if (parts.length === 0) return null
  if (parts.every((p) => p.value >= 0)) return 'up'
  if (parts.every((p) => p.value < 0)) return 'down'
  return 'mixed'
}

/** 부분 수신 표기(`3/5`). 전부 받았으면 `null` — 그때 화면은 종전과 한 글자도 같다. */
export function barPartialLabel(f: BarField): string | null {
  if (f.kind !== 'value') return null
  if (f.syncedCount >= f.total) return null
  return `${f.syncedCount}/${f.total}`
}
