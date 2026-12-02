// 폰 「주문」 정정/취소 탭의 미체결 표 (2026-09-05, 조각 ㋿¹⁹⁵′ᵃ)
//
// ★왜 이 파일이 생겼나★ 이 표는 **조회를 한 적이 없는데** 「미체결 주문이 없습니다」
// 라고 단정했다(`app/order.tsx:268` 하드코딩, 이 화면에 미체결을 조회하는 코드가 0줄).
// 재 보지 않은 것을 측정 결과처럼 말하는 자리다(§178). 게다가 이 화면은 바로 위에서
// 실주문을 낸다 — 낸 주문이 살아 있는지 확인할 방법이 폰에 없다는 뜻이고,
// 고객은 「없습니다」를 읽고 같은 주문을 한 번 더 낸다.
//
// ★엔드포인트는 이미 있다★ 그래서 '아직 제공하지 않습니다' 로 가르지 않고 진짜로 잰다:
//   `alpha-backend/app/api/routes/account.py:269` `GET /api/account/pending`
//   → `List[PendingOrder]`(`app/schemas/schemas.py:100`) — `order_number` `stock_code`
//     `stock_name` `order_type` `order_price` `order_quantity` `executed_quantity`
//     `status` `created_at`. 백엔드는 `Order.status == "PENDING"` 만 골라 준다.
//   폰 클라이언트도 이미 있다 — `src/api/client.ts:263` `getPending()`.
//
// ★새 표기 규칙 0개★ 실패 사유 문장은 `quoteFailNote` 한 벌 그대로 쓴다(시세·호가·
// 계좌·알림·감사로그가 쓰는 그것). 여기서 새로 짓는 글자는 라우트 한 줄뿐이다.
//
// ★재지 않은 값을 채우지 않는다★ 서버가 안 준 칸은 `'-'` 로 남긴다. 특히 「미체결」
// 열은 `order_quantity - executed_quantity` 인데, 둘 중 하나라도 숫자가 아니면
// 빼기를 하지 않고 `'-'` 를 낸다(0 으로 치면 '다 체결됐다' 는 없는 사실이 된다).

import { quoteFailNote, type QuoteRoute } from './quoteFailNote';
// 아래 `orderTabOpenOrdersTarget` 이 쓴다 — 물어볼 자산군 목록은 이 앱에 **한 벌**뿐이다.
import {
  coinOpenOrdersAskable,
  openOrdersTitle,
  type CoinOpenOrdersState,
} from './coinOpenOrders';

/** 이 표가 두드리는 라우트(`src/api/client.ts:263` `getPending`). */
export const PENDING_ROUTE: QuoteRoute = { label: '미체결 주문', path: '/api/account/pending' };

/** 서버가 준 한 줄. 전부 optional 로 받는다 — 화면이 서버를 믿고 깨지면 안 된다. */
export interface RawPendingOrder {
  order_number?: unknown;
  stock_code?: unknown;
  stock_name?: unknown;
  order_type?: unknown;
  order_price?: unknown;
  order_quantity?: unknown;
  executed_quantity?: unknown;
}

/** 표에 그릴 한 줄. 전부 이미 만들어진 문자열이다 — 화면은 포맷을 다시 짜지 않는다. */
export interface PendingRow {
  /** `key` 로 쓸 값. 주문번호가 없으면 순번으로 대신한다(그래도 표는 그려야 한다). */
  key: string;
  /** 주문번호 원문 — [취소]·[정정] 이 배선될 때 이 값이 필요하다. 없으면 null. */
  orderNumber: string | null;
  /** 구분 — 매수/매도. 서버 말을 못 읽으면 받은 말을 그대로 낸다. */
  side: string;
  /** 종목명. 이름이 없으면 종목코드로, 그것도 없으면 `'-'`. */
  name: string;
  /** 미체결 수량 = 주문량 - 체결량. 못 재면 `'-'`. */
  unfilled: string;
  /** 주문가. 시장가라 값이 없을 수 있다 — 그때는 `'시장가'` 가 아니라 `'-'` 다. */
  price: string;
  /** 주문량. */
  quantity: string;
  /** 주문가 원값. [정정] 이 '무엇이 바뀌는지' 를 재려면 포맷 전 숫자가 필요하다. 못 읽으면 null. */
  priceValue: number | null;
  /** 주문량 원값. 못 읽으면 null. */
  quantityValue: number | null;
  /** 미체결 수량 원값(주문량 - 체결량). 못 재면 null — [전량] 이 이 값으로 말을 만든다. */
  unfilledValue: number | null;
  /** 체결량 원값. 못 읽으면 null — 0 으로 치지 않는다('하나도 안 붙었다'는 없는 사실이 된다). */
  executedValue: number | null;
}

function text(v: unknown): string | null {
  if (typeof v === 'string') {
    const t = v.trim();
    return t || null;
  }
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return null;
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/** 천 단위 구분. 소수는 서버가 준 자리 그대로 둔다(반올림해서 다른 값을 만들지 않는다). */
export function pendingNumberText(v: unknown): string {
  const n = num(v);
  if (n === null) return '-';
  return n.toLocaleString('ko-KR');
}
const money = pendingNumberText;

// 백엔드 `order_type` 은 자리마다 어휘가 갈린다(`buy`/`sell` · `매수`/`매도` ·
// `BUY`/`SELL`). 아는 것만 우리 말로 옮기고, 모르는 말은 **그대로 낸다** —
// 임의로 '매수' 라고 단정하면 반대 방향 주문을 잘못 읽힌다.
const SIDE_WORD: Record<string, string> = {
  buy: '매수',
  sell: '매도',
  매수: '매수',
  매도: '매도',
};

function sideWord(v: unknown): string {
  const t = text(v);
  if (t === null) return '-';
  return SIDE_WORD[t.toLowerCase()] ?? SIDE_WORD[t] ?? t;
}

/** 서버 응답을 표 줄로 옮긴다. 배열이 아니면 빈 배열 — 지어내지 않는다. */
export function pendingRows(raw: unknown): PendingRow[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((r, i) => {
    const o = (r ?? {}) as RawPendingOrder;
    const orderNumber = text(o.order_number);
    const ordered = num(o.order_quantity);
    const executed = num(o.executed_quantity);
    // 주문량은 있는데 체결량 칸이 아예 없는 응답이면 '아직 하나도 안 붙었다' 가
    // 아니라 '모른다' 다. 빼기를 하지 않는다.
    const unfilled = ordered !== null && executed !== null ? ordered - executed : null;
    return {
      key: orderNumber ?? `row-${i}`,
      orderNumber,
      side: sideWord(o.order_type),
      name: text(o.stock_name) ?? text(o.stock_code) ?? '-',
      unfilled: unfilled === null ? '-' : unfilled.toLocaleString('ko-KR'),
      price: money(o.order_price),
      quantity: money(o.order_quantity),
      priceValue: num(o.order_price),
      quantityValue: ordered,
      unfilledValue: unfilled,
      executedValue: executed,
    };
  });
}

/** 표가 지금 무엇을 말해야 하는지. 네 갈래를 섞지 않는다. */
export type PendingListState =
  | { kind: 'loading'; note: string }
  | { kind: 'rows'; rows: PendingRow[] }
  /**
   * `queried` — **조회에 성공해서 0건**이면 `true`, 아직 조회한 적이 없으면 `false`.
   * ★문구로 갈래를 판정하지 않는다★ 종전에는 `note === PENDING_EMPTY_NOTE` 로 둘을
   * 갈랐다. 그러면 문구를 한 글자만 고쳐도 [취소]·[정정] 의 판정이 조용히 뒤집힌다.
   */
  | { kind: 'empty'; note: string; queried: boolean }
  | { kind: 'failed'; note: string };

export interface PendingListInput {
  /** 조회가 도는 중인가. */
  loading: boolean;
  /** 조회에 성공한 적이 있는가(그때만 '없다' 고 말할 수 있다). */
  loaded: boolean;
  /** 마지막 조회가 던진 것. 없으면 null. */
  error: unknown;
  /** 마지막으로 받은 응답. */
  raw: unknown;
  /**
   * 아래 「증권사·거래소 미체결 주문」 칸의 상태(조각 ᶜᵖⁿ-b⁶ᵃ¹ · ᶜᵖⁿ-b⁶ᵃ¹ˣ).
   * `pendingScopePanelFor` 로 만든다. 가리킬 수 없으면 넣지 않는다 — 그때는 범위
   * 고지의 뒷문장이 종전 그대로 「증권사·거래소 앱에서 확인해 주세요」다.
   *
   * ★갈래(`kind`·`queried`)는 이 값으로 0줄도 바뀌지 않는다★ 바뀌는 것은 `note` 의
   * **뒷문장 한 줄**뿐이다. [취소]·[정정]·[전량] 은 문구가 아니라 갈래를 본다(㋿¹⁹⁵ᵈ).
   */
  openOrdersPanel?: PendingScopePanel | null;
}

/** 아직 재는 중 — '없다' 고 말하지 않는다. */
export const PENDING_LOADING_NOTE = '미체결 주문을 불러오는 중입니다…';

/**
 * 진짜로 0건일 때만 쓰는 말. 종전 문구(`미체결 주문이 없습니다.`)를 **글자 그대로**
 * 남긴다 — 틀렸던 것은 문구가 아니라 **재지 않고 말한 것**이다.
 */
export const PENDING_EMPTY_NOTE = '미체결 주문이 없습니다.';

/**
 * ★이 표가 **재 본 범위**를 말한다 — 조회해서 0건일 때만 붙는다(조각 ㋿¹⁹⁵ᵈ)★
 *
 * 「미체결 주문이 없습니다」는 **이 장부에 대해서만** 참이다. 항목이 「먼저 재라」고
 * 한 것을 소스로 셌고(추측 0건), 결과는 이랬다:
 *   · `Order` 행에 `status="PENDING"` 을 넣는 곳은 **한 곳뿐** —
 *     `alpha-backend/app/api/routes/order.py:55`(`:65`), 라우트는 `/api/order/buy`·`/sell`.
 *   · 폰은 그 둘을 **한 번도 부르지 않는다** — `src/api/client.ts:302` `buyOrder` ·
 *     `:305` `sellOrder` 는 호출부가 0곳이다.
 *   · 폰이 실제로 쓰는 주문 전송은 `placeInstanceOrder`(`app/order.tsx:253` ·
 *     `app/mock-trading.tsx:268`) → `/api/instances/{id}/order` 이고, 그 라우트
 *     (`routes/instances.py`)에는 `Order(` 가 **0곳**이다. 브로커 어댑터를 직접 부른다.
 * 즉 **고객이 이 앱에서 낸 주문은 하나도 이 장부에 없다.** 그런데 화면은 없다고
 * 단정했고, 고객은 방금 낸 주문이 안 보이니 **한 번 더 낸다**(실자금 이중주문).
 *
 * ★장부 설계는 이 파일이 정하지 않는다★ 어댑터 주문을 `Order` 로도 적을 것인지,
 * 아니면 이 표가 어댑터 미체결을 물을 것인지는 백엔드 설계 판단이다. 여기서는
 * **재 본 범위를 정직하게 말하는 것만** 한다(§178).
 */
// ★고객 화면에 API 경로를 적지 않는다★ 위 `executedScope` 와 같은 이유다.
const PENDING_SCOPE_BODY =
  `이 표는 「${PENDING_ROUTE.label}」 장부만 조회합니다. ` +
  '이 앱에서 낸 주문은 증권사·거래소로 바로 나가며 이 장부에는 적히지 않으므로, ' +
  '여기 없다고 해서 그 주문이 없는 것은 아닙니다.';

/**
 * 못 본 주문을 «이 앱 안에서» 볼 곳이 없을 때의 뒷문장. 종전 문장 **글자 그대로**다.
 * 계좌 「수익현황」 탭의 미체결 표에는 아래 칸이 없으므로 그쪽은 항상 이것이다.
 */
export const PENDING_SCOPE_TAIL_OFFSITE = '증권사·거래소 앱에서 확인해 주세요.';

/**
 * ★바로 아래 칸이 그 주문을 이미 보여 주는 때의 뒷문장(조각 ᶜᵖⁿ-b⁶ᵃ¹)★
 *
 * 칸 제목을 **받아서** 적는다 — 자산군마다 「거래소 미체결 주문」·「증권사 미체결 주문」
 * 으로 갈리므로(`coinOpenOrders.openOrdersTitle`), 여기서 이름을 다시 지으면 화면에
 * 서 있는 제목과 다른 것을 가리키게 된다.
 */
export function pendingScopeOnsiteTail(panelTitle: string): string {
  return `아래 「${panelTitle}」 칸에서 확인하세요.`;
}

/**
 * ★칸은 섰는데 «아직 답이 안 왔을 때» 의 뒷문장(조각 ᶜᵖⁿ-b⁶ᵃ¹ˣ)★
 *
 * 종전에는 이 순간에도 「증권사·거래소 앱에서 확인해 주세요」가 섰다. 거짓말은
 * 아니지만(그 순간엔 정말 가리킬 목록이 없다), **바로 그 답을 지금 받아 오는 중에**
 * 고객을 앱 밖으로 내보내는 말이다 — 읽고 나간 고객은 증권사 앱에서 대조하다가
 * 같은 지정가를 한 번 더 건다(실자금 이중주문). 그리고 답이 오면 문장이 한 번
 * 바뀌어 깜빡인다.
 *
 * ★그래도 «있다»고는 안 한다(§178)★ 조회 중이라는 사실만 말한다. 목록이 서면
 * `pendingScopeOnsiteTail` 로, 못 물어본 회면 `PENDING_SCOPE_TAIL_OFFSITE` 로 간다.
 */
export function pendingScopeAskingTail(panelTitle: string): string {
  return `아래 「${panelTitle}」 칸에서 지금 조회하고 있습니다.`;
}

/**
 * 아래 「…미체결 주문」 칸이 위 표의 범위 고지에서 **가리킬 수 있는 상태**.
 *
 * ★제목 한 값으로 뭉치지 않는다★ 종전에는 `string | null` 하나였고, 그래서
 * 「칸이 없다」와 「칸은 섰는데 아직 답이 없다」가 **같은 null** 이었다 — 둘은
 * 고객에게 할 말이 다르다(전자는 바깥 앱, 후자는 기다리기).
 */
export type PendingScopePanel =
  | { kind: 'ready'; title: string }    // 받은 목록이 서 있다 — 그 칸을 가리킨다
  | { kind: 'asking'; title: string };  // 칸은 섰는데 답을 기다린다 — 기다리라고 말한다

/**
 * 아래 칸의 상태(`coinOpenOrdersState` 한 벌)를 범위 고지가 쓸 값으로 옮긴다.
 *
 * ★제목을 여기서 짓지 않는다★ 화면이 실제로 그리는 제목과 **같은 함수**
 * (`openOrdersTitle`)로 만든다 — 두 곳이 갈라지면 고지가 화면에 없는 칸을 가리킨다.
 *
 * @param panel 칸이 아예 없으면(물어볼 계좌가 아니면) `null`.
 * @returns `unknown`(모의 계좌·키 없음·키움 OCX 브리지·조회 실패)은 `null` 이다 —
 *          그 칸에 서 있는 것은 «사유 문장» 이라 가리키면 고객을 빈손으로 보낸다.
 */
export function pendingScopePanelFor(
  panel: CoinOpenOrdersState | null | undefined,
  assetClass: string | null | undefined,
): PendingScopePanel | null {
  if (!panel) return null;
  if (panel.kind === 'list') return { kind: 'ready', title: openOrdersTitle(assetClass) };
  if (panel.kind === 'loading') return { kind: 'asking', title: openOrdersTitle(assetClass) };
  return null;
}

/**
 * 범위 고지 한 벌. 앞부분은 늘 같고 **뒷문장만** 갈린다.
 *
 * @param panel 아래 미체결 칸의 상태. 가리킬 수 없으면 `null`.
 *
 * ★칸이 서 있다고 무조건 «있다»고 하지 않는다(§178)★ 못 물어본 회(모의 계좌·키 없음·
 * 키움 OCX 브리지·조회 실패)에도 칸 자체는 서지만 거기 있는 것은 **사유 문장**이다.
 * 그때 「아래 칸에서 확인하세요」라고 하면 고객을 빈손으로 보내는 것이고, 진짜로
 * 확인할 수 있는 곳(증권사·거래소 앱)을 가리키지 못한다.
 */
export function pendingScopeText(panel: PendingScopePanel | null | undefined): string {
  const title = typeof panel?.title === 'string' ? panel.title.trim() : '';
  const tail =
    title === ''
      ? PENDING_SCOPE_TAIL_OFFSITE
      : panel?.kind === 'asking'
        ? pendingScopeAskingTail(title)
        : pendingScopeOnsiteTail(title);
  return `${PENDING_SCOPE_BODY} ${tail}`;
}

/**
 * ★[취소]·[정정] 이 «목록 기준» 으로 막을 때 뒤에 붙는 한 줄(조각 ᶜᵖⁿ-b⁶ᵃ³ˣ¹)★
 *
 * 범위 고지(`pendingScopeText`)는 표 **아래** 한 번 서고, 버튼이 막을 때 뜨는 말은
 * 그것과 별개다. 그래서 여태 이런 화면이 나왔다 — 아래 칸에 증권사에 걸린 내 주문이
 * 줄로 서 있는데, [취소] 를 누르면 「조회된 미체결 주문이 없습니다. 취소할 주문이
 * 없습니다」 가 뜬다. 그 말은 **이 장부 기준으로만** 참이고, 고객은 방금 눈으로 본
 * 줄을 두고 「없다」 는 말을 읽는다(§178). 읽고 나면 할 수 있는 일이 남지 않는다.
 *
 * ★«여기서 취소된다» 고는 하지 않는다★ 아래 칸은 조회 전용이다
 * (`GET /api/instances/{id}/open-orders` — 취소 경로가 없다). 그러니 가리키는 곳은
 * 둘이다: 그 주문이 **보이는** 곳(아래 칸)과 실제로 **취소·정정할 수 있는** 곳
 * (증권사·거래소 앱). 하나만 말하면 고객이 갇힌다.
 *
 * ★칸이 서 있다고 무조건 가리키지 않는다★ 판정은 `pendingScopeText` 와 **같은 값**
 * (`PendingScopePanel`)을 본다 — 못 물어본 회(모의 계좌·키 없음·키움 OCX 브리지·
 * 조회 실패)는 `null` 이라 이 줄이 아예 안 붙고 종전 문장 그대로다.
 *
 * @returns 붙일 말이 없으면 `null`(종전 문장을 한 글자도 바꾸지 않는다).
 */
export function pendingActionScopeTail(
  panel: PendingScopePanel | null | undefined,
): string | null {
  const title = typeof panel?.title === 'string' ? panel.title.trim() : '';
  if (title === '') return null;
  if (panel?.kind === 'asking') {
    return `아래 「${title}」 칸이 지금 조회하고 있습니다. 그 답을 보고 다시 확인하세요.`;
  }
  return (
    `이 앱에서 낸 주문은 이 장부에 적히지 않습니다 — 아래 「${title}」 칸에서 확인하시고, ` +
    '취소·정정은 증권사·거래소 앱에서 해 주세요.'
  );
}

/**
 * 막는 말 뒤에 위 한 줄을 붙인다. 붙일 것이 없으면 **받은 말 그대로** 돌려준다.
 * [취소]·[정정] 두 곳이 같은 함수를 쓴다 — 갈라지면 한 버튼은 가리키고 다른 버튼은
 * 안 가리키는 화면이 된다.
 */
export function withPendingActionScope(
  note: string,
  panel: PendingScopePanel | null | undefined,
): string {
  const tail = pendingActionScopeTail(panel);
  return tail === null ? note : `${note}
${tail}`;
}

/** 아래 칸을 가리킬 수 없을 때의 범위 고지. 종전 `PENDING_SCOPE_NOTE` 와 같은 값이다. */
export const PENDING_SCOPE_NOTE = pendingScopeText(null);

/** 조회 전 — 화면이 아직 아무것도 두드리지 않았다. */
export const PENDING_IDLE_NOTE = '미체결 주문을 아직 조회하지 않았습니다.';

export function pendingListState(input: PendingListInput): PendingListState {
  // 실패가 최우선이다. 이전에 한 번 성공했더라도 지금 실패했으면 화면에 있는 표는
  // 낡은 것이고, 고객은 그 사실을 알아야 한다.
  if (input.error != null) {
    return {
      kind: 'failed',
      // 사유는 `quoteFailNote` 한 벌 그대로. 새로 짓는 것은 뒷문장뿐이고,
      // 그 뒷문장은 갈래와 무관하게 늘 참인 §178 약속이다.
      note: `${quoteFailNote(PENDING_ROUTE, input.error)}\n미체결 주문이 없다고 단정하지 않습니다.`,
    };
  }
  if (input.loading) return { kind: 'loading', note: PENDING_LOADING_NOTE };
  if (!input.loaded) return { kind: 'empty', note: PENDING_IDLE_NOTE, queried: false };
  const rows = pendingRows(input.raw);
  if (rows.length === 0) {
    // 잰 것은 '이 장부에 0건' 이지 '주문이 없다' 가 아니다 — 범위를 함께 말한다.
    return {
      kind: 'empty',
      note: `${PENDING_EMPTY_NOTE}
${pendingScopeText(input.openOrdersPanel)}`,
      queried: true,
    };
  }
  return { kind: 'rows', rows };
}

/**
 * 조회에 **성공한** 목록에서만 줄을 찾는다. [취소]·[정정] 이 같은 규칙을 써야 하므로
 * 여기 한 벌만 둔다 — 두 버튼이 같은 주문번호를 다르게 판정하면 안 된다.
 *
 * - `PendingRow` : 그 줄을 찾았다.
 * - `null`       : **재 봤는데** 목록에 없다.
 * - `undefined`  : 아직 못 쟀다(조회 전·조회 중·조회 실패). 이것으로 막지 않는다(§178).
 */
/**
 * **조회에 성공했는데 0건**인가. [취소]·[정정]·[전량] 이 「~할 주문이 없다」 고 말해도
 * 되는 순간은 이것뿐이다.
 *
 * ★한 벌로 둔다★ 세 판정이 각자 `note === PENDING_EMPTY_NOTE` 로 대조하고 있었다.
 * 그래서 문구에 한 줄(재 본 장부의 범위)을 더하자 **셋이 동시에 조용히 뒤집혔다** —
 * '재 봤는데 없다' 가 '아직 못 쟀다' 가 되어, 0건인데도 「번호를 입력하세요」 라고
 * 엉뚱한 말을 했다. 문구는 바뀔 수 있고 갈래는 바뀌면 안 된다.
 */
export function pendingQueriedEmpty(list: PendingListState): boolean {
  return list.kind === 'empty' && list.queried;
}

// ── 줄이 **있을 때도** 범위를 말한다 (2026-09-05, 조각 ㋿¹⁹⁵ᵈ¹) ──────────────
//
// ★앞 회차(㋿¹⁹⁵ᵈ)가 일부러 남긴 자리다★ 위 `pendingListState` 는 **0건일 때만**
// `PENDING_SCOPE_NOTE` 를 `note` 에 붙인다. 그런데 이 장부에 미체결 3건이 있어 표가
// 채워져도, **이 앱에서 낸 주문은 여전히 그중에 없다** — 0건일 때와 똑같은 오해가
// 남고, 표가 차 있으면 오히려 '다 보고 있다' 로 읽혀 더 나쁘다. 그 상태에서 방금 낸
// 주문을 못 찾으면 고객은 한 번 더 낸다(실자금 이중주문).
//
// ★어디에 놓을지는 이 앱이 이미 정해 두었다 — 새로 정하지 않았다★
// 같은 성격의 범위 고지가 계좌 「수익현황」 탭에 이미 있고, 그 자리는 **표 위 카드
// 아래·늘 보임**이다(`app/(tabs)/account.tsx:437` `shouldShowRealizedScopeNote(profit.s,
// profit.d.length > 0)` → `styles.scopeNote`). 판정 규칙도 그 파일 것(`realizedScope.ts:40`
// `state === 'ready' && hasNumber`)을 그대로 베낀다. 접거나 새 위젯을 만들지 않는다 —
// 눈으로 못 보는 회차가 픽셀을 새로 짓지 않기 위해서다.
//
// ★`note` 를 늘리지 않고 **따로** 뺀 이유★ ㋿¹⁹⁵ᵈ 가 `note` 에 한 줄을 더했다가
// `note === PENDING_EMPTY_NOTE` 로 갈래를 판정하던 네 곳을 동시에 뒤집었다. 같은 자리를
// 다시 만들지 않는다 — 줄이 있을 때의 고지는 `note` 와 아예 다른 값으로 낸다.

/**
 * 범위 고지를 붙여야 하는가.
 *
 * @param queried 조회에 **성공**했는가(로딩 중·실패·조회 전은 `false`).
 * @param hasRows 그려진 줄이 있는가.
 *
 * ★재 본 적 없는 것에 범위를 말하지 않는다(§178)★ 못 불러왔는데 「이 표는 …
 * 장부만 조회합니다」라고 하면, 고객은 **조회는 됐다**고 읽는다.
 * ★0건은 여기서 `false` 다★ 그 갈래는 `pendingListState` 의 `note` 가 이미
 * 같은 문장을 담고 있다. 여기서 또 내면 같은 말이 두 번 뜬다.
 */
export function shouldShowPendingScopeNote(queried: boolean, hasRows: boolean): boolean {
  return queried === true && hasRows === true;
}

/**
 * `PendingListState` 를 쓰는 화면(정정/취소 탭)용. 위 규칙 **한 벌**을 그대로 쓴다 —
 * 두 화면이 서로 다른 순간에 범위를 말하면 안 된다.
 *
 * 붙일 문장을 돌려주고, 붙이지 않을 때는 `null`. 문장은 0건일 때와 **글자 그대로 같다**
 * (같은 사실을 두 벌의 말로 만들지 않는다).
 */
export function pendingScopeNote(
  list: PendingListState,
  /** 아래 미체결 칸의 상태. 0건 갈래의 `note` 에 넘기는 `PendingListInput.openOrdersPanel`
   *  과 **같은 값**이어야 한다 — 한 화면에서 줄이 있을 때와 0건일 때가 서로 다른 곳을
   *  가리키면 안 된다. */
  openOrdersPanel?: PendingScopePanel | null,
): string | null {
  const hasRows = list.kind === 'rows' && list.rows.length > 0;
  return shouldShowPendingScopeNote(list.kind === 'rows', hasRows)
    ? pendingScopeText(openOrdersPanel)
    : null;
}

export function pendingRowFor(
  list: PendingListState,
  orderNumber: string,
): PendingRow | null | undefined {
  if (list.kind === 'rows') {
    return list.rows.find((r) => r.orderNumber === orderNumber) ?? null;
  }
  // 조회해서 0건인 경우도 '성공한 조회' 다 — 그때는 **이 장부에** 없는 것이 사실이다.
  // ★문구가 아니라 `queried` 로 가른다★ 종전에는 문구를 대조해서, 문구를 고치는 순간
  // 판정이 조용히 뒤집혔다. 서버가 어차피 404 로 되돌려 주므로 막는 이유는 '엉뚱한
  // 주문을 두드리지 않기' 하나뿐이고, 그 판정은 문구와 무관해야 한다.
  if (pendingQueriedEmpty(list)) return null;
  return undefined;
}

// ── 이 앱에서 낸 주문을 «이 화면에서» 보여 준다 (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ) ──────
//
// ★위 `PENDING_SCOPE_NOTE` 가 말만 하던 자리다★ 그 문장은 「이 앱에서 낸 주문은
// 이 장부에 적히지 않는다」고 정직하게 밝히고 고객을 **증권사·거래소 앱으로 내보냈다.**
// 그런데 서버에는 그 주문을 물어볼 문이 이미 있다 —
// `GET /api/instances/{id}/open-orders`(`routes/instances.py:1302` · READ-ONLY).
// PC 코인 주문 패널과 폰 「인스턴스」 탭 카드는 그것을 쓰는데(`coinOpenOrders.ts` 한 벌),
// 폰 주문 화면의 미체결 표만 **죽은 `Order` 장부**를 봤다.
//
// ★이 조각이 «안» 하는 것★ 위 표의 [취소]·[정정]·[전량] 은 한 글자도 안 바뀐다.
// 그 셋은 `order_number` 로 도는 `Order` 장부 규약이고, 어댑터 미체결 줄에는 그 번호가
// 없다(있어도 취소 경로가 없다 — 서버 라우트가 READ-ONLY 다). 새 칸은 **조회만** 한다.
// 그 사실을 칸 꼬리에 `openOrdersReadonlyNote` 한 벌로 적는다.

/**
 * 정정/취소 탭이 「증권사·거래소 미체결」 칸을 물어볼 인스턴스. 물을 곳이 없으면 `null`
 * 이고, 그때 화면은 **0픽셀**이다(빈 칸을 그려 「없다」로 읽히게 두지 않는다 — §178).
 *
 * @param tab        지금 열린 탭(`'buy' | 'sell' | 'modify'`). 안 보이는 탭은 안 두드린다.
 * @param instanceId 활성 계좌. 고른 적이 없으면 `null`.
 * @param assetClass 그 계좌 자산군. 물어볼 수 있는 자산군인지는 `coinOpenOrdersAskable`
 *                   한 벌이 정한다(백엔드 `SUPPORTED_ASSET_CLASSES` 와 같은 목록).
 */
export function orderTabOpenOrdersTarget(
  tab: string,
  instanceId: number | null | undefined,
  assetClass: string | null | undefined,
): number | null {
  if (tab !== 'modify') return null;
  if (typeof instanceId !== 'number' || !Number.isFinite(instanceId)) return null;
  if (!coinOpenOrdersAskable(assetClass)) return null;
  return instanceId;
}
