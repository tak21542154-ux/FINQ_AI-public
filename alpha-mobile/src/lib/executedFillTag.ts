/**
 * 체결 내역 한 줄이 **일부만 체결된 주문인지**를 말한다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′¹).
 *
 * ★고치기 전에 있던 것★ 직전 회차(`4f6d628c8`)가 백엔드에서 부분체결 줄을 되살렸다 —
 * 그전에는 `"부분체결"` 을 몰라 **행 자체를 버렸다.** 이제 실리는데, 폰 두 화면은
 * 응답의 `status` 를 **한 줄도 안 읽는다**:
 *  · `app/(tabs)/account.tsx:302~311` — 체결 표의 네 칸은 `order_type`·`stock_name`·
 *    `executed_quantity`·`executed_price` 뿐이다.
 *  · `app/mock-trading.tsx:533~` — 「최근 체결」 행도 같은 네 값만 찍는다.
 * 그래서 10주 주문 중 3주만 체결된 줄이 **아무 표시 없이** 전량 체결 줄들 사이에 선다.
 * 수량 칸(3주)은 참이지만 고객은 그 주문이 **다 나갔다고 읽는다** — 나머지 7주를
 * 다시 낼지 말지를 틀린 사실 위에서 정하게 된다(§178).
 *
 * ★새 어휘를 만들지 않는다★ 받는 말은 백엔드가 이미 내는 두 값 그대로다
 * (`alpha-backend/app/api/routes/account.py:73` `_BROKER_STATUS_TO_EXECUTED` →
 * `EXECUTED`·`PARTIAL`, DB `Order.status` 도 같은 두 값). broker 가 적는 한글
 * `"부분체결"`(`adapters/mock_broker.py:230`)도 함께 받는다 — 라우트를 안 거치고
 * 오는 길이 생겨도 같은 판정이 되게.
 *
 * ★★「전량」이라고 쓰지 않는다★★ 이 모듈은 **부분체결일 때만** 태그를 낸다.
 * `status` 가 없는 줄(칸을 안 싣는 구버전 서버)은 '전량 체결' 이 아니라 **모르는 것**이다.
 * 모르는 것에 '전량' 을 붙이면 지금 없는 거짓말을 새로 만드는 것이다.
 *
 * 이 모듈은 **판정만** 한다. 주문·조회·취소 호출 경로는 한 줄도 건드리지 않는다.
 */

/** 부분체결 줄에 붙는 태그. 표의 열을 늘리지 않고 「구분」 셀 안에 놓는다. */
export const PARTIAL_FILL_TAG = '부분';

/**
 * 태그가 무슨 뜻인지 표 아래에 한 줄로 말한다. 두 글자 태그만으로는 뜻이 안 통한다.
 * ★수량 칸이 무엇인지 함께 밝힌다★ 주문 수량은 응답에 **없어서**(`broker.orders` 에
 * 안 적힌다 — 조각 ㋿¹⁹⁵ᵈ¹ᵃ²′ 가 센 그대로) '3/10' 같은 표기를 만들 수 없다.
 * 없는 것을 지어내는 대신, 있는 숫자가 무엇인지를 말한다.
 */
export const PARTIAL_FILL_NOTE =
  '「부분」이 붙은 줄은 주문 수량 중 일부만 체결된 것입니다 — 수량 칸은 실제로 체결된 수량이고, 남은 수량은 이 표에 없습니다.';

/**
 * 이 줄이 부분체결인가. 받는 말은 라우트가 내는 `PARTIAL` 과 broker 가 적는 `부분체결`
 * 둘뿐이다. **사전에 없는 말·값 없음은 전부 `false`** — 태그를 안 붙일 뿐,
 * 다른 말을 하지 않는다(모르는 것을 '전량' 이라고도 하지 않는다).
 */
export function isPartialFill(status: unknown): boolean {
  if (typeof status !== 'string') return false;
  const s = status.trim();
  return s.toUpperCase() === 'PARTIAL' || s === '부분체결';
}

/**
 * 줄에 붙일 태그. 부분체결이 아니면 `null` — 화면은 아무것도 그리지 않는다
 * (고치기 전과 **한 픽셀도 안 다르다**).
 */
export function executedFillTag(status: unknown): string | null {
  return isPartialFill(status) ? PARTIAL_FILL_TAG : null;
}

/**
 * 표 아래 안내(`PARTIAL_FILL_NOTE`)를 낼 것인가.
 *
 * ★실제로 **그리는** 줄만 센다★ 화면이 `slice` 로 잘라 그리는 곳이 있어
 * (`mock-trading.tsx` 의 [더 보기]) 손에 든 배열 전체를 세면 **화면에 없는 줄** 때문에
 * 안내가 뜬다 — 태그가 하나도 안 보이는데 태그 설명만 서 있게 된다.
 */
export function hasPartialFill(rows: unknown): boolean {
  if (!Array.isArray(rows)) return false;
  return rows.some(r => isPartialFill((r as { status?: unknown } | null | undefined)?.status));
}

// ─────────────────────────────────────────────────────────────────────────────
// 주문 수량 — 조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³
//
// ★위 `PARTIAL_FILL_NOTE` 가 「'3/10' 같은 표기를 만들 수 없다」고 적어 둔 그 자리다★
// 만들 수 없던 이유는 응답에 주문 수량 칸이 없어서였고, 그 수는 **버려지고 있었을 뿐
// 이미 손에 있었다**: `paper_account._as_dict` 가 `requested_qty` 를 돌려주는데
// `mock_broker._order` 가 체결 수량만 적었고, DB 쪽은 `Order.order_quantity` 가
// 있는데 스키마에 칸이 없었다. 이 회차가 그 칸(`ExecutedOrder.order_quantity`)을 뚫었다.
//
// ★모르면 아무 말도 하지 않는다(§178)★ 칸이 없는 구버전 서버처럼 라우트가
// 침묵하는 줄은 **고치기 전과 한 픽셀도 다르지 않다.** '전량' 이라고도,
// '주문 0주' 라고도 하지 않는다.
// ★소수 수량(코인·선물)은 이제 침묵하지 않는다★ 조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ 가 응답 두 칸을
// 함께 `float` 로 열었다 — 그전에는 0.5 가 `0` 으로 깎여 나왔다.
// ─────────────────────────────────────────────────────────────────────────────

/** 체결 내역 한 줄에서 이 모듈이 읽는 것만. */
type ExecutedRowLike = {
  status?: unknown;
  order_quantity?: unknown;
  executed_quantity?: unknown;
};

/**
 * 유한한 양수만 수량으로 인정한다. 그 밖은 전부 `null`.
 *
 * ★소수를 버리지 않는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ)★ 종전에는 `Number.isInteger` 로
 * **정수만** 받았다. 라우트가 소수를 아예 안 실어 줬기 때문인데, 이제 싣는다.
 * 여기서 계속 걸러내면 코인·선물 부분체결 줄은 안 나간 수량을 읽을 방법이 없다.
 */
function positiveQty(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  if (raw <= 0) return null;
  return raw;
}

/**
 * 수량 한 개를 화면에 적는다. **소수를 0 으로 지우지 않는다**(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ).
 *
 * ★이 저장소가 이미 한 번 앓은 병이다★ `scripts/check_qty_text_parity.py` 머리글이
 * 「폰 사본이 넉 달 가까이 '0.0001 BTC' 를 **'0주'** 로 찍고 있었다」고 적어 뒀다.
 * 같은 병이 체결 내역 수량 칸에 남아 있었다 — 백엔드가 `int()` 로 깎아 보냈고
 * 화면은 그 값을 생으로 찍었다.
 *
 * ★정수는 글자 한 자도 안 바뀐다★ 국내주식(3 · 1,200)은 종전 `toLocaleString`
 * 결과 그대로다. 달라지는 것은 소수가 오는 줄뿐이다.
 *
 * ★단위(`주`·`개`·`계약`)는 여기서 붙이지 않는다★ 자산군별 단위는
 * `check_qty_text_parity.py` 가 붙들고 있는 별개 조각이다 — 이 함수는 수만 적는다.
 *
 * ★모르면 빈 문자열★ 값이 없는 줄은 고치기 전(`{undefined}` = 아무것도 안 그림)과
 * 같다. '0' 이라고 하지 않는다 — 모르는 것과 0 은 다르다(§178).
 */
export function executedQtyText(raw: unknown): string {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return '';
  if (Number.isInteger(raw)) return raw.toLocaleString();
  // 8자리는 BTC 의 최소 단위(사토시)다. 그보다 잘면 반올림이 0 을 만들 수 있어
  // 아래에서 되돌린다 — 0 이 아닌 수를 0 으로 적는 것이 이 조각이 없애는 거짓이다.
  const rounded = Number(raw.toFixed(8));
  if (rounded === 0) return String(raw);
  if (Number.isInteger(rounded)) return rounded.toLocaleString();
  const [whole, frac] = String(rounded).split('.');
  if (frac === undefined) return String(rounded);
  return `${Number(whole).toLocaleString()}.${frac}`;
}

/**
 * 이 줄에서 **말해도 되는** 주문 수량. 아니면 `null`.
 *
 * 조건 셋을 전부 만족할 때만 낸다:
 *  ① 부분체결 줄이다(전량 체결 줄에 「주문 10」을 붙이면 잡음만 는다 — 같은 수다).
 *  ② 주문 수량이 양수로 왔다(없으면 라우트가 침묵한 것이다). ★소수도 받는다★
 *     — 종전에는 정수만 받았는데, 그건 라우트가 소수를 안 실어 주던 때의 규칙이다
 *     (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ 가 두 칸을 함께 열었다).
 *  ③ **체결 수량보다 크다.** 크지 않은데 '부분' 이 붙어 있으면 두 장부가 어긋난
 *     것이고, 그대로 빼면 잔량이 0 이나 음수로 나온다. 어긋난 수를 보여
 *     고객이 계산하게 두지 않는다 — 그 줄은 종전대로 태그만 단다.
 */
export function executedOrderQty(row: unknown): number | null {
  const r = (row ?? {}) as ExecutedRowLike;
  if (!isPartialFill(r.status)) return null;
  const ordered = positiveQty(r.order_quantity);
  if (ordered === null) return null;
  const filled = typeof r.executed_quantity === 'number' ? r.executed_quantity : null;
  if (filled === null || !Number.isFinite(filled) || ordered <= filled) return null;
  return ordered;
}

/**
 * 부분체결 줄의 수량 칸 아래(폰 계좌 탭) · 뒤(모의투자 「최근 체결」)에 붙는 한 마디.
 * ★열을 늘리지 않는다★ 「부분」 태그와 같은 규약이다 — 붙는 줄만 높이가 는다.
 */
export function orderedQtyText(row: unknown): string | null {
  const ordered = executedOrderQty(row);
  return ordered === null ? null : `주문 ${executedQtyText(ordered)}`;
}

/**
 * 표 아래 안내가 「잔량을 여기서 읽을 수 있다」고 말해도 되는가 —
 * **그리는 부분체결 줄이 하나라도 주문 수량을 달고 있을 때만** 참이다.
 */
export function hasOrderedQty(rows: unknown): boolean {
  if (!Array.isArray(rows)) return false;
  return rows.some(r => executedOrderQty(r) !== null);
}

/** 주문 수량이 함께 실린 화면의 안내. 잔량을 **고객이 직접 뺄 수 있다**고 말한다. */
export const PARTIAL_FILL_NOTE_WITH_ORDERED =
  '「부분」이 붙은 줄은 주문 수량 중 일부만 체결된 것입니다 — 수량 칸은 실제로 체결된 수량이고, 「주문 N」은 낸 수량입니다. 그 차이가 아직 체결되지 않은 수량입니다.';

/**
 * 이 화면이 낼 안내 한 줄. 부분체결 줄이 없으면 `null`(고치기 전과 같다).
 *
 * ★섞인 화면은 약한 쪽으로 말한다★ 주문 수량이 실린 줄과 안 실린 줄이 함께 있으면
 * 종전 문구(「남은 수량은 이 표에 없습니다」)를 쓴다. 강한 쪽을 쓰면 수량이 안 실린
 * 줄에 대고도 '차이를 빼면 된다' 고 말하는 것이 되어, 고객이 없는 칸을 찾는다.
 */
export function partialFillNote(rows: unknown): string | null {
  if (!hasPartialFill(rows)) return null;
  if (!Array.isArray(rows)) return null;
  const partials = rows.filter(r => isPartialFill((r as ExecutedRowLike | null)?.status));
  const allOrdered = partials.every(r => executedOrderQty(r) !== null);
  return allOrdered ? PARTIAL_FILL_NOTE_WITH_ORDERED : PARTIAL_FILL_NOTE;
}
