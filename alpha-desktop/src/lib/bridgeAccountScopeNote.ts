// 「잔고」 표가 그리는 것이 **키움 계좌 하나 몫**이라는 사실을 문구로 옮기는 순수 함수.
//
// ★왜 필요한가 — 실측(조각 ᵃ²′²¹, 2026-09-09)★ 직전 조각(`59590c1f3`)이 조건검색
// 「내 보유종목」에 이 사실을 붙였는데, **같은 `positions` 를 근거로 삼는 자리가 하나 더
// 있다** — 「잔고」 탭이다. 두 화면 모두 `useAppStore.positions` 를 읽고, 그 값은 키움
// 브리지 `/balance` 응답이다. 브리지는 `GetLoginInfo("ACCNO")` 로 계좌 목록을 읽어 두고
// 그 중 **한 계좌만** 골라 쓴다(`bridge_server.py:332~337` — `PREFERRED_ACCOUNT` 가 있으면
// 그것, 없으면 `accounts[0]`). 그래서 `positions` 도, 그것으로 더한 총평가손익·수익률·
// 보유종목 수도 전부 그 한 계좌 몫이다.
//
// 그런데 잔고 탭은 그 숫자를 계좌를 가리지 않고 그렸다. 보유가 0이면 아예
// 「연동된 계좌에 보유 종목이 없습니다」라고 단정했다 — 「없다」가 아니라 「이 계좌에는
// 없다」였다(§178). 계좌를 둘 이상 든 고객은 자기 재산을 실제보다 적게 읽는다.
//
// ★어느 서버인가와는 다른 말이다★ `bridgeServerKindNote` 는 모의투자/실서버를 가른다
// (조각 ⓐ-3ᵖ³⁸ᵈ³). 이 파일은 **같은 서버 안에서도 계좌가 여럿**이라는 다른 사실이다.
// ★브리지 코드는 0줄 바꾸지 않는다★ 계좌 목록은 `/health` 가 이미 싣고, 직전 조각이
//   그것을 스토어(`bridgeAccounts`)에 담아 두었다. 이 파일은 그 값을 읽기만 한다.
// ★모르면 아무 말도 하지 않는다(§178)★ 목록을 못 읽었거나 로그인 계좌번호를 모르면
//   `null` — 화면이 한 글자도 안 바뀐다. 「하나뿐」과 「못 읽었다」는 다른 말이다.
// ★끊긴 회는 「지금」이라 단언하지 않는다★ 다른 고지와 같은 `bridgeLinkLost` 판정을 받는다.
import { unscannedKiwoomAccounts } from './holdingsScanScope'
import { normalizeAccountNo } from './bridgeBalance'

export interface BridgeAccountScopeNote {
  /** 표 밑에 붙일 한 줄. */
  text: string
  /**
   * 보유가 0인 회다. 이때가 가장 크게 어긋난다 — 표는 「없습니다」라고만 적는데
   * 실제로는 「이 계좌에는 없습니다」라 화면이 강조를 달리 줄 근거다.
   */
  empty: boolean
}

/**
 * 「브리지가 (마지막으로) 로그인해 있는 XXXX 계좌」 — 이 파일의 모든 문구가 같은 주어를
 * 쓴다(잔고·체결·미체결). 표마다 다시 적으면 한 화면 안에서 주어가 갈린다.
 * ★번호를 모르면 번호 자리만 빠진다★ 계좌 수는 목록으로 알 수 있어 말할 수 있다.
 */
export function loginAccountWho(accountNo: string | null, stale: boolean): string {
  const no = normalizeAccountNo(accountNo)
  return `브리지가 ${stale ? '마지막으로 ' : ''}로그인해 있는 ${no ? `${no} ` : ''}계좌`
}

/**
 * 「잔고」 표가 훑은 범위 한 줄. 이번 로그인 말고 **안 본 키움 계좌가 있을 때만** 말한다.
 *
 * @param accounts  브리지 `/health` 가 실어 준 계좌 목록(모르면 `null`)
 * @param accountNo 지금 로그인해 있는 계좌번호(모르면 `null`)
 * @param positionCount 이 표에 실제로 뜬 보유 종목 수
 * @param stale     브리지에 닿지 못한 회인가(`bridgeLinkLost`)
 */
export function bridgeAccountScopeNote(
  accounts: string[] | null,
  accountNo: string | null,
  positionCount: number,
  stale: boolean,
): BridgeAccountScopeNote | null {
  const others = unscannedKiwoomAccounts(accounts, accountNo)
  if (others <= 0) return null
  const who = loginAccountWho(accountNo, stale)
  if (positionCount <= 0) {
    // ★여기가 가장 크게 거짓이었다★ 「없습니다」를 그대로 두면 나머지 계좌 보유까지
    // 없는 것으로 읽는다. 「안 봤다」와 「없다」를 가른다.
    return {
      text:
        `${who}에 보유가 없다는 뜻입니다`
        + ` — 나머지 ${others}개 키움 계좌의 보유는 여기에 실리지 않습니다.`
        + ' 그 계좌를 보려면 브리지를 그 계좌로 로그인해 주세요.',
      empty: true,
    }
  }
  return {
    text:
      `위 잔고·평가손익은 ${who} 하나의 것입니다`
      + ` — 키움 계좌가 ${others + 1}개인데 나머지 ${others}개는 여기에 실리지 않습니다.`
      + ' 그 계좌를 보려면 브리지를 그 계좌로 로그인해 주세요.',
    empty: false,
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// 「체결」·「미체결」 표 — 같은 브리지 로그인의 장부인데 계좌 근거가 0건이었다
// (조각 ᵃ²′²¹ᵇ, 2026-09-09).
//
// ★실측 — 추측 0건, 소스로 셌다★ 이 두 표를 채우는 `setOrders` 호출부는 두 곳이고
// 둘 다 키움 브리지다(`useBridgePortfolio` `/executions` → `opt10076` · `useBridgeWS`
// 체잔 실시간). `opt10076` 은 **계좌번호 하나짜리 TR** 이고 브리지는 한 번에 키움
// 한 계좌에만 로그인한다(`bridge_server.py:332~337`). 그래서 잔고와 똑같이 이 두 표도
// 그 한 계좌 몫이다. 그런데 두 표에는 서버 종류(`bridgeServerKindNote` — 모의/실서버)와
// 장부 범위(`ORDER_LIST_SCOPE_NOTE` — 국내주식만)만 적혔고 **같은 서버 안의 계좌 수**는
// 한 글자도 없었다.
//
// ★미체결이 잔고보다 급하다★ 잔고를 적게 읽으면 재산을 잘못 아는 데서 끝나지만,
// 「미체결 주문이 없습니다」를 다른 계좌에 낸 주문까지 없는 것으로 읽으면 **같은 주문을
// 한 번 더 낸다** — 실서버라면 실자금 이중주문이다. 이 표에는 취소·정정 버튼이 바로
// 옆에 있는데 다른 계좌 주문은 여기서 되돌릴 수도 없다.
//
// ★못 읽은 회에는 범위를 말하지 않는다★ `orderListState` 의 `scopeNote` 가 정한 규칙을
// 그대로 따른다 — 조회해서 0건일 때(`empty`)와 줄이 있을 때(`ready`)만 말하고,
// 장부를 아예 못 읽은 회(`unloaded`)는 잰 것이 없으니 범위를 말할 것도 없다.
import type { OrderListKind } from './orderListState'

/** 어느 표에 붙이는 고지인가. 「체결」은 이미 오간 돈, 「미체결」은 곧 오갈 돈이다. */
export type BridgeOrderScopeTable = 'filled' | 'pending'

// 다른 계좌를 보는 방법은 지금 하나뿐이다 — 브리지를 그 계좌로 다시 로그인하는 것
// (`PREFERRED_ACCOUNT` 는 기동 환경변수다 · BACKLOG ᵃ²′²²). 없는 방법을 권하지 않는다.
const RELOGIN_TAIL = '그 계좌를 보려면 브리지를 그 계좌로 로그인해 주세요.'

/**
 * 「체결」·「미체결」 표 밑에 붙일 **계좌 범위** 한 줄. 안 본 키움 계좌가 있을 때만 말한다.
 *
 * @param accounts 브리지 `/health` 가 실어 준 계좌 목록(모르면 `null`)
 * @param accountNo 지금 로그인해 있는 계좌번호(모르면 `null`)
 * @param table 어느 표인가
 * @param kind `orderListState` 의 판정 — `unloaded` 면 `null`(잰 것이 없다)
 * @param stale 브리지에 닿지 못한 회인가(`bridgeLinkLost`)
 */
export function bridgeOrderAccountScopeNote(
  accounts: string[] | null,
  accountNo: string | null,
  table: BridgeOrderScopeTable,
  kind: OrderListKind,
  stale: boolean,
): BridgeAccountScopeNote | null {
  if (kind === 'unloaded') return null
  const others = unscannedKiwoomAccounts(accounts, accountNo)
  if (others <= 0) return null
  const who = loginAccountWho(accountNo, stale)
  const empty = kind === 'empty'
  if (table === 'filled') {
    if (empty) {
      // 「당일 체결이 없다」를 다른 계좌 체결까지 없는 것으로 읽지 않게 갈라 적는다.
      return {
        text:
          `${who}에 당일 체결이 없다는 뜻입니다`
          + ` — 나머지 ${others}개 키움 계좌의 체결은 여기에 실리지 않습니다. ${RELOGIN_TAIL}`,
        empty: true,
      }
    }
    return {
      text:
        `위 체결내역은 ${who} 하나의 것입니다`
        + ` — 키움 계좌가 ${others + 1}개인데 나머지 ${others}개 계좌의 체결은`
        + ` 여기에 실리지 않습니다. ${RELOGIN_TAIL}`,
      empty: false,
    }
  }
  if (empty) {
    // ★여기가 가장 위험한 자리다★ 다시 내면 이중주문이 된다는 것을 같이 말한다.
    return {
      text:
        `${who}에 미체결이 없다는 뜻입니다`
        + ` — 나머지 ${others}개 키움 계좌에 낸 주문은 여기에 뜨지 않습니다.`
        + ' 같은 주문을 다시 내기 전에 브리지를 그 계좌로 로그인해 확인해 주세요'
        + ' — 그 주문이 아직 살아 있으면 이중주문이 됩니다.',
      empty: true,
    }
  }
  return {
    text:
      `위 미체결은 ${who} 하나의 것입니다`
      + ` — 키움 계좌가 ${others + 1}개인데 나머지 ${others}개 계좌에 낸 주문은`
      + ' 여기에 뜨지 않아 아직 살아 있어도 이 화면에서는 취소·정정할 수 없습니다.'
      + ` ${RELOGIN_TAIL}`,
    empty: false,
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// 「AI 투자성향 분석 · 배분 조언」 카드 — 판정의 국내주식 종목 구성이 어느 계좌 것인가
// (조각 ᵃ²′²¹ᵃ, 2026-09-09).
//
// ★실측 — 추측 0건, 소스로 셌다★ 이 카드는 `adviceBasis.holdings` 를 백엔드
// (`ai_insights.py`)에 보내고 그 답(성향·위험도·요약·제안)을 그대로 그린다. 그 페이로드의
// 국내주식 줄을 **종목으로 펴는 근거**가 `positions` 다(`splitStockBucketBySymbol` ·
// `UnifiedDashboard.stockSplit`) — 잔고·체결·미체결과 **똑같이** 키움 브리지가 로그인한
// 한 계좌 몫이다(`bridge_server.py:332~337`).
//
// ★잔고보다 더 멀리 간다★ 잔고 표는 숫자를 그대로 옮겨 적을 뿐이지만, 이 카드는 그
// 구성으로 **판정**을 만든다 — 백엔드 `_symbol_concentration` 이 종목 구성에서 HHI 와
// 「유효 투자처 수」를 내고 `_concentration_uplift` 가 위험도에 최대 0.25 를 얹는다.
// 즉 안 본 계좌의 보유가 판정 자체를 바꾼다. 그런데 카드에는 그 근거가 한 글자도
// 없었다 — 고객은 「위험도 높음 · 집중」을 자기 재산 전체에 대한 판정으로 읽는다(§178).
//
// ★방향을 정해 말하지 않는다★ 못 본 계좌가 다른 종목을 들고 있으면 실제로는 더 분산돼
// 있고, 같은 종목을 더 들고 있으면 더 쏠려 있다. 어느 쪽인지 이 화면은 모른다 —
// 「달라질 수 있다」까지만 말한다.
// ★종목이 이 판정에 실리지 않은 회에는 말하지 않는다★ 코인만 든 고객, 브리지가 아직
// 보유를 못 읽은 회에는 계좌 범위를 말할 것이 없다(잰 것이 없다).

/**
 * AI 조언 카드 밑에 붙일 **계좌 범위** 한 줄. 안 본 키움 계좌가 있고, 이 판정에 실제로
 * 국내주식 종목이 실렸을 때만 말한다.
 *
 * @param accounts 브리지 `/health` 가 실어 준 계좌 목록(모르면 `null`)
 * @param accountNo 지금 로그인해 있는 계좌번호(모르면 `null`)
 * @param stockSymbolCount 이 판정에 실제로 실린 국내주식 **종목 수**(0 이면 `null`)
 * @param stale 브리지에 닿지 못한 회인가(`bridgeLinkLost`)
 */
export function bridgeAdviceAccountScopeNote(
  accounts: string[] | null,
  accountNo: string | null,
  stockSymbolCount: number,
  stale: boolean,
): string | null {
  if (!(stockSymbolCount > 0)) return null
  const others = unscannedKiwoomAccounts(accounts, accountNo)
  if (others <= 0) return null
  const who = loginAccountWho(accountNo, stale)
  return (
    `위 판정의 국내주식 종목 ${stockSymbolCount}개는 ${who}에서만 읽었습니다`
    + ` — 키움 계좌가 ${others + 1}개인데 나머지 ${others}개 계좌의 보유는 이 분석에`
    + ' 들어가지 않아, 그 보유에 따라 분산·위험도 판정이 달라질 수 있습니다.'
    + ` ${RELOGIN_TAIL}`
  )
}
