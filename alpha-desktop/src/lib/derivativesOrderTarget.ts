/**
 * derivativesOrderTarget — 선물옵션 주문 패널이 **무엇을 대상으로 주문을 내는지**를
 * 화면에 정직하게 적는 순수 함수.
 *
 * ★왜 있나 — 지어낸 문제가 아니다. 소스로 셌다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵝ)★
 *
 * `DerivativesOrderPanel` 은 고객에게 **세 칸을 요구한다**.
 *   · 종류(선물 / 콜 / 풋)
 *   · 행사가(strike) — 옵션이면 **필수 검증**까지 한다(`isOption && !strike` 면 주문을 막는다)
 *   · 만기(YYYYMM)
 * 그리고 confirm 창이 그 값들을 **되읽어 준다**(「[콜옵션] … · 행사가 332.5 · 만기 202609」).
 * 고객은 당연히 그 셋이 주문을 정한다고 읽는다.
 *
 * ★그런데 셋 다 주문에 실리지 않는다★
 *   · 화면이 보내는 것은 `placeInstanceOrder(backendId, { side, symbol, quantity,
 *     price, order_type })` — **다섯 칸뿐**이다. `kind`·`strike`·`expiry` 는 0회 등장한다.
 *   · 그 `symbol` 은 **위에서 고른 종목의 코드**(`selectedStock.code`) 하나다.
 *   · 백엔드도 같다 — `kis_derivatives_broker._build_order_payload` 가 만드는 KIS 바디는
 *     `SHTN_PDNO: inst.symbol` 하나로 계약을 가리킨다. 콜/풋·행사가·만기는 주문 바디가
 *     아니라 종목 메타(`register_instrument`)에 있고, **주문 호출은 그것을 인자로 받지
 *     않는다**(`_place(code, qty, price, side, order_type)`).
 *
 * 즉 고객이 행사가를 바꿔도, 만기를 바꿔도, 콜을 풋으로 바꿔도 **주문 대상은 한 글자도
 * 바뀌지 않는다.** 화면이 요구하고 되읽어 주는 값이 아무 데도 가지 않는 것 —
 * 이것이 §178 이 금지하는 「하는 척」이다. 그래서 **말한다**.
 *
 * ★고치는 방향을 반대로 잡지 않았다★ 세 칸을 지우지 않는다. 실주문 배선이 붙을 때
 * 필요한 값이고, 무엇보다 **지금 고객이 채워 넣은 것을 없애면 더 헷갈린다.**
 * 값이 어디로 가는지(가지 않는지)를 적을 뿐이다.
 *
 * ★안 채운 칸은 말하지 않는다★ 비워 둔 만기를 두고 「만기는 안 실립니다」라고 하면
 * 소음이다. **고객이 실제로 채운 칸**만 센다. 종류는 기본값이 '선물' 이라 콜/풋을
 * 고른 회에만 센다(고객이 고른 것이다).
 *
 * ★주문 경로는 한 줄도 안 건드린다★ 이 파일은 문자열만 만든다. 무엇이 전송되는지는
 * 종전 그대로다(`_LIVE_ORDER_ENABLED=False` 라 지금은 어차피 미전송이다 —
 * 그 사실은 패널 상단 배너와 `orderNotSentText` 가 이미 말한다).
 */

export type DerivKind = 'futures' | 'call' | 'put'

export const DERIV_KIND_LABEL: Record<DerivKind, string> = {
  futures: '선물',
  call: '콜옵션',
  put: '풋옵션',
}

export type DerivTargetInput = {
  kind: DerivKind
  /** 위에서 고른 종목의 코드 — 이것 하나가 주문 대상이다 */
  code?: string | null
  /** 위에서 고른 종목의 이름(있으면 함께 보여 준다) */
  name?: string | null
  /** 행사가 입력칸의 날것 문자열 */
  strike?: string | null
  /** 만기 입력칸의 날것 문자열 */
  expiry?: string | null
}

export type DerivTargetView = {
  /** 주문이 실제로 가리키는 종목코드 — 고르지 않았으면 null */
  targetCode: string | null
  /** 「이 주문의 대상」 한 줄 */
  targetNote: string
  /** 고객이 채웠지만 주문에 실리지 않는 칸 이름들(빈 배열이면 아무 말도 안 한다) */
  droppedFields: string[]
  /** 그 칸들에 대한 안내 — 실리지 않는 칸이 없으면 null */
  droppedNote: string | null
}

/** 입력칸의 날것 문자열이 「고객이 실제로 채운 값」인지 */
function filled(v: string | null | undefined): boolean {
  return typeof v === 'string' && v.trim() !== ''
}

/**
 * 주문 대상 + 실리지 않는 칸을 센다.
 *
 * 새 조회 0건 · 새 상태 0개 — 패널이 이미 손에 쥔 값만 본다.
 */
export function derivativesOrderTarget(input: DerivTargetInput): DerivTargetView {
  const code = typeof input.code === 'string' ? input.code.trim() : ''
  const targetCode = code === '' ? null : code
  const name = typeof input.name === 'string' ? input.name.trim() : ''

  const targetNote = targetCode === null
    ? '주문 대상이 정해지지 않았습니다 — 위 종목 목록에서 종목을 고르면 그 종목코드로 주문이 나갑니다.'
    : `이 주문의 대상은 위에서 고른 종목 하나입니다 — ${name === '' ? targetCode : `${name} (${targetCode})`}.`

  // ★고객이 고르거나 채운 것만 센다★ 종류는 기본값이 '선물' 이라 콜/풋만 센다.
  const droppedFields: string[] = []
  if (input.kind === 'call' || input.kind === 'put') droppedFields.push('종류')
  if (filled(input.strike)) droppedFields.push('행사가')
  if (filled(input.expiry)) droppedFields.push('만기')

  const droppedNote = droppedFields.length === 0
    ? null
    : `${droppedFields.join('·')}는 주문에 실리지 않습니다 — 선물옵션 계약은 종목코드 하나로`
      + ' 정해지고(콜/풋·행사가·만기가 그 코드에 들어 있습니다), 이 화면은 그 코드를 위에서'
      + ' 고른 종목에서 받습니다. 지금 적어 두신 값은 확인용으로만 쓰입니다.'

  return { targetCode, targetNote, droppedFields, droppedNote }
}

export type DerivConfirmInput = DerivTargetInput & {
  /** 실제로 전송되는 방향 — 이 값 하나가 주문 바디의 `side` 다 */
  side: 'buy' | 'sell'
  /** 화면이 부르는 방향 이름 그대로(위험 경고 포함) */
  sideLabel: string
  /** 계약 수 */
  qty: number
  orderType: 'limit' | 'market'
  /** 지정가일 때의 가격(pt) */
  price: number
}

/**
 * 주문 버튼을 눌렀을 때 뜨는 확인창 문구.
 *
 * ★종전 문구를 지우지 않았다★ 첫 줄은 종전과 같은 것을 같은 순서로 말한다
 * (`[콜옵션] 삼성전자 매도 · 진입(숏) 3계약 · 행사가 332.5 · 만기 202609 @ 2.5?`).
 * 다만 그 줄이 「이 셋이 주문을 정한다」로 읽히므로, **실제로 나가는 것**과
 * **나가지 않는 칸**을 아래에 이어 붙인다. 값은 한 개도 바꾸지 않는다.
 */
export function derivativesConfirmText(input: DerivConfirmInput): string {
  const view = derivativesOrderTarget(input)
  const kindLabel = DERIV_KIND_LABEL[input.kind]
  const name = typeof input.name === 'string' && input.name.trim() !== ''
    ? input.name.trim()
    : (view.targetCode ?? '')

  const head = `[${kindLabel}] ${name} ${input.sideLabel} ${input.qty}계약`
    + `${filled(input.strike) ? ` · 행사가 ${String(input.strike).trim()}` : ''}`
    + `${filled(input.expiry) ? ` · 만기 ${String(input.expiry).trim()}` : ''}`
    + `${input.orderType === 'limit' ? ` @ ${input.price}` : ' (시장가)'}`

  const sent = `실제로 전송되는 것: 종목코드 ${view.targetCode ?? '-'}`
    + ` · ${input.side === 'buy' ? '매수' : '매도'} · ${input.qty}계약`
    + ` · ${input.orderType === 'limit' ? `지정가 ${input.price}` : '시장가'}`

  const lines = [head, '', sent]
  if (view.droppedNote) lines.push(`실리지 않는 칸: ${view.droppedFields.join('·')}`)
  // ★확인창에는 «확실한 것»만 올린다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵝ′)★ 6자리 숫자 코드는
  // KRX 주식 종목코드라는 것이 확실하므로, 누르기 직전에 그 사실을 말한다.
  // `unverified` 는 «모른다» 라서 여기엔 안 올린다 — 모르는 것으로 결정을 막지 않는다
  // (그 갈래의 안내는 패널 안에 늘 떠 있다).
  const pick = derivativesContractPick(view.targetCode)
  if (pick.state === 'stock_code') lines.push(pick.note)
  lines.push('', '주문하시겠습니까?')
  return lines.join('\n')
}

/* ────────────────────────────────────────────────────────────────────────────
 * 「그 종목코드가 애초에 계약을 가리킬 수 있는가」 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹″ᵃ′²ᵝ′)
 *
 * ★위 `droppedNote` 가 남긴 틈★ 그 문장은 「이 화면은 그 코드를 위에서 고른 종목에서
 * 받습니다」라고만 말한다. 고른 종목이 **계약이긴 하다**는 뜻으로 읽힌다.
 * 그래서 이 조각은 «이 앱이 선물옵션 종목을 내주는 길이 하나라도 있는가» 를 셌다.
 *
 * ★센 결과 — 없다. 소스로 전수했다(추측 0건)★
 *   · `setSelectedStock` 호출부는 **8곳뿐**이고 그 어느 곳도 선물옵션 계약을 주지 않는다.
 *     ① `StockInfoBar` 검색 — 시장을 `stockSearchSource()` 가 정하는데 갈래가
 *        `kr_stock`·`us_stock` **둘뿐**이다(`lib/stockSearchMarket.ts`). `kr_futures`/
 *        `kr_options` 인스턴스는 기본값 KR 로 떨어져 **주식**을 찾는다.
 *        직접입력도 `allowsSixDigitCode` + `/^\d{6}$/` 라 6자리 주식코드만 통과한다.
 *     ② 백엔드도 안 받는다 — `/api/paper-trading/search` 의 `market` 은
 *        `^(kr_stock|us_stock|crypto|spot|futures)$` 로 **`kr_futures`·`kr_options` 가 없다**.
 *     ③ `WChartPanel` 직접입력 — `/^\d{6}$/` 로 막혀 있다.
 *     ④ `AIRecommendations` — `item.asset !== 'stock'` 이면 아예 반환한다.
 *     ⑤ `ThemePanel` — 테마 편입 **주식**.
 *     ⑥ `PortfolioPanel` — 관심종목 목록이고, 그 목록에 코드를 넣는 자리가 다시
 *        위 경로들이다(`:124`).  ⑦⑧ `useBackendWS`·`useBridgeWS` — **이미 선택된**
 *        코드의 시세가 왔을 때만 갱신한다(새 종목을 만들지 않는다).
 *
 * 즉 이 패널의 주문 대상은 **언제나 주식 종목코드**다. 백엔드 어댑터는 그 자리에
 * 계약을 기대한다(`kis_derivatives_broker` 의 `SHTN_PDNO`). 고객은 그 사실을 화면
 * 어디서도 알 수 없었다 — 종목을 고르고 계약 수까지 넣으면 주문이 될 것처럼 보인다.
 *
 * ★코드 모양으로 넘겨짚지 않는다★ 「선물옵션 코드는 9자리」라고 단정할 근거는 지금
 * 어댑터 독스트링 한 줄뿐이라, 그 규칙으로 판정하지 **않는다**. 대신 이 파일이 아는
 * 확실한 것만 말한다 — **6자리 숫자 코드는 KRX 주식 종목코드다**(위 ①③ 이 그것만
 * 통과시키고, 번들·`kr_stock` 검색이 그것만 준다). 그 밖의 모양은 «모른다» 로 둔다.
 * ──────────────────────────────────────────────────────────────────────────── */

export type DerivContractState =
  /** 아직 종목을 고르지 않았다 */
  | 'none'
  /** 6자리 숫자 — KRX 주식 종목코드다. 계약이 아니다(확실). */
  | 'stock_code'
  /** 그 밖의 모양 — 계약인지 아닌지 이 화면은 모른다. 단정하지 않는다. */
  | 'unverified'

/** 어느 갈래에서든 참인 사실 한 줄 — 이 앱에는 계약을 고르는 검색이 아직 없다. */
const NO_CONTRACT_SEARCH = '이 화면의 종목 검색은 주식만 찾습니다 — 선물옵션 계약을 고르는 길이 아직 없습니다.'

export type DerivContractView = {
  state: DerivContractState
  /** 고객에게 보일 한 줄(늘 있다 — 위 사실은 어느 갈래에서나 참이다) */
  note: string
}

/**
 * 고른 종목코드가 선물옵션 계약을 가리킬 수 있는지.
 *
 * 새 조회 0건 — 패널이 이미 쥔 코드 문자열만 본다.
 */
export function derivativesContractPick(code?: string | null): DerivContractView {
  const c = typeof code === 'string' ? code.trim() : ''
  if (c === '') return { state: 'none', note: NO_CONTRACT_SEARCH }
  if (/^\d{6}$/.test(c)) {
    return {
      state: 'stock_code',
      note: `선택된 ${c} 는 6자리 KRX 주식 종목코드입니다 — 선물옵션 계약코드가 아닙니다.`
        + ` ${NO_CONTRACT_SEARCH} 지금은 이 주문이 가리킬 계약이 정해지지 않습니다.`,
    }
  }
  return { state: 'unverified', note: `${NO_CONTRACT_SEARCH} 이 코드가 계약코드인지 화면은 확인하지 못합니다.` }
}
