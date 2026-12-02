// 코인 미체결 주문 칸 — 판정·문구 한 벌 (순수 · 2026-09-16 조각 ᵒᵐᶜ-b¹ᵇ¹)
//
// ★왜 생겼나★ 접수 문구는 코인 주문을 낸 고객에게 「되돌리려면 거래소 앱에서
//   취소·정정해 주세요」라고 말해 준다(`76ae8652c`). 그런데 **무엇이 걸려 있는지**
//   를 이 프로그램 안에서 볼 곳이 한 곳도 없었다 — 화면의 「미체결」 표는 키움
//   브리지 국내주식 장부뿐이고(`orderListState.ts:58`), 인스턴스 주문은 백엔드
//   `Order` 표에 행도 안 남긴다. 서버가 `GET /api/instances/{id}/open-orders` 로
//   답하게 됐으므로, 그 값을 주문 패널 안에서 그대로 보여 준다.
//
// ★이 파일이 «안» 하는 일★ 취소·정정 버튼을 만들지 않는다. 이 칸은 읽기 전용이다
//   (되돌리는 곳은 여전히 거래소 앱이고, 접수 문구가 그렇게 말한다).
//
// ★사유를 «꺼내는» 일은 제 손으로 하지 않는다(2026-09-19 조각 ᵝ¹ᵅ¹ᵃ)★ 서버가 준
//   `error: …` 는 `serverErrorSaid` 가, 던져진 예외는 `apiErrorText` 가 걷어낸다.
//   둘 다 의존 없는 순수 한 벌이라 이 파일의 성질은 그대로다.
import { apiErrorText } from './apiErrorText'
import { serverErrorSaid } from './serverErrorReason'

/** 서버가 준 한 줄 — `api/backend.InstanceOpenOrder` 와 같은 모양(의존 없음). */
export interface CoinOpenOrderRow {
  order_id: string
  symbol: string
  side: string
  order_type: string
  price: number
  quantity: number
  remaining_quantity: number
  created_at: string
  state: string
}

export type CoinOpenOrdersState =
  | { kind: 'idle' }                                   // 물어볼 자산군이 아니다
  | { kind: 'loading' }
  | { kind: 'list'; rows: CoinOpenOrderRow[] }         // 물어봤다(빈 목록도 사실이다)
  | { kind: 'unknown'; note: string }                  // 못 물어봤다 — 사유를 적는다

/**
 * 이 자산군의 주문이 «걸려 있는 곳» — 문구가 고객을 엉뚱한 앱으로 보내지 않게.
 * 코인은 거래소 앱, 해외주식은 증권사(한국투자) 앱에서 취소·정정한다.
 * ★폰(`alpha-mobile/src/lib/coinOpenOrders.ts`)과 같은 한 벌이다★
 */
export function openOrdersVenueLabel(assetClass: string | null | undefined): string {
  const ac = (assetClass ?? '').trim().toLowerCase()
  // 국내주식(`stock`)도 해외주식과 같이 «증권사» 에 걸려 있다 — 폰과 같은 한 벌이다
  // (`alpha-mobile/src/lib/coinOpenOrders.ts`). ★빈 값은 「거래소」로 둔다★ 서버는
  // 빈 자산군을 `stock` 으로 읽지만, 이 라벨은 코인 패널도 함께 쓰는 한 벌이라
  // 자산군을 못 받은 회에 「증권사」라고 단정하면 코인 고객을 엉뚱한 앱으로 보낸다.
  return ac === 'us_stock' || ac === 'stock' ? '증권사' : '거래소'
}

/**
 * 주식 주문 패널이 이 칸을 서버에 «물을» 계좌인가 — 국내주식·해외주식 두 자산군.
 * (코인·현물·선물은 `CoinOrderPanel` 이 제 갈래로 묻는다.)
 *
 * ★국내주식에서 키움만 «묻지 않는» 이유(조각 ᵒᵐᶜ-b¹ᵇ²ᶜ¹)★ 이 패널 옆의 「미체결」
 * 표는 **키움 OCX 브리지 장부**다(`orderListState.ts:40` — `setOrders` 호출부 두 곳이
 * 전부 그 브리지다). 키움 계좌는 그 표가 이미 걸린 주문을 그리므로, 같은 화면에
 * 서버 칸까지 켜면 같은 사실을 말하는 자리가 둘이 된다. 게다가 서버는 그 연결에
 * 미체결 조회 메서드가 0개라 `adapter_no_open_orders` 로 답하므로
 * (`api/routes/instances.py` — OCX 를 키 검사보다 먼저 가른다), 켜 봐야 「확인하지
 * 못했습니다」 한 줄이 **값이 있는 표 옆에** 서서 고객을 헷갈리게 한다.
 *
 * 반대로 한국투자·LS·DB 같은 **OpenAPI 연결**의 국내주식 계좌는 그 브리지 장부에
 * 행이 구조적으로 한 줄도 없다 — 인스턴스 주문은 브리지를 타지 않기 때문이다.
 * 그 고객에게는 이 칸이 걸린 주문을 볼 **유일한 창**이다.
 *
 * ★가르는 것은 증권사 이름이 아니라 «연결 방식» 이다(2026-09-17 조각 ᵒᵐᶜ-b¹ᵇ²ᶜ¹ᵇ)★
 * 위 두 문단이 말하는 것은 줄곧 **OCX 브리지냐 아니냐**였는데, 종전 판정은 그 자리에
 * `brokerType !== 'kiwoom'` 을 세웠다. 그 둘은 같은 말이 아니다 — PC 는 국내주식
 * 계좌에 **두 방식을 모두** 내준다(`brokerCatalog.loginMethodsForBroker` →
 * `['openapi','ocx']`). 그래서 갈리던 두 자리:
 *   · **한국투자·LS·DB 를 HTS(OCX) 로 붙인 계좌** — 종전엔 이름이 키움이 아니라
 *     칸을 켰다. 그런데 서버는 그 연결을 `adapter_no_open_orders` 로 답하므로
 *     (`routes/instances.py` — `connection_type == 'ocx'` 를 키 검사 앞에서 가른다)
 *     **주문이 실제로 들어 있는 브리지 표 옆에** 「확인하지 못했습니다 — 증권사 앱에서
 *     보세요」가 섰다. 바로 이 함수가 없애려던 그 장면이다.
 *   · **키움을 앱키(OpenAPI)로 붙인 계좌** — 브리지를 안 쓰니 옆 표는 비어 있는데
 *     이름이 키움이라 칸까지 0픽셀이었다.
 * 그래서 서버가 실제로 갈라 보는 값 하나(`connection_type`)로 판정한다.
 *
 * ★모를 때는 짐작을 «바꾸지» 않는다★ 백엔드를 아직 못 받은 로컬 계좌·구버전 응답은
 * 연결 방식이 비어 온다. 그 회에는 종전 판정(키움이면 안 묻는다)으로 물러난다 —
 * 아는 것이 늘지 않았는데 답만 뒤집으면, 지금 고치는 그 혼동을 방향만 바꿔 되풀이한다.
 */
export function stockOpenOrdersAskable(
  assetClass: string | null | undefined,
  brokerType: string | null | undefined,
  connectionType?: string | null,
): boolean {
  const ac = (assetClass ?? '').trim().toLowerCase()
  if (ac === 'us_stock') return true
  if (ac !== 'stock') return false
  const ct = (connectionType ?? '').trim().toLowerCase()
  // OCX 브리지 — 이 화면 옆의 「미체결」 표가 바로 그 장부다.
  if (ct === 'ocx') return false
  // 앱키(REST) — 브리지 장부에 행이 구조적으로 없다. 이 칸이 유일한 창이다.
  if (ct === 'openapi') return true
  return (brokerType ?? '').trim().toLowerCase() !== 'kiwoom'
}

/**
 * 「미체결」 **표**(`PortfolioPanel`)가 이 계좌의 «걸린 주문» 을 서버에 물을 수 있는가.
 *
 * ★왜 주문 패널의 판정을 그대로 못 쓰나(2026-09-18 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³)★
 * 지금 그 표는 **키움 OCX 브리지 국내주식 장부** 한 벌이고(`orderListState.ts` —
 * `setOrders` 호출부 두 곳이 전부 브리지다), 자기 꼬리에
 * 「해외주식·코인·파생 주문은 여기에 표시되지 않습니다」라고 정직하게 적어 둔다.
 * 그런데 그 말이 **막다른 골목**이었다 — 어디서 보라는 말이 없었다.
 * 주문 패널은 같은 것을 이미 묻고 있지만(`stockOpenOrdersAskable` · 코인 패널은
 * `hasCryptoBalanceRoute`) 그 판정은 **패널마다 제 갈래**로 흩어져 있어, 표 쪽에서
 * 「지금 이 계좌는 물을 수 있는가」를 한 번에 물을 자리가 없었다.
 *
 * ★특히 전략매매 탭에는 주문 패널이 아예 없다★ `TradingScreen` 은 그 탭에
 * `PortfolioPanel` 과 `StrategyPanel` 둘만 세운다(`OrderPanelRouter` 0곳). 매매 탭도
 * 주문열은 고객이 끌 수 있는 칸이다(`panels.orderPanel`). 즉 코인·해외주식 전략을
 * 돌리는 고객에게는 **그 표가 유일한 창인 화면**이 실재한다.
 *
 * ★두 갈래를 새로 짓지 않았다★ 주식 쪽은 주문 패널이 쓰는 `stockOpenOrdersAskable`
 * 을 **그대로 부른다.** 코인 쪽은 이 파일이 의존 없는 순수 한 벌이라 자산군 셋을
 * 여기 적었지만, 그것이 `types.isCoinAssetClass`(코인 패널의 `hasCryptoBalanceRoute`
 * 가 타는 그 한 벌)와 **글자 그대로 같은 집합**인 것을 시험이 맞대어 잰다 — 한쪽이
 * 늘면 시험이 깨진다.
 *
 * ★키움 OCX 계좌가 `false` 인 것은 그대로다★ 그 계좌의 걸린 주문은 **이 표가 이미
 * 그리고 있어서**, 켜면 같은 사실을 말하는 자리가 둘이 된다.
 */
export function instanceOpenOrdersAskable(
  assetClass: string | null | undefined,
  brokerType: string | null | undefined,
  connectionType?: string | null,
): boolean {
  const ac = (assetClass ?? '').trim().toLowerCase()
  if (ac === 'crypto' || ac === 'spot' || ac === 'futures') return true
  return stockOpenOrdersAskable(assetClass, brokerType, connectionType)
}

/** 칸 제목 — 자산군에 맞는 곳 이름을 쓴다. */
export function openOrdersTitle(assetClass: string | null | undefined): string {
  return `${openOrdersVenueLabel(assetClass)} 미체결 주문`
}

/** 걸린 주문이 하나도 없을 때의 한 줄. 「없다」는 **물어본 뒤에만** 쓴다. */
export function openOrdersEmptyText(assetClass: string | null | undefined): string {
  return `${openOrdersVenueLabel(assetClass)}에 걸려 있는 미체결 주문이 없습니다.`
}

/** 읽기 전용임을 밝히는 꼬리말 — 접수 문구와 같은 말을 한다. */
export function openOrdersReadonlyNote(assetClass: string | null | undefined): string {
  return `취소·정정은 ${openOrdersVenueLabel(assetClass)} 앱에서 해주세요 — 이 목록은 조회만 합니다.`
}

/** 서버 `reason` → 고객이 읽을 한 문장. 모르는 사유는 그대로 옮긴다(지어내지 않는다). */
export function openOrdersReasonNote(
  reason: string | null | undefined,
  assetClass?: string | null,
): string {
  const r = (reason ?? '').trim()
  // ★고객을 엉뚱한 앱으로 보내지 않는다★ 해외주식 주문은 거래소가 아니라 증권사에
  //   걸려 있다. 자산군을 안 주면 종전 그대로 「거래소」다(코인 화면은 한 글자도
  //   안 바뀐다 — 시험이 종전 상수와 맞대어 잰다).
  const venue = openOrdersVenueLabel(assetClass)
  if (!r) return '미체결 주문을 확인하지 못했습니다.'
  if (r === 'unsupported_asset_class') {
    return '이 자산군의 미체결 주문은 아직 여기서 확인할 수 없습니다 — 거래소·증권사 앱에서 보세요.'
  }
  if (r === 'no_keys') {
    return `${venue} API 키가 연결되어 있지 않아 미체결 주문을 확인하지 못했습니다.`
  }
  if (r === 'no_adapter') {
    return `${venue}에 연결하지 못해 미체결 주문을 확인하지 못했습니다.`
  }
  if (r === 'mock_adapter') {
    return '모의 계좌라 거래소에 걸린 주문이 없습니다 — 이 칸은 실계좌에서만 값을 보여 줍니다.'
  }
  if (r === 'adapter_no_open_orders') {
    return `이 ${venue} 연결에는 미체결 조회가 없어 확인하지 못했습니다 — ${venue} 앱에서 보세요.`
  }
  if (r.startsWith('error:')) {
    // ★거래소가 말한 사유를 그대로 옮긴다★ 서버는 `error: <예외이름>[: <원문>]` 로
    //   보낸다. 종전에는 그 전부를 괄호에 넣어 「(RuntimeError)」 라고만 적었다 —
    //   고객은 **왜** 실패했는지(키 만료·IP 미등록·호출 제한) 알 수 없었고, 걸린
    //   주문을 못 본 채 같은 주문을 한 번 더 냈다.
    //
    // ★꺼내는 일은 한 벌에 맡긴다(2026-09-19 조각 ᵝ¹ᵅ¹ᵃ)★ 종전에는 이 자리가
    //   `slice(6)`·`indexOf(':')` 를 손수 적은 **제 사본**이었다. 같은 일을 하는
    //   `serverErrorSaid` 가 이미 있고(연결 확인·평가금액 칸이 쓴다), 원문이 없는
    //   회의 행동만 달랐다 — 이쪽만 `(TimeoutError)` 를 남겼다. 예외 이름은
    //   고객에게 뜻이 없어 다른 세 자리가 이미 버리기로 한 것이라(`f08883c15`)
    //   여기도 버린다. **없는 말을 짓지 않고**(§178) 사실 한 줄만 남긴다.
    const said = serverErrorSaid(r)
    if (said) {
      return `${venue} 조회가 실패해 미체결 주문을 확인하지 못했습니다 — ${said}`
    }
    return `${venue} 조회가 실패해 미체결 주문을 확인하지 못했습니다 — 걸린 주문은 ${venue} 앱에서 확인해 주세요.`
  }
  return `미체결 주문을 확인하지 못했습니다 (${r}).`
}

/**
 * **던져진 예외**(네트워크 끊김·5xx·타임아웃) → 고객이 읽을 한 문장.
 *
 * ★왜 따로 있나(2026-09-19 조각 ᵝ¹ᵅ¹ᵃ · 소스로 셌다)★ 미체결 칸을 그리는 세 패널
 * (`CoinOrderPanel`·`OrderPanel`·`PortfolioPanel`)은 `catch` 에서
 * `` openOrdersReasonNote(`error: ${err.message}`) `` 로 **서버가 준 적 없는 꼴을
 * 손수 지어** 넘겼다. 그런데 `apiFetch` 가 던지는 말은 `<경로> → <상태코드>: <본문>`
 * 이라(`src/api/backend.ts:248`) 위 함수가 첫 `:` 에서 자르면 남는 것이 **JSON 그대로**
 * 였다 — 고객은 「… 확인하지 못했습니다 — {"detail":"…"}」 를 읽었다. 서버에 닿지도
 * 못한 회는 「(Failed to fetch)」 라는 영어였다.
 *
 * 그 둘을 이미 걷어내는 한 벌이 `apiErrorText` 다(49개 파일이 쓴다). 여기서도 그것을
 * 쓴다 — 사유가 있으면 그 문장만, 없으면 사유 자리를 통째로 뺀다.
 *
 * ★곳 이름을 안 붙인다★ 던져진 예외는 **우리 서버·고객 인터넷** 쪽 실패다. 거기에
 * 「거래소 조회가 실패해」 를 붙이면 거래소가 거절한 것처럼 읽힌다(거짓이다).
 */
export function openOrdersThrownNote(err: unknown): string {
  const reason = apiErrorText(err, '').trim()
  if (!reason) return '미체결 주문을 확인하지 못했습니다.'
  return `미체결 주문을 확인하지 못했습니다 — ${reason}`
}

/**
 * 서버 응답 → 화면 상태. ★`[]` 와 `null` 을 뭉치지 않는다(§178)★
 * `items` 가 `null` 이면 「없다」가 아니라 「못 물어봤다」다.
 */
export function coinOpenOrdersState(
  resp: { supported?: boolean; items?: CoinOpenOrderRow[] | null;
          reason?: string | null; asset_class?: string | null } | null,
): CoinOpenOrdersState {
  if (!resp) return { kind: 'unknown', note: openOrdersReasonNote(null) }
  if (Array.isArray(resp.items)) return { kind: 'list', rows: resp.items }
  // 사유의 «곳 이름»은 서버가 실어 준 자산군으로 정한다(화면이 다시 따지지 않는다).
  return { kind: 'unknown', note: openOrdersReasonNote(resp.reason, resp.asset_class) }
}

/** 매수/매도 — 국내 거래소는 `bid`/`ask`, ccxt 는 `buy`/`sell`. 모르면 빈 문자열. */
export function openOrderSideLabel(side: string | null | undefined): string {
  const s = (side ?? '').trim().toLowerCase()
  if (s === 'bid' || s === 'buy') return '매수'
  if (s === 'ask' || s === 'sell') return '매도'
  return ''
}

/**
 * 수량 칸 — 「남은 수량 / 주문 수량」. 남은 수량이 주문 수량과 같으면 하나만 적는다.
 * ★부분 체결을 숨기지 않는다★ 남은 수량만 적으면 고객은 이미 체결된 몫을 못 본다.
 */
export function openOrderQtyText(row: CoinOpenOrderRow): string {
  const fmt = (n: number) =>
    Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 8 }) : '—'
  const left = Number(row.remaining_quantity)
  const all = Number(row.quantity)
  if (!Number.isFinite(all) || all <= 0) return fmt(left)
  if (!Number.isFinite(left) || left === all) return fmt(all)
  return `${fmt(left)} / ${fmt(all)}`
}

/** 가격 칸 — 시장가는 값이 0 으로 오므로 숫자를 적지 않는다(0원 주문이 아니다). */
export function openOrderPriceText(row: CoinOpenOrderRow): string {
  const p = Number(row.price)
  if (!Number.isFinite(p) || p <= 0) return '시장가'
  return p.toLocaleString(undefined, { maximumFractionDigits: 8 })
}

/**
 * 코인 패널이 이 칸에 다는 제목. ★화면과 «주문 실패 문구» 가 같은 글자를 쓴다★ —
 * 실패 토스트가 「아래 「…」 칸에서 확인해 주세요」 라고 가리키는데 칸 제목이 다른
 * 낱말이면 고객은 그 칸을 못 찾는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³⁴).
 * ★주식 패널은 `openOrdersTitle(assetClass)` 다★ 거기는 자산군에 따라 「증권사」/
 * 「거래소」가 갈리고, 코인 패널은 한 자산군뿐이라 곳 이름을 붙이지 않는다.
 */
export const COIN_OPEN_ORDERS_TITLE = '미체결 주문'

/** 걸린 주문이 하나도 없을 때의 한 줄. 「없다」는 **물어본 뒤에만** 쓴다. */
export const COIN_OPEN_ORDERS_EMPTY_TEXT = '거래소에 걸려 있는 미체결 주문이 없습니다.'

/** 이 칸이 읽기 전용임을 밝히는 꼬리말 — 접수 문구와 같은 말을 한다. */
export const COIN_OPEN_ORDERS_READONLY_NOTE =
  '취소·정정은 거래소 앱에서 해주세요 — 이 목록은 조회만 합니다.'
