/**
 * coinOpenOrders(폰) — 「거래소에 걸려 있는 내 주문」 칸의 판정·문구 (순수)
 *
 * ★왜 폰에도 생겼나(조각 ᵒᵐᶜ-b¹ᵇ³)★ PC 는 `cb6b1d5a4` 로 주문 패널 안에서 이것을
 *   본다. 폰에는 **그 칸이 0곳**이었다. 그런데 폰의 「미체결」 표(`app/order.tsx`)는
 *   국내주식 장부만 보고, 인스턴스 주문(`POST /api/instances/{id}/order`)은 DB
 *   `Order` 표에 행을 남기지 않는다 — 즉 코인 주문은 폰 어디에서도 **구조적으로**
 *   안 보였다. 폰만 쓰는 고객은 업비트·빗썸 앱을 따로 열어 대조하는 수밖에 없었다.
 *
 * ★문구는 PC 와 «같은 한 벌»이다★ `alpha-desktop/src/lib/coinOpenOrders.ts` 와 글자가
 *   같다. 같은 사실을 두 화면이 다르게 말하면 고객은 둘 중 하나를 의심한다.
 *
 * ★이 파일이 «안» 하는 일★ 취소·정정 버튼을 만들지 않는다. 읽기 전용이다
 *   (되돌리는 곳은 여전히 거래소 앱이고, 접수 문구가 그렇게 말한다).
 *
 * ★사유를 꺼내는 일은 한 벌에 맡긴다(2026-09-19 조각 ᵝ¹ᵅ¹ᵃ¹)★
 *   `error: …` 는 `serverErrorSaid` 가 걷어낸다 — PC 와 같은 파일 이름·같은 행동이다.
 */
import { serverErrorSaid } from './serverErrorReason';
import { apiErrorText } from './apiErrorText';

/** 서버가 준 한 줄 — `api/client.InstanceOpenOrder` 와 같은 모양(의존 없음). */
export interface CoinOpenOrderRow {
  order_id: string;
  symbol: string;
  side: string;
  order_type: string;
  price: number;
  quantity: number;
  remaining_quantity: number;
  created_at: string;
  state: string;
}

/**
 * ★PC 와 한 갈래 다르다★ PC 판(`alpha-desktop/src/lib/coinOpenOrders.ts`)에는
 * `idle`(물어볼 자산군이 아니다)이 있다. 폰은 그 갈래를 `coinOpenOrdersAskable` 로
 * **그리기 전에** 가르므로 이 형에 담지 않는다 — 닿지 않는 갈래를 형에 남겨 두면
 * 화면이 그 자리에 무엇을 그릴지 매번 정해야 한다.
 */
export type CoinOpenOrdersState =
  | { kind: 'loading' }
  | { kind: 'list'; rows: CoinOpenOrderRow[] }   // 물어봤다(빈 목록도 사실이다)
  | { kind: 'unknown'; note: string };           // 못 물어봤다 — 사유를 적는다

/**
 * 이 칸을 물어볼 계좌인가. ★백엔드 `SUPPORTED_ASSET_CLASSES` 와 같은 목록★
 * (`app/services/instance_open_orders.py`). 여기 없는 자산군도 서버는 400 이 아니라
 * `unsupported_asset_class` 로 답하지만, 물어볼 필요가 없는 곳을 매번 두드리지 않는다.
 */
const ASKABLE_ASSET_CLASSES = new Set(['crypto', 'spot', 'futures', 'us_stock', 'stock']);
// ★`futures` 는 2026-09-17 에 들어왔다(조각 ᵒᵐᶜ-b¹ᵇ²)★ 그 전에는 `CCXTAdapter` 에
// 미체결 조회가 없어 서버가 `unsupported_asset_class` 로 답했다. 이제 어댑터에
// `get_orders` 가 있으므로 탭비트·바이비트·바이낸스·OKX 선물 계좌도 이 칸을 채운다.
// ★`us_stock` 도 같은 날 들어왔다(조각 ᵒᵐᶜ-b¹ᵇ²ᵇ)★ `KisOverseasBroker.get_open_orders`
// (KIS `inquire-ccnl` · 미체결만)가 나서 한국투자 해외주식 계좌가 이 칸을 채운다.
// 미국장은 한국 새벽(23:30~06:00 KST)이라 지정가를 걸어 두고 자는 고객이 많다 —
// 아침에 「걸려 있나」를 보려면 이 칸 말고는 증권사 앱을 따로 여는 수밖에 없었다.
// ★`stock`(국내주식) 도 같은 날 들어왔다(조각 ᵒᵐᶜ-b¹ᵇ²ᶜ)★ `HantuBroker.get_open_orders`
// (KIS `inquire-daily-ccld` · `CCLD_DVSN=02`)가 나서 한국투자 국내주식 계좌가 이 칸을
// 채운다. 폰의 「미체결」 표(`app/order.tsx`)는 DB `Order` 표를 읽는데 인스턴스 주문은
// 그 표에 행을 남기지 않는다 — 즉 폰만 쓰는 국내주식 고객은 자기 지정가가 걸려 있는지를
// 이 제품 안에서 볼 곳이 **0곳**이었다.
// ★키움 OCX 브리지 계좌는 서버가 `adapter_no_open_orders` 로 답한다★ 「걸린 주문이
// 없다」가 아니라 「여기서는 못 본다」다 — 화면이 그 둘을 뭉치지 않는다.

/**
 * 이 자산군의 주문이 «걸려 있는 곳» — 문구가 고객을 엉뚱한 앱으로 보내지 않게.
 * 코인은 거래소 앱, 해외주식은 증권사(한국투자) 앱에서 취소·정정한다.
 */
export function openOrdersVenueLabel(assetClass: string | null | undefined): string {
  const ac = (assetClass ?? '').trim().toLowerCase();
  // 국내주식(`stock`)·해외주식(`us_stock`) 주문은 거래소가 아니라 «증권사» 에 걸려 있다.
  // ★빈 값은 여기서 «거래소» 로 둔다★ 서버는 빈 자산군을 `stock` 으로 읽지만
  // (`ac = inst.asset_class or "stock"`), 이 라벨은 코인 화면도 함께 쓰는 한 벌이라
  // 자산군을 못 받은 회에 「증권사」라고 단정하면 코인 고객을 엉뚱한 앱으로 보낸다.
  return ac === 'us_stock' || ac === 'stock' ? '증권사' : '거래소';
}

/** 칸 제목 — 자산군에 맞는 곳 이름을 쓴다. */
export function openOrdersTitle(assetClass: string | null | undefined): string {
  return `${openOrdersVenueLabel(assetClass)} 미체결 주문`;
}

/** 걸린 주문이 하나도 없을 때의 한 줄. 「없다」는 **물어본 뒤에만** 쓴다. */
export function openOrdersEmptyText(assetClass: string | null | undefined): string {
  return `${openOrdersVenueLabel(assetClass)}에 걸려 있는 미체결 주문이 없습니다.`;
}

/** 읽기 전용임을 밝히는 꼬리말 — 접수 문구와 같은 말을 한다. */
export function openOrdersReadonlyNote(assetClass: string | null | undefined): string {
  return `취소·정정은 ${openOrdersVenueLabel(assetClass)} 앱에서 해주세요 — 이 목록은 조회만 합니다.`;
}

/**
 * 「이 카드에 이 칸을 그릴 것인가」 — 화면이 요일·자산군을 다시 따지지 않게 한 벌로 낸다.
 * ★모르면 안 그린다(§178)★ 자산군이 비어 있으면 국내주식으로 취급되는 계좌라
 * (`ac = inst.asset_class or "stock"`) 여기서 물을 것이 없다.
 */
export function coinOpenOrdersAskable(assetClass: string | null | undefined): boolean {
  const ac = (assetClass ?? '').trim().toLowerCase();
  return ASKABLE_ASSET_CLASSES.has(ac);
}

/** 서버 `reason` → 고객이 읽을 한 문장. 모르는 사유는 그대로 옮긴다(지어내지 않는다). */
export function openOrdersReasonNote(
  reason: string | null | undefined,
  assetClass?: string | null,
): string {
  const r = (reason ?? '').trim();
  // ★고객을 엉뚱한 앱으로 보내지 않는다★ 해외주식 주문은 거래소가 아니라 증권사에
  //   걸려 있다. 자산군을 안 주면 종전 그대로 「거래소」다(코인 화면은 한 글자도
  //   안 바뀐다).
  const venue = openOrdersVenueLabel(assetClass);
  if (!r) return '미체결 주문을 확인하지 못했습니다.';
  if (r === 'unsupported_asset_class') {
    return '이 자산군의 미체결 주문은 아직 여기서 확인할 수 없습니다 — 거래소·증권사 앱에서 보세요.';
  }
  if (r === 'no_keys') {
    return `${venue} API 키가 연결되어 있지 않아 미체결 주문을 확인하지 못했습니다.`;
  }
  if (r === 'no_adapter') {
    return `${venue}에 연결하지 못해 미체결 주문을 확인하지 못했습니다.`;
  }
  if (r === 'mock_adapter') {
    return '모의 계좌라 거래소에 걸린 주문이 없습니다 — 이 칸은 실계좌에서만 값을 보여 줍니다.';
  }
  if (r === 'adapter_no_open_orders') {
    return `이 ${venue} 연결에는 미체결 조회가 없어 확인하지 못했습니다 — ${venue} 앱에서 보세요.`;
  }
  if (r.startsWith('error:')) {
    // ★거래소가 말한 사유를 그대로 옮긴다★ 서버는 `error: <예외이름>[: <원문>]` 로
    //   보낸다. 종전에는 그 전부를 괄호에 넣어 「(RuntimeError)」 라고만 적었다 —
    //   고객은 **왜** 실패했는지(키 만료·IP 미등록·호출 제한) 알 수 없었고, 걸린
    //   주문을 못 본 채 같은 주문을 한 번 더 냈다. 원문이 없는 회는 종전 그대로다.
    //
    // ★꺼내는 일은 한 벌에 맡긴다(2026-09-19 조각 ᵝ¹ᵅ¹ᵃ¹)★ 종전에는 이 자리가
    //   `slice(6)`·`indexOf(':')` 를 손수 적은 **제 사본**이었고, 원문이 없는 회의
    //   행동만 `connectCheck` 와 달랐다 — 이쪽만 `(TimeoutError)` 를 남겼다.
    //   예외 이름은 고객에게 뜻이 없어 폰의 다른 자리도 PC 도 이미 버리기로 한
    //   것이라(`93976991d`) 여기도 버린다. **없는 말을 짓지 않고**(§178) 사실
    //   한 줄과 «어디서 볼지» 만 남긴다.
    const said = serverErrorSaid(r);
    if (said) {
      return `${venue} 조회가 실패해 미체결 주문을 확인하지 못했습니다 — ${said}`;
    }
    return `${venue} 조회가 실패해 미체결 주문을 확인하지 못했습니다 — 걸린 주문은 ${venue} 앱에서 확인해 주세요.`;
  }
  return `미체결 주문을 확인하지 못했습니다 (${r}).`;
}

/**
 * **던져진 예외**(네트워크 끊김·5xx·타임아웃) → 고객이 읽을 한 문장.
 *
 * ★왜 폰에도 생겼나(2026-09-19 조각 ᵝ¹ᵅ¹ᵃ¹ᵝ · 소스로 셌다)★ 폰은 이 칸의 조회 실패를
 * **한 번도 말하지 않았다.** `api/client.fetchInstanceOpenOrders` 가 `catch { return
 * null }` 로 예외를 통째로 삼켰고, 화면은 그 `null` 을 `coinOpenOrdersState(null)` 에
 * 넘겨 사유 없는 한 줄(「미체결 주문을 확인하지 못했습니다.」)만 세웠다. 즉 고객은
 * **자기 폰이 오프라인인 회**와 **서버가 거절한 회**를 같은 글자로 읽었고, 어느 쪽인지
 * 모르니 할 수 있는 일도 없었다. PC 는 같은 자리에서 이미 사유를 적는다
 * (`alpha-desktop/src/lib/coinOpenOrders.ts` — 글자까지 같은 한 벌이다).
 *
 * ★곳 이름을 안 붙인다★ 던져진 예외는 **우리 서버·고객 인터넷** 쪽 실패다. 거기에
 * 「거래소 조회가 실패해」 를 붙이면 거래소가 거절한 것처럼 읽힌다(거짓이다).
 */
export function openOrdersThrownNote(err: unknown): string {
  const reason = apiErrorText(err, '').trim();
  if (!reason) return '미체결 주문을 확인하지 못했습니다.';
  return `미체결 주문을 확인하지 못했습니다 — ${reason}`;
}

/**
 * 서버 응답 → 화면 상태. ★`[]` 와 `null` 을 뭉치지 않는다(§178)★
 * `items` 가 `null` 이면 「없다」가 아니라 「못 물어봤다」다. 뭉치면 거래소에 걸려
 * 있는 주문을 고객이 **없는 것으로** 읽고, 그대로 한 번 더 내면 실자금 이중주문이다.
 */
export function coinOpenOrdersState(
  resp: { supported?: boolean; items?: CoinOpenOrderRow[] | null;
          reason?: string | null; asset_class?: string | null } | null,
): CoinOpenOrdersState {
  if (!resp) return { kind: 'unknown', note: openOrdersReasonNote(null) };
  if (Array.isArray(resp.items)) return { kind: 'list', rows: resp.items };
  // 사유의 «곳 이름»은 서버가 실어 준 자산군으로 정한다(화면이 다시 따지지 않는다).
  return { kind: 'unknown', note: openOrdersReasonNote(resp.reason, resp.asset_class) };
}

/**
 * 「물어본 결과」 한 벌 → 화면 상태. **서버 답**과 **던져진 예외**를 한 자리에서 가른다.
 *
 * ★두 화면이 같은 판정을 두 벌로 짓지 않게 한다★ 이 칸을 그리는 폰 화면은 둘
 * (`app/(tabs)/instances.tsx` · `app/order.tsx`)이고, 둘 다 조회를 `try` 로 감싼다.
 * 그 `catch` 마다 문장을 손수 지으면 한쪽만 고쳐진 채 갈라진다(PC 가 겪은 그 실패다).
 *
 * `thrown` 이 있으면 **그것이 사실**이다 — 답을 못 받은 회이므로 서버 사유를 볼 것이
 * 없다. 없으면 종전 그대로 서버 응답을 읽는다(`null` 이면 사유 없는 한 줄).
 */
export function coinOpenOrdersStateOf(
  resp: Parameters<typeof coinOpenOrdersState>[0],
  thrown?: unknown,
): CoinOpenOrdersState {
  if (thrown !== undefined && thrown !== null) {
    return { kind: 'unknown', note: openOrdersThrownNote(thrown) };
  }
  return coinOpenOrdersState(resp);
}

/** 매수/매도 — 국내 거래소는 `bid`/`ask`, ccxt 는 `buy`/`sell`. 모르면 빈 문자열. */
export function openOrderSideLabel(side: string | null | undefined): string {
  const s = (side ?? '').trim().toLowerCase();
  if (s === 'bid' || s === 'buy') return '매수';
  if (s === 'ask' || s === 'sell') return '매도';
  return '';
}

/**
 * 수량 칸 — 「남은 수량 / 주문 수량」. 남은 수량이 주문 수량과 같으면 하나만 적는다.
 * ★부분 체결을 숨기지 않는다★ 남은 수량만 적으면 고객은 이미 체결된 몫을 못 본다.
 */
export function openOrderQtyText(row: CoinOpenOrderRow): string {
  const fmt = (n: number) =>
    Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 8 }) : '—';
  const left = Number(row.remaining_quantity);
  const all = Number(row.quantity);
  if (!Number.isFinite(all) || all <= 0) return fmt(left);
  if (!Number.isFinite(left) || left === all) return fmt(all);
  return `${fmt(left)} / ${fmt(all)}`;
}

/** 가격 칸 — 시장가는 값이 0 으로 오므로 숫자를 적지 않는다(0원 주문이 아니다). */
export function openOrderPriceText(row: CoinOpenOrderRow): string {
  const p = Number(row.price);
  if (!Number.isFinite(p) || p <= 0) return '시장가';
  return p.toLocaleString(undefined, { maximumFractionDigits: 8 });
}

/** 걸린 주문이 하나도 없을 때의 한 줄. 「없다」는 **물어본 뒤에만** 쓴다. */
export const COIN_OPEN_ORDERS_EMPTY_TEXT = '거래소에 걸려 있는 미체결 주문이 없습니다.';

/** 이 칸이 읽기 전용임을 밝히는 꼬리말 — 접수 문구와 같은 말을 한다. */
export const COIN_OPEN_ORDERS_READONLY_NOTE =
  '취소·정정은 거래소 앱에서 해주세요 — 이 목록은 조회만 합니다.';

/** 칸 제목. PC 와 같은 말이다. */
export const COIN_OPEN_ORDERS_TITLE = '거래소 미체결 주문';
