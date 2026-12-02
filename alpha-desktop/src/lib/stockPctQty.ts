/**
 * stockPctQty — 국내주식 주문패널 수량 % 버튼 판정 한 벌.
 *
 * 왜 있나(2026-09-05 조각 ㋿¹⁹³′, BACKLOG 의 ㋿¹⁹³ 가 「먼저 재라」로 열어 둔 자리):
 *
 * `OrderPanel.setQtyByPct` 는 `side` 를 **아예 보지 않고** 늘 「예수금 × % ÷ 현재가」로
 * 수량을 만들었다. 삼성전자 10주를 든 계좌에서 [100%] 매도를 눌러도 예수금 기준의
 * 엉뚱한 주수가 수량 칸에 들어간다 — 실계좌 국내주식 화면이라, 보유보다 많으면
 * 증권사가 되돌리고(주문 실패) 보유보다 적으면 고객은 다 판 줄 알고 화면을 닫는다.
 * 코인 패널에서 고친 것(㋿¹⁹²·㋿¹⁹³)과 같은 병이고 여기만 남아 있었다.
 *
 * ★보유 수량은 이미 오고 있었다(측정 결과 — 추측 0건)★
 * `useBridgePortfolio.ts:74`·`:79` 가 **같은 `/balance` 응답 한 벌**로 `deposit` 과
 * `positions` 를 세팅한다. 즉 예수금이 있는 화면에는 보유 수량도 이미 있다 —
 * 새 요청도, 백엔드 변경도 없다.
 *
 * ★없는 것과 0 을 가르는 일은 부르는 쪽이 한다★ 여기서 `heldQty` 는
 * `null`(잔고를 아직 못 읽었다) 과 `0`(읽었는데 안 들고 있다)이 다른 값이다.
 * 뭉개면 「팔 게 없다」와 「잔고를 못 받았다」가 같은 문장이 된다(§178).
 *
 * ★그 회차는 매수 갈래를 손대지 않았다★ 셈도 문구도 한 글자 안 바꿨고, 종전에 사유 없이
 * 조용히 빠져나가던 자리(`if (p <= 0) return`)에만 코인 패널이 이미 쓰는 문장을 얹었다.
 *
 * 그 뒤 2026-09-05 조각 ㋿¹⁹⁵ᶠ′³ 이 **매수 갈래의 셈을 고쳤다** — 아래 매수 블록 참고.
 * 수수료를 세지 않아 [100%] 가 늘 예수금을 넘치는 주수를 채우고 있었다.
 */

import {
  balanceUnloadedActionNote,
  depositCarriedOverQtyNote,
  depositMarketClosedQtyNote,
  type BalanceUnloadedReason,
} from './balanceSummaryState'
import {
  depositBudgetWord,
  depositFieldQtyNote,
} from './depositFieldTrust'
import { STOCK_FEE_LABEL, STOCK_FEE_SCOPE_NOTE, maxStockBuyQty } from './stockTradeFee'

/**
 * ★같은 사정이면 같은 말을 한다★ 아래 판정과 주문패널의 「매수가능/보유」 줄
 * (`stockOrderBasis`)이 **같은 문장 한 벌**을 읽는다. 글자는 종전 그대로다.
 */
export const NO_STOCK_NOTE = '종목을 먼저 선택해 주세요.'
export const US_STOCK_SELL_NOTE =
  '해외주식 보유 수량은 이 화면에서 조회하지 못합니다. 수량을 직접 입력해 주세요.'
export const US_STOCK_BUY_NOTE =
  '해외주식은 원화 예수금으로 비중을 계산할 수 없습니다. 수량을 직접 입력해 주세요.'
/**
 * 현재가를 못 받아 셈을 못 한 회(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵅ¹ᵃ¹ᵢ 에서 상수로 뽑았다).
 * ★글자는 한 글자도 안 바꿨다★ 종전 인라인 문자열 그대로다 — 뽑은 이유는
 * `filledQtyScope.stockPctNoteAboutBalance` 가 **문장을 한 벌 더 적지 않고**
 * 이 상수를 그대로 견주기 위해서다. 두 벌로 적으면 문구를 고칠 때 갈라져,
 * 잔고와 무관한 참인 안내가 잔고가 바뀌었다는 이유로 조용히 거둬진다.
 */
export const STOCK_PCT_NO_PRICE_NOTE =
  '현재가를 아직 받지 못했습니다. 지정가 칸에 가격을 입력하면 그 가격으로 수량을 계산합니다.'

export type StockPctQty =
  /**
   * 수량 칸에 넣을 값. `basisNote` 가 있으면 **채우되 함께 말할 것**이 있다는 뜻이다
   * (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹′ — 기준 값의 이름을 확인하지 못했다). 막지 않는다.
   */
  | { kind: 'ok'; qty: string; basisNote?: string }
  | { kind: 'notice'; note: string }

export interface StockPctInput {
  /** 매수 / 매도 — 기준이 다르다. 매수는 예수금, 매도는 보유 수량. */
  side: 'buy' | 'sell'
  /** 10 · 25 · 50 · 100 */
  pct: number
  /** 지정가 칸의 값 → 없으면 선택 종목 현재가. 둘 다 없으면 0. */
  price: number
  /** 브리지 `/balance` 의 예수금. 매수 기준. */
  deposit: number | null
  /**
   * 예수금을 **한 번이라도 받은 적이 있는가**(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹‴).
   * ★선택 인자가 아니다★ 스토어의 `deposit` 초기값은 `0` 이라, 이 플래그가 없으면
   * 「아직 못 읽었다」와 「읽어 보니 0원이다」가 **같은 숫자**다. 안 넘기는 호출자가
   * 생기면 그 화면에서 이 병이 그대로 되살아난다 — `depositField` 와 같은 이유로
   * 타입으로 막는다. 화면 상자(`stockOrderBasis`)가 보는 그 플래그와 같은 값이다.
   */
  depositLoaded: boolean
  /**
   * 브리지가 `deposit` 과 함께 실어 보낸 **칸 이름**(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹′).
   * ★선택 인자가 아니다★ 안 넘기면 그 호출자는 이름을 확인하지 않은 값으로
   * 수량을 채우게 되고, 화면 상자(`stockOrderBasis`)는 「항목 미확인」이라 적는데
   * 버튼만 조용히 그 수를 쓴다 — 그것이 이 조각이 고친 병이다. 타입으로 막는다.
   * `null` = 브리지가 안 알려줬다(옛 브리지).
   */
  depositField: string | null
  /**
   * 이 종목의 보유 주수. `null` = 잔고를 아직 못 읽었다(`positionsLoaded === false`),
   * `0` = 읽었는데 이 종목은 안 들고 있다.
   */
  heldQty: number | null
  /**
   * 이 종목의 **매매가능 주수** — 보유 주수에서 미체결 매도 등으로 묶인 주수를 뺀 값이다
   * (키움 OPW00018 의 「매매가능수량」 칸. `bridge_server.py` 가 값이 있을 때만 실어 보낸다).
   * ★`null`/`undefined` 는 0 이 아니다★ 브리지가 그 칸을 안 실어 보냈다는 뜻이고,
   * 그때는 종전대로 `heldQty` 가 기준이다 — 고객 PC 의 브리지 exe 는 자동 업데이트가
   * 없어서 구버전이 섞여 돈다.
   */
  sellableQty?: number | null
  /** 종목을 골랐는가. */
  hasStock: boolean
  /** 해외주식 인스턴스인가 — 원화 예수금도, 키움 보유목록도 기준이 못 된다. */
  isUsStock: boolean
  /**
   * 잔고를 **왜** 못 읽었는가(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗). 화면 상자(`stockOrderBasis`)가 보는
   * 그 값과 같은 값이다 — 같은 사정에 위아래가 다른 할 일을 말하면 둘 중 하나는 거짓이다.
   * ★선택 인자다★ 형제인 `stockOrderBasis.unloadedReason` 과 같은 모양으로 둔다.
   * 모르면(`null`·생략) 종전 문구 그대로고, 없는 원인을 만들지 않는다(§178).
   */
  unloadedReason?: BalanceUnloadedReason | null
  /**
   * 예수금을 마지막으로 **실제로 받은** 시각(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗″). 화면 상자
   * (`stockOrderBasis`)가 보는 그 값과 같은 값이다. 최신 응답에만 그 칸이 빠진 회에서
   * **이 수량이 언제 기준의 값으로 계산됐는지**를 말하는 데 쓴다.
   * ★선택 인자다★ 안 넘기면 시각을 지어내지 않고 「이전에 읽은」이라고만 말한다.
   */
  depositUpdatedAt?: number | null
  /**
   * 브리지가 밝힌 **장 마감 단락 여부**(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗‴). 화면 상자
   * (`stockOrderBasis`)가 보는 그 값과 같은 값이다 — 상자가 「장중 마지막으로 읽은 값」
   * 이라 적는데 버튼은 조용하면, 고객은 그 주수가 지금 기준인 줄 안다.
   * ★`true` 일 때만 말한다★ `null`(표식 없는 옛 브리지)·`false`(장중)는 종전 그대로다.
   */
  marketClosed?: boolean | null
}

/**
 * % 버튼을 눌렀을 때 수량 칸에 넣을 값, 또는 **왜 못 넣는지**.
 * ★값을 지어내지 않는다★ 기준을 모르면 수량을 계산하지 않고 사유를 낸다(§178).
 */
export function stockPctQty(input: StockPctInput): StockPctQty {
  const { side, pct, price, deposit, depositLoaded, depositField, heldQty, sellableQty, hasStock, isUsStock, unloadedReason = null, depositUpdatedAt = null, marketClosed = null } = input

  if (!hasStock) {
    return { kind: 'notice', note: NO_STOCK_NOTE }
  }

  if (side === 'sell') {
    // ★해외주식은 보유 소스가 다르다 — 원화 예수금 문구를 재활용하면 틀린 말이 된다★
    // 키움 브리지 `/balance` 의 보유목록은 국내주식뿐이라, 해외 종목은 여기서
    // '보유 0' 으로 보인다. 안 들고 있는 것이 아니라 **못 보는 것**이다.
    if (isUsStock) {
      return {
        kind: 'notice',
        note: US_STOCK_SELL_NOTE,
      }
    }
    if (heldQty === null || !Number.isFinite(heldQty)) {
      // ★할 일은 사정마다 다르다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗ · §178)★ 종전에는 사정과 무관하게
      // 「증권사 연결 상태를 확인해 주세요」 한 문장이었다 — 브리지도 로그인도 멀쩡하고
      // 잔고 TR 응답만 기다리는 계좌(`no_data`)에는 **고칠 것이 없는 연결**을 확인하러
      // 보내는 틀린 지시였다. 바로 아래 기준 상자는 같은 계좌에 「기다리는 중입니다」라고
      // 이미 적고 있었다 — 한 화면의 위아래가 갈렸다.
      // 뒤 토막만 쓰는 이유: 앞 토막(진단)은 이 문장이 「보유 수량을 …」로 이미 말했고,
      // 상자가 진단 전문을 늘 띄우고 있다.
      return {
        kind: 'notice',
        note: `보유 수량을 아직 불러오지 못했습니다. ${balanceUnloadedActionNote(unloadedReason)}`,
      }
    }
    // ★기준은 「팔 수 있는 주수」다 — 보유 주수가 아니다★
    // 미체결 매도가 걸린 종목은 보유 10주라도 지금 낼 수 있는 것이 3주일 수 있고,
    // 그때 [100%] 로 10주를 넣으면 증권사가 주문을 통째로 되돌린다(실계좌 화면이다).
    // 매매가능수량이 안 왔으면(구버전 브리지) 종전 그대로 보유 주수를 쓴다.
    const sellable =
      typeof sellableQty === 'number' && Number.isFinite(sellableQty) && sellableQty >= 0
        ? Math.min(sellableQty, heldQty)
        : null
    const basisQty = sellable ?? heldQty
    if (basisQty <= 0) {
      // ★§178 — 「보유 수량이 없다」고 말하지 않는다★ 보유는 있는데 전부 묶인 계좌에
      // 그 문장을 쓰면 거짓말이다. 원인도 단정하지 않는다 — 증권사가 준 칸을 옮길 뿐이다.
      if (sellable !== null && heldQty > 0) {
        return {
          kind: 'notice',
          note: `보유 ${heldQty.toLocaleString()}주 중 지금 매도할 수 있는 수량이 0주입니다(증권사가 알려준 매매가능수량).`,
        }
      }
      return { kind: 'notice', note: '이 종목의 보유 수량이 없어 매도 수량을 계산할 수 없습니다.' }
    }
    // ★기준보다 많이 넣지 않는다★ 내림이다. 반올림하면 3주의 50% 가 2주가 되어
    // 기준을 넘기지는 않지만, 1주를 든 계좌의 [50%] 가 1주(=전량)로 올라간다.
    const target = Math.floor(basisQty * (pct / 100))
    if (target < 1) {
      const label = sellable !== null ? '매도가능' : '보유'
      return {
        kind: 'notice',
        note: `${label} ${basisQty.toLocaleString()}주의 ${pct}% 는 1주 미만이라 계산할 수 없습니다.`,
      }
    }
    return { kind: 'ok', qty: String(Math.min(basisQty, target)) }
  }

  // ── 매수 ──
  // ★§178 — 예수금을 모르면 지어내지 않는다★
  // 종전에는 예수금을 100만원(해외 1만달러)으로 **가정**해 수량을 채웠다.
  if (isUsStock) {
    return {
      kind: 'notice',
      note: US_STOCK_BUY_NOTE,
    }
  }
  if (!Number.isFinite(price) || price <= 0) {
    // 종전에는 여기서 **사유 없이 조용히** 빠져나갔다(`if (p <= 0) return`) — 고객은
    // 버튼이 고장 난 것인지 자기가 뭘 안 한 것인지 알 방법이 없었다. 문장은
    // 코인 패널(`coinPctQty`)이 이미 쓰는 것 그대로다.
    return { kind: 'notice', note: STOCK_PCT_NO_PRICE_NOTE }
  }
  // ★「못 읽었다」와 「읽어 보니 0원이다」는 다른 말이다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹‴ · §178)★
  // 종전에는 `if (!deposit || deposit <= 0)` 한 줄이 둘을 뭉개, 현금을 다 써서 주문가능금액이
  // 0 인 계좌(= 주식만 든 계좌)에도 「아직 불러오지 못했습니다. 증권사 연결 상태를
  // 확인해 주세요」가 떴다 — 우리는 그 값을 **읽었고** 브리지도 멀쩡한데, 고객은 멀쩡한
  // 연결을 의심하며 브리지를 다시 깔게 된다. 바로 위 상자(`stockOrderBasis`)는 같은 계좌에
  // 「매수가능 (예수금) 0 원」을 **읽은 값으로** 그리므로 한 화면의 위아래가 갈렸다.
  // ★브리지가 값이 0 이어도 이름표를 싣는다는 것은 실제로 셌다★
  // `bridge_server.py:988`·`:1446` 은 `_dep is not None` 을 조건으로 `deposit_field` 를
  // 동봉한다 — `0` 은 `None` 이 아니다. 즉 이 갈래는 이름표가 온 계좌에서도 일어난다.
  const budgetWord = depositBudgetWord(depositField)
  if (!depositLoaded || typeof deposit !== 'number' || !Number.isFinite(deposit)) {
    // ★앞 토막(무엇을 못 읽었는가)은 한 글자도 안 바꾼다★ 값을 못 받았으면 이름표도
    // 함께 없을 때가 대부분이고, 「증권사 잔고 (항목 미확인)을 아직 불러오지 못했습니다」는
    // 읽기 더 어렵다 — 그래서 여기서는 `depositBudgetWord` 를 쓰지 않는다.
    // ★뒤 토막(할 일)만 사정에 맞게 고른다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗ · §178)★ 종전의
    // 「증권사 연결 상태를 확인해 주세요」는 브리지도 로그인도 멀쩡하고 잔고 TR 응답만
    // 기다리는 계좌(`no_data`)에 **고칠 것이 없는 연결**을 확인하러 보내는 틀린 지시였다.
    return {
      kind: 'notice',
      note: `예수금을 아직 불러오지 못했습니다. ${balanceUnloadedActionNote(unloadedReason)}`,
    }
  }
  if (deposit <= 0) {
    // ★읽은 값을 그대로 말하고, 무엇 때문인지는 단정하지 않는다(§178)★ 0원인 사정
    // (전액 매수·미수 상환 등)을 우리는 모르므로 「연결을 확인하라」 같은 행동 지시를
    // 붙이지 않는다. 이름은 상자와 같은 한 벌(`depositBudgetWord`)이 부른다.
    return {
      kind: 'notice',
      note: `증권사가 알려준 ${budgetWord} 값이 ${Math.floor(deposit).toLocaleString()}원이라 매수 수량을 계산할 수 없습니다.`,
    }
  }
  // ★수수료를 세지 않으면 [100%] 는 늘 넘친다(조각 ㋿¹⁹⁵ᶠ′³)★
  // 종전에는 `Math.floor((deposit * pct/100) / price)` 였다 — 예수금을 꽉 채우는 주수라,
  // 같은 화면이 그 아래에서 「수수료 (0.015%)」를 더 얹어 보여 줬다. 예상 금액 + 수수료가
  // 예수금을 넘어 증권사가 「주문가능금액 부족」으로 되돌린다. 요율은 새로 짓지 않고
  // **그 표시 줄이 쓰던 상수 한 벌**(`stockTradeFee`)을 그대로 읽는다.
  // [50%] 는 「예수금의 절반을 쓰겠다」이므로 수수료도 그 절반 안에서 낸다.
  const budget = deposit * (pct / 100)
  const target = maxStockBuyQty(budget, price)
  // ★이름을 확인한 값에만 「예수금」이라 쓴다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹′)★ 바로 위 상자가
  // 「증권사 잔고 (항목 미확인)」이라 적는데 버튼 아래 문장만 「예수금」이라 부르면
  // 고객은 둘이 다른 값인 줄 안다. 라벨 한 벌을 같이 읽는다.
  if (target < 1) {
    // ★사유를 뭉개지 않는다(§178)★ 주식 값은 되는데 **수수료 때문에** 한 주가 안 되는
    // 계좌에 「현재가가 높아」라고 하면 거짓말이다 — 고객은 가격을 의심하게 된다.
    if (Math.floor(budget / price) >= 1) {
      return {
        kind: 'notice',
        note: `${budgetWord}의 ${pct}% 로는 수수료(${STOCK_FEE_LABEL})까지 내면 1주가 모자랍니다.`,
      }
    }
    return { kind: 'notice', note: `${budgetWord} 대비 현재가가 높아 1주도 매수할 수 없습니다.` }
  }
  // ★막지 않고 채우되 말한다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹′)★ 옛 브리지가 붙은 계좌에서 이 주수는
  // 주문가능금액이 아니라 **계좌 총액** 기준일 수 있다 — 그대로 채우되 그 사실을 낸다.
  // 수량을 안 채우면 고객은 버튼이 고장 난 줄 알고, 조용히 채우면 증권사가 되돌린다.
  // 우리는 진짜 주문가능금액을 모르므로 **주수를 임의로 깎지 않는다**(§178).
  // ★이 수량을 만든 예수금이 **옛것**일 수 있다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗″)★ 최신 응답에만
  // 그 칸이 빠진 회에는 직전 회의 값으로 계산된다 — 그 사이에 다른 주문이 체결됐으면
  // [100%] 가 지금 살 수 없는 주수를 채운다. 수량은 그대로 채우되(막으면 고객은 버튼이
  // 고장 난 줄 안다) **무엇을 기준으로 셌는지**를 낸다. 우리는 지금의 주문가능금액을
  // 모르므로 주수를 임의로 깎지 않는다(§178 — 바로 위 이름표 갈래와 같은 방향).
  const carriedNote =
    depositLoaded && unloadedReason === 'deposit_missing'
      ? depositCarriedOverQtyNote(budgetWord, depositUpdatedAt)
      : // ★장 마감 뒤에는 이 기준이 **얼어 있다**(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗‴)★ 칸이 빠진 것이
        // 아니라 브리지가 TR 을 아예 안 내보낸 것이라 사유 문장이 다르다. 수량은 그대로
        // 채우되(막으면 버튼이 고장 난 줄 안다) 무엇으로 셌는지를 낸다 — 지금의
        // 주문가능금액을 우리는 모르므로 주수를 임의로 깎지 않는다(§178).
        marketClosed === true
        ? depositMarketClosedQtyNote(budgetWord)
        : null
  // ★[100%] 는 이 앱의 요율로 «딱 맞게» 채운다 — 증권사 요율이 더 높으면 거절이다
  //   (2026-09-24, 조각 ⓟ¹ᵐ²ᶠ¹ · 확인창에 같은 사정을 적은 `50253b733` 의 짝)★
  //   이 버튼이 채우는 주수는 `maxStockBuyQty` 가 `STOCK_FEE_RATE` 로 센 값이라
  //   예산을 한 푼까지 쓴다. 고객이 그 수를 그대로 내면, 요율이 더 높은 계좌·등급에서는
  //   증권사가 「주문가능금액 부족」으로 되돌리고 **왜인지 읽을 자리가 0곳**이었다 —
  //   확인창의 넘침 경고(`orderConfirmCapacityWarning`)는 «최대보다 많을 때»만 서는데
  //   이 버튼은 정확히 그 최대를 채우므로 한 번도 서지 않는다.
  // ★pct 가 100 일 때만 붙인다 — 세고 나서 좁혔다(§178)★ [10%]~[50%] 은 예산이
  //   예수금의 일부라, 남은 예수금이 요율 차이보다 훨씬 크다(주문가능금액은 예수금
  //   전액이다). 그 회에 이 줄을 세우면 일어나지 않는 일을 경고하는 상시 한 줄이 된다.
  // ★설 자리는 한 곳·한 줄이다(세었다)★ `OrderPanel.tsx:637` 의 `<p>` 하나뿐이고,
  //   잔고 근거가 바뀌면 다른 사유들과 함께 거둬진다(`stockPctNoteAliveOnBalance`).
  // ★새 어휘 0줄★ 확인창·폰이 쓰는 `STOCK_FEE_SCOPE_NOTE` 한 벌을 그대로 읽는다.
  const feeScopeNote = pct >= 100 ? STOCK_FEE_SCOPE_NOTE : null
  const basisNote =
    [carriedNote, depositFieldQtyNote(depositField), feeScopeNote]
      .filter((n): n is string => n !== null)
      .join(' ') || null
  return basisNote === null
    ? { kind: 'ok', qty: String(target) }
    : { kind: 'ok', qty: String(target), basisNote }
}

/**
 * 스토어 보유목록에서 이 종목의 주수. `positionsLoaded` 가 아직 false 면
 * 「모른다」이므로 **부르지 말고 `null` 을 넘겨라** — 여기서는 목록만 센다.
 * 종목코드는 브리지가 `A` 를 떼어 6자리로 실어 보낸다(`bridge_server.py:323`) —
 * 새 대조 규칙을 짓지 않고 공백만 다듬어 그대로 맞춘다.
 */
export function heldQtyOf(
  positions: ReadonlyArray<{ code: string; quantity: number }>,
  code: string | null | undefined,
): number {
  const want = String(code ?? '').trim().toUpperCase()
  if (!want) return 0
  let sum = 0
  for (const p of positions) {
    if (String(p?.code ?? '').trim().toUpperCase() !== want) continue
    const q = Number(p?.quantity)
    if (Number.isFinite(q) && q > 0) sum += q
  }
  return sum
}

/**
 * 스토어 보유목록에서 이 종목의 **매매가능 주수**. 브리지가 그 칸을 실어 보냈을 때만
 * 숫자를 돌려주고, 아니면 `null` 이다 — `null` 은 「0주」가 아니라 **「모른다」**이고,
 * 부르는 쪽은 그때 종전대로 보유 주수를 기준으로 쓴다(§178).
 *
 * ★한 줄이라도 값이 없으면 통째로 `null` 이다★ 같은 종목이 여러 줄로 오는 계좌에서
 * 빠진 줄을 0 으로 치면 합계가 실제보다 작아져, 팔 수 있는 주식을 못 팔게 막는다.
 */
export function sellableQtyOf(
  positions: ReadonlyArray<{ code: string; quantity: number; sellableQty?: number }>,
  code: string | null | undefined,
): number | null {
  const want = String(code ?? '').trim().toUpperCase()
  if (!want) return null
  let sum = 0
  let seen = false
  for (const p of positions) {
    if (String(p?.code ?? '').trim().toUpperCase() !== want) continue
    const q = Number(p?.quantity)
    if (!Number.isFinite(q) || q <= 0) continue
    const s = p?.sellableQty
    if (typeof s !== 'number' || !Number.isFinite(s) || s < 0) return null
    seen = true
    sum += s
  }
  return seen ? sum : null
}
