// 키움 브리지 `/balance` 응답을 화면이 쓰는 모양으로 옮기는 순수 함수.
//
// ★왜 필요한가 — 실측(2026-08-28)★ 브리지가 실제로 내보내는 잔고 payload 는
// `holdings` 이고 필드가 **snake_case** 다(`broker_bridge/bridge_server.py:343`,
// 캐시 주석 `:88` 도 `{deposit, holdings: [...]}` 라고 적어 뒀다):
//     {"deposit":…, "total_buy":…, "total_eval":…, "total_profit":…,
//      "total_profit_rate":…, "holdings":[{"shcode","hname","qty","avg_price",
//      "current_price","profit","profit_rate","eval_amount"}, …]}
// 그런데 데스크톱은 `bal.positions`(camelCase)만 봤다. 두 이름이 겹치지 않아
// `setPositions` 가 **한 번도 불리지 않았다** — 브리지가 정상 연결돼 있어도
// 잔고 탭은 영영 '잔고를 아직 읽지 못했습니다' 였고, 조건검색의 '보유' 범위와
// 보유 기반 알림도 늘 비어 있었다.
//
// ★두 이름을 다 받는다★ 브리지 버전이 섞여 돌아다닌다(고객 PC 에 설치된 exe 는
// 자동 업데이트가 없다). 한쪽만 읽게 고치면 다른 쪽 고객이 같은 자리에서 막힌다.
//
// ★없는 값에 0 을 넣지 않는다(§178)★ 보유목록 키 자체가 없으면 `positions: null`
// 을 돌려주고 호출부는 `setPositions` 를 부르지 않는다 — '못 읽음' 과 '보유 없음'
// 의 구분(`balanceSummaryState`)이 이 구분 위에 서 있다.
import type { Position } from '../types'

/** 증권사(키움)가 계산해 준 계좌 합계. 우리가 다시 더하면 수수료·세금이 빠진다. */
export interface BridgeBalanceTotals {
  /** 총매입금액 */
  totalBuy: number | null
  /** 총평가금액 */
  totalEval: number | null
  /** 총평가손익금액 */
  totalProfit: number | null
  /** 총수익률(%) */
  totalProfitRate: number | null
}

export interface BridgeBalanceParsed {
  /** null = 응답에 보유목록 키가 아예 없다(못 읽음). `[]` = 읽었는데 보유가 없다. */
  positions: Position[] | null
  totals: BridgeBalanceTotals | null
  deposit: number | null
  /**
   * `deposit` 이 **어느 칸에서 온 값인지** 브리지가 밝힌 이름표
   * (`broker_bridge/balance_cache.py` `DEPOSIT_FIELD_ORDERABLE`).
   * ★없으면 null★ 옛 브리지(자동 업데이트가 없어 고객 PC 에 섞여 돈다)는 이 키를 안 싣고
   * `deposit` 자리에 **계좌 총액**을 보낸다 — 그래서 「없음」이 곧 정보다(§178 ·
   * `depositFieldTrust`). 여기서 기본값을 지어 넣으면 그 구분이 사라진다.
   */
  depositField: string | null
  /**
   * 이 보유가 **어느 계좌의 것인지**. 브리지는 원문 계좌번호를 함께 싣는다
   * (`bridge_server.py:678` `result["account_no"]`, 캐시 응답도 `:905` 에서 같은 키를 덧붙인다.
   * 마스킹은 로그에만 걸려 있다 — `:603`).
   * 브리지는 한 번에 키움 **한 계좌**에만 로그인하므로, 이 값이 곧 「지금 보이는 계좌」다.
   * 없으면 null — 모르면 모른다고 둔다(§178).
   */
  accountNo: string | null
  /**
   * 브리지가 밝힌 **장 마감 단락 여부**(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗‴).
   *
   * ★왜 필요한가 — 실측★ 장이 마감되면 브리지는 `opw00001`(예수금)·`opw00018`(잔고)
   * TR 을 **아예 내보내지 않는다**(`bridge_server.py:615` `if market_closed and trcode not in
   * ("opt10081",): return`). 그런데 `/balance` 는 그 캐시에 `ok: True` 를 얹어 그대로
   * 돌려주므로, 받는 쪽에서는 **방금 읽은 값과 구분이 되지 않는다** — 예수금 키도 지워지지
   * 않아 `deposit_missing` 조차 뜨지 않는다. 마감 뒤 입금한 돈이 반영되지 않는데 화면은
   * 그 숫자를 그냥 「매수가능 (예수금)」이라 찍는다(§178 — 옛 값을 지금 값처럼 말한 것).
   *
   * ★없으면 null★ 이 표식을 안 싣는 옛 브리지가 고객 PC 에 섞여 돈다(자동 업데이트가
   * 없다). `false` 로 채우면 「장중이다」라고 **단정**하는 것이 된다 — 모르면 모른다고 둔다.
   * 판정하는 쪽은 `true` 일 때만 말한다(`depositFieldTrust` 와 같은 방향).
   */
  marketClosed: boolean | null
  /**
   * 브리지가 밝힌 **장 구간**(FID 215 원문 판정 — `broker_bridge/market_session.py`).
   *
   * ★`marketClosed` 와 뜻이 다르다★ 저건 브리지가 실시간성 TR 을 **단락했는지**를
   * 말하는 스위치라 `4`/`8`/`9`(장종료·장마감)에서만 켜진다. 개장 **전**(`0` 장시작전)에는
   * TR 이 그대로 나가 `false` 인데, 돌아오는 값은 직전 정규장이 남긴 것이다 —
   * 그 회를 가릴 수 있는 값은 이것뿐이다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ).
   *
   * ★없으면 null★ 이 값을 안 싣는 옛 브리지가 고객 PC 에 섞여 돈다 —
   * `marketClosed` 와 **같은 방향**으로, 모르면 모른다고 두고 아무 말도 하지 않는다.
   */
  marketSession: BridgeMarketSession
  /**
   * 브리지가 지금 로그인해 있는 **서버 종류**(`broker_bridge/server_kind.py` 판정 —
   * 키움 `GetLoginInfo("GetServerGubun")` 원문에서 나온다).
   *
   * ★왜 필요한가 — 실측★ 데스크톱 「체결」 표가 그리는 것은 `/api/account/executed` 가
   * 아니라 **키움 브리지 국내주식 장부 한 벌**이다(`useBridgePortfolio` `/executions` +
   * `useBridgeWS` 실시간 체잔). 그런데 그 장부가 **모의투자 로그인으로 낸 것인지
   * 실계좌로 낸 것인지** 앱이 알 방법이 없었다 — 브리지가 로그인 때 읽고도 콘솔에만
   * 찍고 버렸기 때문이다(조각 ⓐ-3ᵖ³⁸ᵈ).
   *
   * ★없으면 null★ 이 값을 안 싣는 옛 브리지가 고객 PC 에 섞여 돈다(자동 업데이트가
   * 없다). 그리고 브리지가 실었어도 키움이 준 원문이 빈 문자열이면 브리지 쪽에서 이미
   * `None` 이다 — 「실서버다」와 「못 읽었다」가 구분되지 않기 때문이다. 어느 쪽이든
   * 읽는 쪽은 **아무 말도 하지 않는다**(`marketSession` 과 같은 방향).
   */
  serverKind: BridgeServerKind
}

/** 브리지가 밝힌 장 구간. `null` 은 **모른다**(옛 브리지·아직 신호 전)이다. */
export type BridgeMarketSession = 'pre_open' | 'open' | 'closed' | null

/** 브리지가 밝힌 서버 종류. `null` 은 **모른다**(옛 브리지·원문이 빈 값)이다. */
export type BridgeServerKind = 'mock' | 'real' | null

function num(...vals: unknown[]): number | null {
  for (const v of vals) {
    if (typeof v === 'number' && Number.isFinite(v)) return v
  }
  return null
}

function str(...vals: unknown[]): string | null {
  for (const v of vals) {
    if (typeof v === 'string' && v.length > 0) return v
  }
  return null
}

function toPosition(row: Record<string, unknown>): Position | null {
  // 종목코드가 없으면 화면에서 식별할 수 없는 줄이다 — 버린다(가짜 행을 만들지 않는다).
  const code = str(row.code, row.shcode)
  if (!code) return null
  const quantity = num(row.quantity, row.qty) ?? 0
  // 매매가능수량 — 미체결 매도 등으로 묶인 주수를 뺀 값. 브리지 버전이 섞여 돌아다니므로
  // 두 이름을 다 받는다(보유목록·합계와 같은 사정). 음수는 있을 수 없으니 버린다.
  const sellableRaw = num(row.sellableQty, row.sellable_qty)
  const sellableQty = sellableRaw !== null && sellableRaw >= 0 ? sellableRaw : null
  const currentPrice = num(row.currentPrice, row.current_price) ?? 0
  const evalAmount = num(row.evalAmount, row.eval_amount)
  return {
    code,
    name: str(row.name, row.hname) ?? code,
    quantity,
    avgPrice: num(row.avgPrice, row.avg_price) ?? 0,
    currentPrice,
    profit: num(row.profitLoss, row.profit) ?? 0,
    profitRate: num(row.profitRate, row.profit_rate) ?? 0,
    // 브리지가 평가금액을 안 실어 보내면 수량×현재가로 둔다 — 지어낸 값이 아니라
    // 같은 정의의 계산이다. 둘 다 없으면 0 이라 가중 계산에서 자동으로 빠진다.
    evalAmount: evalAmount ?? quantity * currentPrice,
    // ★없으면 키를 만들지 않는다★ 매매가능수량은 브리지가 실어 보낼 때만 있다
    // (`bridge_server.py` 가 OPW00018 의 「매매가능수량」 칸이 비면 키를 뺀다).
    // 여기서 0 으로 채우면 「보유는 있는데 전부 묶였다」가 「안 들고 있다」로 둔갑한다.
    ...(sellableQty === null ? {} : { sellableQty }),
  }
}

export function parseBridgeBalance(raw: unknown): BridgeBalanceParsed {
  const bal = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>

  const rows = Array.isArray(bal.positions)
    ? (bal.positions as unknown[])
    : Array.isArray(bal.holdings)
      ? (bal.holdings as unknown[])
      : null

  const positions =
    rows === null
      ? null
      : rows
          .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
          .map(toPosition)
          .filter((p): p is Position => p !== null)

  const totalBuy = num(bal.total_buy, bal.totalBuy)
  const totalEval = num(bal.total_eval, bal.totalEval)
  const totalProfit = num(bal.total_profit, bal.totalProfit)
  const totalProfitRate = num(bal.total_profit_rate, bal.totalProfitRate)
  const hasTotals =
    totalBuy !== null || totalEval !== null || totalProfit !== null || totalProfitRate !== null

  return {
    positions,
    totals: hasTotals ? { totalBuy, totalEval, totalProfit, totalProfitRate } : null,
    deposit: num(bal.deposit),
    depositField: str(bal.deposit_field, bal.depositField),
    // 두 이름을 다 받는다 — 보유목록·합계와 같은 사정이다(브리지 버전이 섞여 돌아다닌다).
    accountNo: str(bal.account_no, bal.accountNo),
    // ★`Boolean(...)` 을 쓰지 않는다★ 키가 없는 응답(옛 브리지)이 `false` 가 되면
    // '장중이다' 라고 단정하게 된다. 실제 boolean 이 실려 왔을 때만 그 값을 쓴다.
    marketClosed: typeof bal.market_closed === 'boolean'
      ? bal.market_closed
      : typeof bal.marketClosed === 'boolean'
        ? bal.marketClosed
        : null,
    // ★단락 스위치로는 「개장 전」을 가릴 수 없다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ)★
    // 개장 전에는 TR 이 그대로 나가므로 `market_closed` 가 `false` 다. 그런데
    // 돌아오는 값은 직전 정규장이 남긴 것이다 — 브리지가 따로 싣는 구간만이 근거다.
    // ★아는 값 셋만 받는다★ 모르는 문자열은 `null`(= 아무 말도 안 함)이다.
    marketSession: toMarketSession(bal.market_session ?? bal.marketSession),
    // ★아는 값 둘만 받는다★ 브리지가 이미 「모르면 None」으로 걸러 보내지만, 여기서도
    // 모르는 문자열은 `null`(= 아무 말도 안 함)이다 — 옛 브리지와 똑같은 취급이다.
    serverKind: toServerKind(bal.server_kind ?? bal.serverKind),
  }
}

/** 브리지가 싣는 장 구간 — 표에 없는 값은 `null`(옛 브리지와 같은 취급). */
function toMarketSession(v: unknown): BridgeMarketSession {
  return v === 'pre_open' || v === 'open' || v === 'closed' ? v : null
}

/** 브리지가 싣는 서버 종류 — 표에 없는 값은 `null`(옛 브리지와 같은 취급). */
function toServerKind(v: unknown): BridgeServerKind {
  return v === 'mock' || v === 'real' ? v : null
}

/**
 * 계좌번호를 **비교할 수 있는 모양**으로 줄인다 — 숫자만 남긴다.
 *
 * 브리지는 키움이 준 원문(`8012345611`)을 그대로 싣는데, 인스턴스의 계좌번호는 고객이
 * 손으로 적은 값이라 `80123456-11` 처럼 하이픈·공백이 섞여 들어온다. 그대로 비교하면
 * **같은 계좌인데 다른 계좌로 읽힌다.**
 *
 * ★너무 짧으면 계좌번호로 보지 않는다★ 빈 문자열·`-` 같은 값이 서로 같다고 판정되면
 * 아무 계좌나 「브리지가 보는 계좌」가 돼 버린다.
 */
export function normalizeAccountNo(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const digits = v.replace(/\D/g, '')
  return digits.length >= 6 ? digits : null
}

/**
 * 후보 계좌들 중 **브리지가 지금 보고 있는 그 계좌**를 집는다 (2026-09-04 조각 ㋿¹²³ —
 * BACKLOG 의 ㋿¹²²′).
 *
 * ★왜 필요한가★ 브리지는 한 번에 키움 한 계좌에만 로그인한다. 그래서 키움 인스턴스가
 * 둘(실계좌+모의계좌처럼) 이면 `positions` 가 **어느 쪽 것인지** 알 수 없어, 종전에는
 * 아예 안 폈다(`share = 0`). 그 고객은 키움에 20종목을 나눠 들고도 AI 조언 카드에서
 * 자산군 한 줄(「국내주식 100%」)로 나가 HHI 10,000 · 「유효 투자처 수 약 1.0곳」 ·
 * 집중도 가산 최대치를 그대로 맞았다. 그런데 **브리지가 계좌번호를 실어 보내고 있었고**
 * (`accountNo`) 인스턴스도 계좌번호를 가지고 있다(`TradingInstance.accountNo`) — 즉
 * 맞춰 볼 재료가 이미 양쪽에 다 있다.
 *
 * ★정확히 하나일 때만 집는다★ 계좌번호를 모르거나(브리지가 안 실었거나 인스턴스에
 * 안 적혀 있거나) 같은 번호가 둘 이상이면 **null 을 돌려주고 호출부는 종전 그대로 안 편다**
 * — 어느 계좌 것인지 모르면서 짐작으로 배분하지 않는다(§178).
 */
export function pickBridgeAccount<T extends { accountNo?: string | null }>(
  candidates: T[],
  bridgeAccountNo: string | null | undefined,
): T | null {
  const target = normalizeAccountNo(bridgeAccountNo)
  if (target === null) return null
  const hit = candidates.filter((c) => normalizeAccountNo(c.accountNo) === target)
  return hit.length === 1 ? hit[0] : null
}

/** 수익률을 어디서 얻었는지 — 화면이 근거를 밝힐 수 있게 함께 돌려준다. */
export type AccountProfitSource = 'broker' | 'weighted' | 'none'

export interface AccountProfit {
  /** 총평가손익(원). 없으면 null. */
  profit: number | null
  /** 계좌 수익률(%). 없으면 null — 틀린 수익률보다 없는 편이 낫다(§178). */
  rate: number | null
  source: AccountProfitSource
}

/**
 * 계좌 총손익·수익률.
 *
 * ★단순평균을 쓰지 않는다★ 예전에는 `Σ profitRate / n` 이었다. 10만원어치 +50% 와
 * 1,000만원어치 −10% 를 같은 무게로 더해 실제 −95만원(−9.4%) 인 계좌에 **+20.00%**
 * 를 초록으로 찍었고, 바로 옆 칸의 총평가손익 `-950,000` 과 한 화면 안에서 모순됐다.
 *
 * 순서: ① 증권사가 준 총수익률(수수료·세금이 이미 반영된 값) → ② 매입금액 가중
 * (Σ손익 ÷ Σ매입금액) → ③ 둘 다 못 구하면 null.
 */
export function accountProfit(args: {
  totals: BridgeBalanceTotals | null
  positions: Position[]
}): AccountProfit {
  const { totals, positions } = args

  // ★`totalBuy > 0` 일 때만 증권사 값을 믿는다★ 브리지 캐시는 잔고 TR 이 아직 안 온
  // 동안 합계 자리를 0 으로 채워 둔다(`bridge_server.py:1656`). 그 0 을 그대로 쓰면
  // 보유가 있는 계좌에 +0.00% 가 찍힌다.
  if (totals && totals.totalBuy !== null && totals.totalBuy > 0 && totals.totalProfitRate !== null) {
    return {
      profit: totals.totalProfit,
      rate: totals.totalProfitRate,
      source: 'broker',
    }
  }

  const profitSum = positions.reduce((s, p) => s + p.profit, 0)
  const costSum = positions.reduce((s, p) => s + p.avgPrice * p.quantity, 0)
  if (costSum > 0) {
    return { profit: profitSum, rate: (profitSum / costSum) * 100, source: 'weighted' }
  }

  // 매입금액을 못 읽었다 — 손익 합계는 낼 수 있어도 비율의 분모가 없다.
  return { profit: positions.length > 0 ? profitSum : null, rate: null, source: 'none' }
}

/** 수익률을 못 낸 이유. 화면이 빈칸만 두면 고객은 계산이 고장난 줄 안다(§178). */
export const ACCOUNT_RATE_UNAVAILABLE_NOTE =
  '수익률은 매입금액을 읽지 못해 계산할 수 없습니다 — 잔고 새로고침 후에도 같으면 브리지 연결을 확인해주세요.'

/**
 * 브리지 `/health` 가 싣는 **로그인한 키움 아이디에 딸린 계좌 목록**
 * (`bridge_server.py:1062` — `GetLoginInfo("ACCNO")` 원문을 `;` 로 가른 것).
 *
 * ★왜 이 값을 읽는가 — 실측(조각 ᵃ²′²)★ 브리지는 그 목록에서 **한 계좌만** 골라
 * 로그인한다(`bridge_server.py:334` — `PREFERRED_ACCOUNT` 가 있으면 그것, 없으면
 * `accounts[0]`). `/balance` 가 주는 보유는 **그 한 계좌의 것**이다. 그런데 조건검색
 * 「내 보유종목」은 그 보유를 그냥 「실계좌」라 부르고 훑는다 — 계좌를 둘 이상 들고
 * 있는 고객은 나머지 계좌 보유가 **조용히 빠진 채** 「지금 들고 있는 N종목을 다
 * 훑었다」고 읽는다(§178).
 *
 * ★`/balance` 에는 이 목록이 없다★ 캐시 갈래(`bridge_server.py:1080~`)도 `?refresh=1`
 * 갈래도 `accounts` 를 싣지 않는다 — 싣는 곳은 `/health` 뿐이다. 브리지는 고객 PC 에
 * 설치된 exe 라 자동 업데이트가 없으므로, **이미 깔려 있는 브리지가 그대로 답할 수
 * 있는 칸**을 읽는다(브리지 코드 0줄 변경).
 *
 * ★모르면 null★ 응답에 배열이 없으면(옛 브리지·오류 회) `null` 을 돌려주고 화면은
 * 아무 말도 하지 않는다 — 「계좌가 하나뿐이다」와 「못 읽었다」는 다른 말이다(§178).
 */
export function parseBridgeAccounts(res: unknown): string[] | null {
  if (!res || typeof res !== 'object') return null
  const raw = (res as Record<string, unknown>).accounts
  if (!Array.isArray(raw)) return null
  const list = raw
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim())
    .filter((v) => v.length > 0)
  // 빈 배열은 「로그인 전」이다 — 그대로 돌려준다(길이 1 미만이라 아무 말도 안 하게 된다).
  return list
}
