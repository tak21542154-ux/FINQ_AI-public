/**
 * manualOrderTypeGate.ts — 웹 「일반주문」 의 ⟪주문유형⟫ 이 «할 수 없는 일» 을
 * 할 수 있는 것처럼 세워 두지 않게 한다(형제 한 벌 `cryptoSpotOrderGate.ts`·
 * `futuresOrderGate.ts`·`quickExecutionView.ts` 와 같은 꼴).
 *
 * ★왜 있는가(§178 · 2026-10-16 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★고객의 「시장가」 선택이 브리지에 ⟪한 글자도⟫ 전달되지 않는다★
 *     `OrderPanel.tsx` 의 [매수]·[매도] 는 `POST {BRIDGE_URL}/order/buy`·`/order/sell`
 *     에 ★`{code, qty, price}` 세 칸만★ 싣는다 — `order_type` 이 ★0건★ 이다.
 *     (PC 는 같은 브리지에 `order_type` 을 싣는다 — `api/bridge.ts orderBuy` 의
 *      `order_type?: '00' | '03'` · `components/trading/OrderPanel.tsx:270`
 *      `const ot = orderType === 'limit' ? '00' : '03'`.)
 *  ⑵ ★그래서 그 주문은 ⟪지정가⟫ 로 접수된다★ 브리지가 그 칸이 없는 요청을
 *     `b.get("order_type", "00")`(`broker_bridge/bridge_server.py:1174`·`:1187` ·
 *     릴레이 `:1580` 도 `p.get("order_type") or "00"`)으로 받고,
 *     `order_buy(…, order_type="00")` 는 「00=지정가」 로 키움에 낸다
 *     (`:891`~`:913` — `actual_price = 0 if order_type == "03" else price`).
 *     ⇒ 고객이 「시장가」 를 고르고 [매수] 를 누르면 ★가격 칸의 수로 지정가 주문★ 이
 *     나간다. 그 가격은 ⟪고객이 끈 칸⟫ 의 값(호가를 눌러 들어온 그 수)이다.
 *  ⑶ ★화면은 그 어긋남을 ⟪0글자⟫ 로 두었다★ 「시장가」 를 고르면 가격 칸만 흐려지고
 *     (`disabled={orderType === "market"}`), 결과 한 줄에도 주문유형이 0글자다
 *     (`bridgeOrderAcceptedText` 는 종목·수량·가격만 적는다) ⇒ 고객은 ⟪시장가로
 *     냈다⟫ 고 믿은 채 체결을 기다리고, 그 주문은 ★그 가격에 걸려 있다★.
 *  ⑷ ★게다가 ⟪시장가로는 아예 누를 수 없는 회⟫ 가 있다★ 가격 칸이 꺼져 있는데
 *     그 값이 0인 회(현재가를 못 받은 회)에는 `if (!p || !q)` 가
 *     「가격과 수량을 입력하세요」 를 띄운다 — ★고객이 고칠 수 없는 칸★ 을 고치라고
 *     말한다.
 *
 * ★주문을 ⟪여는⟫ 파일이 아니다★ 이 파일에 `fetch`·주문 본문·주소가 ★0건★ 이다.
 *  웹에서 시장가 주문을 실제로 나가게 하려면 ⟪주문 본문을 바꾸는 일⟫ 인데 그 자리는
 *  실자금이 걸린 ★소유자 판단★ 이다 — 이 조각이 하는 일은 ⟪지금 할 수 없다는 사실을
 *  누르기 전에 적는 것⟫ 하나다(형제 한 벌들과 같은 꼴 · 종전 주문 경로 0줄 변동).
 *
 * ★그 날이 오면 한 값만 바꾼다★ 주문 본문이 `order_type` 을 싣게 되는 날
 *  `WEB_ORDER_SENDS_ORDER_TYPE` 를 참으로 바꾸면 단추가 ★종전 모양 그대로★ 돌아온다
 *  (`STRATEGY_CONTROL_WIRED`·`ORDER_SYMBOL_INPUT_WIRED` 가 같은 파일에 세운 선례).
 */

/** 이 화면이 다루는 주문유형 두 가지. 글자는 ★종전과 한 글자도 같다★. */
export const ORDER_TYPE_LABEL = { market: "시장가", limit: "지정가" } as const;

export type ManualOrderType = keyof typeof ORDER_TYPE_LABEL;

/**
 * ★주문 본문이 ⟪주문유형⟫ 을 싣는가 — 지금은 거짓이다★
 * 시험이 화면 소스(`OrderPanel.tsx`)를 읽어 이 값과 맞춘다 ⇒ 누군가 본문에
 * `order_type` 을 싣는 날 ★빨강★ 이 되어, 이 줄과 아래 사유 문장도 함께 고치라고
 * 알려 준다(화면이 거짓을 말하는 회를 만들지 않는다).
 */
export const WEB_ORDER_SENDS_ORDER_TYPE = false;

/**
 * ★브리지가 그 칸이 없는 요청에 쓰는 값★ — 「00」 = 지정가다.
 * 시험이 `broker_bridge/bridge_server.py` 를 읽어 잠근다(브리지가 기본값을 바꾸는 날
 * 빨강이 된다 — 그 날은 이 문장도 함께 고쳐야 한다).
 */
export const BRIDGE_DEFAULT_ORDER_TYPE_CODE = "00";

/** 브리지 코드 ↔ 고객이 읽는 이름(브리지 주석 「00=지정가, 03=시장가」 그대로). */
export const BRIDGE_ORDER_TYPE_CODE_LABEL = { "00": "지정가", "03": "시장가" } as const;

/**
 * 못 고르는 회에 적는 사유. ⟪무엇이 안 되는가⟫ → ⟪왜⟫ → ⟪어디서 하면 되는가⟫ 순이다.
 * 꼬리 「알파시스템 앱에서 해주세요.」 는 이 앱이 ⟪못 하는 일⟫ 에 이미 쓰는 그 글자다
 * (`quickExecutionView.QUICK_ORDER_UNAVAILABLE_NOTE` — 시험이 그 파일로 견준다).
 */
export const MARKET_ORDER_UNAVAILABLE_NOTE =
  "이 화면에서는 시장가 주문을 내지 못합니다 — 주문 요청에 주문유형이 실리지 않아 " +
  "지정가로 접수됩니다. 시장가는 알파시스템 앱에서 해주세요.";

/** 고를 수 있는 회의 모양 — ★종전 클래스 그대로★(새 색 0개). */
export const ORDER_TYPE_SELECTED_CLASS = "bg-[#e94560] text-white";
export const ORDER_TYPE_IDLE_CLASS =
  "bg-[#16213e] border border-[#2a2a4a] text-[#9999bb] hover:border-[#e94560]";

/** 못 고르는 회의 모양 — 이 앱이 이미 ⟪꺼짐⟫ 에 쓰는 색이다(`quickExecutionView` 와 같다). */
export const ORDER_TYPE_DEAD_CLASS =
  "bg-[#16213e] border border-[#2a2a4a] text-[#555577] cursor-not-allowed";

export interface OrderTypeChoice {
  type: ManualOrderType;
  label: string;
  /** 고를 수 있는가. 거짓이면 단추가 꺼진다. */
  enabled: boolean;
  /** 왜 못 고르는지. `enabled` 가 참이면 ★빈 글자★ 다. */
  note: string;
  className: string;
}

/**
 * 주문유형 단추 한 개의 상태.
 *
 * @param type 그 단추의 주문유형.
 * @param selected 지금 골라져 있는 주문유형(모양만 가른다).
 * @param wired 주문 본문이 주문유형을 싣는가(기본값은 ⟪지금의 사실⟫).
 */
export function manualOrderTypeChoice(
  type: ManualOrderType,
  selected: ManualOrderType,
  wired: boolean = WEB_ORDER_SENDS_ORDER_TYPE,
): OrderTypeChoice {
  const label = ORDER_TYPE_LABEL[type];
  // ★막는 것은 「시장가」 하나다★ 지정가는 브리지 기본값과 ⟪같은 뜻⟫ 이라 종전 그대로
  //  나간다 — 되는 것을 안 된다고 적지 않는다(§178 의 반대쪽).
  if (type === "market" && !wired) {
    return { type, label, enabled: false, note: MARKET_ORDER_UNAVAILABLE_NOTE, className: ORDER_TYPE_DEAD_CLASS };
  }
  return {
    type,
    label,
    enabled: true,
    note: "",
    className: selected === type ? ORDER_TYPE_SELECTED_CLASS : ORDER_TYPE_IDLE_CLASS,
  };
}

/**
 * 주문유형 칸 아래에 ⟪적을 한 줄⟫. 못 고르는 유형이 0개면 ★빈 글자(=0픽셀)★ 다.
 * 꺼진 단추의 `title` 만으로는 ⟪마우스를 올려 본 고객⟫ 에게만 닿는다 — 실자금이
 * 걸린 어긋남이라 화면에 그대로 적는다.
 */
export function manualOrderTypeNote(
  wired: boolean = WEB_ORDER_SENDS_ORDER_TYPE,
): string {
  return wired ? "" : MARKET_ORDER_UNAVAILABLE_NOTE;
}

/**
 * 고를 수 있는 유형만 남긴 ⟪지금 골라 둘 값⟫.
 * 막힌 유형이 상태에 남아 있으면 가격 칸이 꺼진 채 지정가 주문이 나간다(위 ⑷) —
 * 그 회를 만들지 않으려고 ⟪고를 수 있는 쪽⟫ 으로 되돌린다.
 */
export function manualOrderTypeFallback(
  selected: ManualOrderType,
  wired: boolean = WEB_ORDER_SENDS_ORDER_TYPE,
): ManualOrderType {
  return manualOrderTypeChoice(selected, selected, wired).enabled ? selected : "limit";
}
