// 폰 「주문」 매도 탭의 「보유 수량」 한 줄 (2026-09-05, 조각 ㋿¹⁹⁵ᶠ)
//
// ★고치기 전에 무엇이 없었나(실측 — 추측 0건)★
//   `app/order.tsx` 전수 `grep -n '예수금\|매수가능\|balance\|available'` → 주석 한 줄
//   (`:178`)뿐이다. 이 화면에는 **보유 수량을 조회하는 코드가 0줄**이었다. 고객은 몇 주를
//   들고 있는지 모른 채 수량을 치고, 넘치면 증권사·거래소가 거절한다. 폼은 그 전에
//   아무 말도 하지 않았다 — 「전량」 버튼도 정정/취소 탭에만 있다.
//
// ★엔드포인트는 이미 있다★ 그래서 '아직 제공하지 않습니다' 로 가르지 않고 진짜로 잰다:
//   `alpha-backend/app/api/routes/account.py:311` `GET /api/account/holdings`
//   → `List[HoldingItem]`(`app/schemas/schemas.py:57`) — `stock_code`·`quantity: float`·
//     `source`·`instance_id`·`instance_name`·`is_mock`·`asset_class`.
//   폰 클라이언트도 이미 있다 — `src/api/client.ts:261` `getHoldings()`. 화면만 안 썼다.
//
// ★★재 본 범위를 못박는다 — 이 목록은 한 덩어리가 아니다★★
//   위 라우트는 **두 갈래를 한 배열로 합쳐** 준다(`account.py:328`·`:345`):
//     (1) `source="account"` — DB `Holding` 누적분. 어느 인스턴스의 체결인지 기록이 없어
//         `instance_id=None`·`asset_class=None` 이다(라우트가 그렇게 못박아 둔다).
//     (2) `source="instance"` — **`status == "running"` 이고 런타임 broker 가 살아 있는**
//         인스턴스의 `broker.get_holdings()`(`account.py:347~353`).
//   폰 주문은 `placeInstanceOrder` → `/api/instances/{id}/order`(`instances.py:440`)로
//   **활성 인스턴스의 broker 에 직행**한다. 그러니 이 주문으로 팔 수 있는 몫을 말할 수
//   있는 줄은 (2) 중에서도 **그 인스턴스의 것뿐**이다. (1)은 같은 종목이어도 다른 근거다.
//
// ★막지 않는다 — 보여주기만 한다(§178)★
//   가동중이 아닌 인스턴스의 보유는 이 응답에 **아예 오지 않는다.** 그 0 을 '팔 것이
//   없다' 로 읽고 매도를 막으면 **팔 수 있는 고객이 못 판다.** 그래서 이 파일은 판정을
//   내지 않고 재 본 것과 그 근거만 적는다 — 막는 것은 서버(증권사)가 한다.
//
// ★새 표기 규칙 0개★ 실패 사유 문장은 `quoteFailNote` 한 벌 그대로(시세·호가·알림·
//   감사로그·미체결이 쓰는 그것), 수량 문자열은 `executedQtyText`, 단위는
//   `executedQtyUnit` 한 벌 그대로다(모르는 자산군에는 단위를 **안 붙인다**) — 계좌
//   「보유종목」 표(`holdingQtyText`)가 쓰는 바로 그 두 함수다. 갈라지면 같은 보유가
//   계좌 화면과 주문 폼에서 다른 수·다른 단위로 보인다.

import { quoteFailNote, type QuoteRoute } from './quoteFailNote';
import { executedQtyText } from './executedFillTag';
import { executedQtyUnit } from './executedQtyUnit';

/** 이 줄이 두드리는 라우트(`src/api/client.ts:261` `getHoldings`). */
export const HOLDINGS_ROUTE: QuoteRoute = {
  label: '보유종목',
  path: '/api/account/holdings',
};

/** 서버가 준 한 줄. 전부 optional 로 받는다 — 화면이 서버를 믿고 깨지면 안 된다. */
export interface RawHolding {
  stock_code?: unknown;
  quantity?: unknown;
  source?: unknown;
  instance_id?: unknown;
  instance_name?: unknown;
  asset_class?: unknown;
  /** 이 보유 중 **주문에 묶이지 않은 몫**. 서버가 준 줄에만 온다(조각 ㋿¹⁹³′ᵃ³‴). */
  orderable_quantity?: unknown;
}

export type SellableState =
  /** 아직 두드린 적이 없다. */
  | { kind: 'idle'; note: string }
  /** 재는 중 — '없다' 고 말하지 않는다. */
  | { kind: 'loading'; note: string }
  /** 못 읽었다. 사유와 라우트를 함께 말한다. */
  | { kind: 'failed'; note: string }
  /** 재 봤는데 이 계좌에 이 종목 줄이 없다(다른 근거의 줄은 `otherQty` 로 함께 말한다). */
  | { kind: 'none'; note: string }
  /**
   * 이 계좌(활성 인스턴스)의 보유를 실제로 읽었다.
   * `qtyText` 는 안내줄이 쓴 **그 문자열**(수+단위)이다 — [전량] 안내가 같은 보유를
   * 다른 수·다른 단위로 말하지 않도록 여기서 한 번만 만든다(조각 ㋿¹⁹⁵ᶠ″).
   */
  | {
      kind: 'have';
      note: string;
      qty: number;
      qtyText: string;
      /**
       * 이 계좌 보유 중 **지금 팔 수 있는 수량**. 서버가 이 계좌의 줄 **전부**에
       * 그 칸을 실어 줬을 때만 값이 있고, 한 줄이라도 못 세면 `null` 이다 —
       * 못 센 줄을 0 으로도 총 보유로도 넘겨짚지 않는다(§178).
       */
      orderable: number | null;
      /** 위 수의 표기(수+단위). 안내줄과 [전량] 안내가 같은 문자열을 쓴다. */
      orderableText: string | null;
    };

export interface SellableInput {
  /** 조회가 도는 중인가. */
  loading: boolean;
  /** 조회에 성공한 적이 있는가(그때만 '이 계좌에 없다' 고 말할 수 있다). */
  loaded: boolean;
  /** 마지막 조회가 던진 것. 없으면 null. */
  error: unknown;
  /** 마지막으로 받은 응답. */
  raw: unknown;
  /** 주문을 낼 종목 코드(시세 화면과 같은 store 에서 온다). */
  code: string;
  /** 주문이 나갈 인스턴스. 없으면 근거를 고를 수 없다. */
  instanceId: number | null;
}

export const SELLABLE_IDLE_NOTE = '보유 수량을 아직 조회하지 않았습니다.';
export const SELLABLE_LOADING_NOTE = '보유 수량을 불러오는 중입니다…';
export const SELLABLE_NO_INSTANCE_NOTE =
  '계좌를 먼저 선택하면 이 종목의 보유 수량을 조회합니다.';

/**
 * ★이 줄이 **재 본 범위**★ 가동중이 아닌 인스턴스의 보유는 이 응답에 오지 않는다
 * (`account.py:345` 가 `status == "running"` 만 훑는다). 0 을 '없다' 로 읽으면 안 된다.
 */
/**
 * 총 보유보다 매도가능이 적을 때만 나온다. ★원인을 단정하지 않는다★ 미체결 매도·
 * 대용/담보·결제 미도래 중 무엇인지는 이 응답이 말하지 않는다 — 증권사가 알려준
 * 수라는 사실만 적는다(PC 코인 잔고 표가 쓰는 것과 같은 말버릇이다).
 */
export const SELLABLE_LOCKED_NOTE =
  '차이는 이미 주문에 묶여 있는 수량입니다 — 증권사가 알려준 매도가능 수량입니다.';

export const SELLABLE_SCOPE_NOTE =
  '가동중인 계좌의 보유만 조회됩니다 — 여기 없다고 해서 보유가 없는 것은 아닙니다.';

/** 숫자로 읽히는 값만 낸다. 아니면 `null`(§178 — 0 으로 넘겨짚지 않는다). */
export function holdingQty(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** 종목 코드 비교 — 공백만 떼고 대소문자를 무시한다(`KRW-BTC`·`AAPL` 이 섞여 온다). */
function sameCode(a: unknown, b: string): boolean {
  if (typeof a !== 'string') return false;
  const l = a.trim().toLowerCase();
  const r = b.trim().toLowerCase();
  return l !== '' && l === r;
}

/** 응답에서 이 종목의 줄만 고른다. 배열이 아니면 빈 배열(화면이 깨지면 안 된다). */
export function holdingRowsFor(raw: unknown, code: string): RawHolding[] {
  if (!Array.isArray(raw) || code.trim() === '') return [];
  return (raw as RawHolding[]).filter(
    (r) => r != null && typeof r === 'object' && sameCode(r.stock_code, code),
  );
}

/** 이 인스턴스의 broker 가 실제로 들고 있다고 말한 줄만. */
function instanceRows(rows: RawHolding[], instanceId: number): RawHolding[] {
  return rows.filter(
    (r) => r.source === 'instance' && typeof r.instance_id === 'number' && r.instance_id === instanceId,
  );
}

/** 수를 실제로 읽은 줄만 더한다. 한 줄도 못 읽었으면 `null` — 0 을 만들지 않는다. */
function sumQty(rows: RawHolding[]): number | null {
  let total = 0;
  let read = 0;
  for (const r of rows) {
    const q = holdingQty(r.quantity);
    if (q == null) continue;
    total += q;
    read += 1;
  }
  return read > 0 ? total : null;
}

/**
 * 주문에 묶이지 않은 몫의 합. ★한 줄이라도 못 세면 `null`★ — 못 센 줄을 0 으로 더하면
 * 팔 수 있는 수를 줄여 말하고, 총 보유로 더하면 늘려 말한다. 둘 다 틀린 수다(§178).
 * `sumQty` 와 규칙이 다른 이유가 여기 있다(그쪽은 '읽은 줄만' 더한다 — 보유는 있는 만큼
 * 말하는 것이 참이지만, 매도가능은 **전부 세지 못하면 아무 말도 못 한다**).
 */
function sumOrderable(rows: RawHolding[]): number | null {
  let total = 0;
  for (const r of rows) {
    const q = holdingQty(r.orderable_quantity);
    if (q == null || q < 0) return null;
    total += q;
  }
  return rows.length > 0 ? total : null;
}

/**
 * 수량 + 단위. 서버가 자산군을 말한 줄에만 단위가 붙는다(`executedQtyUnit` 한 벌).
 * ★줄마다 자산군이 다르면 단위를 붙이지 않는다★ 한 종목에 두 자산군이 섞여 오는 것은
 * 이 회차가 재 보지 못한 갈래다 — 아무 쪽으로도 단정하지 않는다.
 */
export function holdingQtyWithUnit(qty: number, rows: RawHolding[]): string {
  const units = new Set(rows.map((r) => executedQtyUnit(r.asset_class)));
  const unit = units.size === 1 ? [...units][0] : '';
  return `${executedQtyText(qty)}${unit}`;
}

export function sellableState(input: SellableInput): SellableState {
  // 실패가 최우선이다 — 화면에 남아 있는 수는 낡은 것이고 고객은 그것을 알아야 한다.
  if (input.error != null) {
    return {
      kind: 'failed',
      note: `${quoteFailNote(HOLDINGS_ROUTE, input.error)}\n보유 수량이 없다고 단정하지 않습니다.`,
    };
  }
  if (input.instanceId == null) return { kind: 'idle', note: SELLABLE_NO_INSTANCE_NOTE };
  if (input.loading) return { kind: 'loading', note: SELLABLE_LOADING_NOTE };
  if (!input.loaded) return { kind: 'idle', note: SELLABLE_IDLE_NOTE };

  const rows = holdingRowsFor(input.raw, input.code);
  const mine = instanceRows(rows, input.instanceId);
  const qty = sumQty(mine);
  if (qty != null) {
    const qtyText = holdingQtyWithUnit(qty, mine);
    const orderable = sumOrderable(mine);
    // ★묶인 수량이 없는 대다수 고객의 화면은 한 글자도 안 바뀐다★ 총 보유와 같은 수를
    // 한 번 더 적으면 읽을 것만 늘고 갈리는 것이 없다. 다를 때만 말한다.
    const locked = orderable != null && orderable < qty;
    const orderableText = orderable == null ? null : holdingQtyWithUnit(orderable, mine);
    return {
      kind: 'have',
      qty,
      qtyText,
      orderable,
      orderableText,
      note: locked
        ? `이 계좌 보유 ${qtyText} · 매도가능 ${orderableText}\n${SELLABLE_LOCKED_NOTE}`
        : `이 계좌 보유 ${qtyText}`,
    };
  }

  // 이 계좌 줄은 없다. 다른 근거(계좌 누적 장부·다른 인스턴스)의 줄은 **있는 그대로**
  // 말하되, 이 주문으로 팔 수 있는 수가 아니라는 것을 함께 적는다(§178).
  const others = rows.filter((r) => !mine.includes(r));
  const otherQty = sumQty(others);
  if (otherQty != null) {
    return {
      kind: 'none',
      note:
        `이 계좌의 보유는 조회되지 않았습니다. 다른 계좌·누적 장부에 ` +
        `${holdingQtyWithUnit(otherQty, others)}가 있으나 이 주문으로 팔 수 있는 수량이 아닙니다.\n` +
        SELLABLE_SCOPE_NOTE,
    };
  }
  return { kind: 'none', note: `조회 결과에 이 종목 보유가 없습니다.\n${SELLABLE_SCOPE_NOTE}` };
}
