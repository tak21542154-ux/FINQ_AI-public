/**
 * quickExecutionView — 웹 트레이딩 왼쪽 「빠른실행」 패널이 ⟪하지 않는 일을 할 수
 * 있는 것처럼⟫ 서지 않게 하고, ⟪잰 적 없는 수⟫ 를 적지 않게 하는 한 벌(§178).
 *
 * ★종전 결함★ `QuickExecution.tsx` 는 ⟪고객이 로그인하면 늘 보이는⟫ 자리인데
 *   ⑴ [동시매입 실행]·[잔고매도 실행]·[멀티설정 변경] 세 단추의 `onClick` 이 ★0개★
 *     였다 — ★매수색·매도색 그대로★ 멀쩡히 눌렸고 누른 결과가 ⟪아무것도⟫ 였다.
 *   ⑵ 「관심 5종목」·「보유 5종목」 이 ★손박음★ 이었다 — 고객의 관심·보유가 몇이든 5.
 *   ⑶ 계좌 칸이 `i < 2 ? "활성" : "대기"` 라 ★앞의 두 개가 늘 초록 「활성」★ 이었다 —
 *     ⟪두 계좌가 돌고 있다⟫ 는 ★잰 적 없는 단정★ 이다.
 *   ⑷ 투자금액 칸이 `defaultValue="1,000,000"` 였다 — ⟪고객이 적은 값⟫ 처럼 보였다.
 *
 * ★판정과 글자를 같은 한 벌에서 낸다★ 갈라지면 화면이 또 거짓을 말한다.
 *   형제 `scheduledStrategyList`(단추 셋)·`statusBarView`(모르는 수)와 ★같은 꼴★ 이다.
 */

/**
 * ★이 패널이 ⟪주문을 실제로 내는 자리⟫ 에 닿아 있는가★ 지금은 거짓이다 —
 * 이 파일에 `fetch` 가 0건이고 부모(`App.tsx:326`)도 아무 값을 넘기지 않는다.
 * ⟪동시매입·잔고매도를 웹에서 열 것인가⟫ 는 ★실자금 방향 · 소유자 판단★ 이라
 * 이 조각이 열지 않는다. 그 자리가 생기는 날 ★이 한 칸만 참★ 으로 바꾸면
 * 단추 셋이 ⟪종전 모양 그대로⟫ 돌아온다.
 */
export const QUICK_ORDER_WIRED = false;

/**
 * ★이 패널이 ⟪멀티계좌 설정을 바꾸는 자리⟫ 에 닿아 있는가★ 지금은 거짓이다 —
 * 그 설정을 바꾸는 라우트를 이 화면이 부르는 자리가 0건이다.
 */
export const QUICK_MULTI_WIRED = false;

/**
 * ★이 패널이 ⟪관심·보유 종목 수⟫ 를 받는 길★ 지금은 ⟪0개⟫ 라 `null` 이다 —
 * 이 파일·화면에 조회가 0건이고 부모(`App.tsx:326`)도 아무 값을 넘기지 않는다.
 * 받는 길이 생기는 날 ★이 두 줄에 ⟪잰 수⟫ 를 담으면★ 글자·색이 ⟪종전처럼⟫ 돌아온다.
 */
export const QUICK_WATCH_COUNT: number | null = null;
export const QUICK_HELD_COUNT: number | null = null;

/**
 * ★계좌가 ⟪돌고 있는지⟫ 를 받는 길★ 지금은 ⟪0개⟫ 라 `null` 이다.
 * ★⟪대기⟫ 로 떨어뜨리지 않는다★ — 「대기」 도 ⟪잰 주장⟫ 이다.
 */
export const QUICK_SLOT_ACTIVE: boolean | null = null;

// ── 단추 셋 — 글자는 ★종전과 한 글자도 같다★ ──────────────────────────────
export const QUICK_BUY_LABEL = "동시매입 실행";
export const QUICK_SELL_LABEL = "잔고매도 실행";
export const QUICK_MULTI_LABEL = "멀티설정 변경";

/**
 * 못 누르는 회에 적는 사유. ⟪어디서 하면 되는지⟫ 까지 적는다 —
 * 단추를 지우면 고객은 ⟪어디서 하지⟫ 를 또 모른다. 「전략매매」 는 이 앱이 이미
 * 쓰는 그 글자다(`scheduledStrategyList` 의 사유 두 줄과 같은 꼴).
 */
export const QUICK_ORDER_UNAVAILABLE_NOTE =
  "이 화면에서는 동시매입·잔고매도를 내지 못합니다 — 알파시스템 앱에서 해주세요.";
export const QUICK_MULTI_UNAVAILABLE_NOTE =
  "이 화면에서는 멀티계좌 설정을 바꾸지 못합니다 — 알파시스템 앱에서 해주세요.";

/** 누를 수 있는 회의 모양 — ★종전 클래스 그대로★(새 색 0개). */
export const QUICK_BUY_LIVE_CLASS = "btn-buy";
export const QUICK_SELL_LIVE_CLASS = "btn-sell";
export const QUICK_MULTI_LIVE_CLASS =
  "border border-[#e94560] text-[#e94560] hover:bg-[#e9456015]";

/** 못 누르는 회의 모양 — 이 앱이 이미 ⟪꺼짐⟫ 에 쓰는 색이다(`#555577`). */
export const QUICK_DEAD_CLASS =
  "border border-[#2a2a4a] text-[#555577] cursor-not-allowed";

export interface QuickButtonAction {
  enabled: boolean;
  label: string;
  /** 왜 못 누르는지. `enabled` 가 참이면 ★빈 글자★ 다. */
  note: string;
  className: string;
}

function action(
  label: string,
  liveClass: string,
  note: string,
  wired: boolean,
): QuickButtonAction {
  return wired
    ? { enabled: true, label, note: "", className: liveClass }
    : { enabled: false, label, note, className: QUICK_DEAD_CLASS };
}

/** [동시매입 실행] 단추의 상태. */
export function quickBuyAction(canOrder: boolean): QuickButtonAction {
  return action(QUICK_BUY_LABEL, QUICK_BUY_LIVE_CLASS, QUICK_ORDER_UNAVAILABLE_NOTE, canOrder);
}

/** [잔고매도 실행] 단추의 상태. */
export function quickSellAction(canOrder: boolean): QuickButtonAction {
  return action(QUICK_SELL_LABEL, QUICK_SELL_LIVE_CLASS, QUICK_ORDER_UNAVAILABLE_NOTE, canOrder);
}

/** [멀티설정 변경] 단추의 상태. */
export function quickMultiAction(canSet: boolean): QuickButtonAction {
  return action(QUICK_MULTI_LABEL, QUICK_MULTI_LIVE_CLASS, QUICK_MULTI_UNAVAILABLE_NOTE, canSet);
}

// ── 모르는 수 — ⟪잰 적 없는 것⟫ 을 수로 적지 않는다 ───────────────────────

/** 모르는 회에 그 자리에 적는 글자 — `statusBarView.INDEX_UNKNOWN_TEXT` 와 같은 꼴. */
export const QUICK_COUNT_UNKNOWN_TEXT = "—";
export const QUICK_COUNT_UNMEASURED_NOTE =
  "이 화면은 관심·보유 종목 수를 아직 받지 못합니다 — 받기 전까지 수를 적지 않습니다.";

export interface QuickCountView {
  /** 잰 수인가. 거짓이면 `text` 가 `—` 다. */
  known: boolean;
  text: string;
  /** 모르는 회의 사유. 아는 회면 ★빈 글자★ 다. */
  title: string;
}

/**
 * 「관심 ○종목」·「보유 ○종목」 의 수 한 칸.
 * ★⟪잰 0⟫ 은 삼키지 않는다★ 실제로 받은 0종목은 `0` 으로 적는다 —
 * 모르는 것(`null`·`undefined`·수가 아닌 것)만 `—` 다.
 */
export function quickCountView(n: unknown): QuickCountView {
  if (typeof n === "number" && Number.isFinite(n) && n >= 0) {
    return { known: true, text: String(n), title: "" };
  }
  return {
    known: false,
    text: QUICK_COUNT_UNKNOWN_TEXT,
    title: QUICK_COUNT_UNMEASURED_NOTE,
  };
}

// ── 계좌 칸 — ⟪돌고 있다⟫ 를 지어내지 않는다 ──────────────────────────────

/** 모르는 회에 계좌 칸에 적는 글자 — 이 앱이 ⟪모름⟫ 에 이미 쓰는 그 글자다. */
export const QUICK_SLOT_UNKNOWN_TEXT = "-";
export const QUICK_SLOT_UNMEASURED_NOTE =
  "이 화면은 계좌가 돌고 있는지 아직 받지 못합니다 — 받기 전까지 상태를 적지 않습니다.";
/** 모르는 회의 색 — ⟪활성 초록⟫ 을 쓰지 않는다(이 앱의 중립색). */
export const QUICK_SLOT_UNKNOWN_CLASS = "text-[#555577]";
/** 아는 회의 색·글자 — ★종전 그대로★. */
export const QUICK_SLOT_ACTIVE_TEXT = "활성";
export const QUICK_SLOT_IDLE_TEXT = "대기";
export const QUICK_SLOT_ACTIVE_CLASS = "text-[#00cc88]";
export const QUICK_SLOT_IDLE_CLASS = "text-[#9999bb]";

export interface QuickSlotView {
  known: boolean;
  text: string;
  title: string;
  className: string;
}

/**
 * 계좌 한 칸의 상태.
 * @param active `true`=돌고 있다 · `false`=대기 · `null`/`undefined`=★모른다★.
 *   ★모르는 회를 ⟪대기⟫ 로 떨어뜨리지 않는다★ — 「대기」 도 ⟪잰 주장⟫ 이다.
 */
export function quickSlotView(active: unknown): QuickSlotView {
  if (active === true) {
    return {
      known: true,
      text: QUICK_SLOT_ACTIVE_TEXT,
      title: "",
      className: QUICK_SLOT_ACTIVE_CLASS,
    };
  }
  if (active === false) {
    return {
      known: true,
      text: QUICK_SLOT_IDLE_TEXT,
      title: "",
      className: QUICK_SLOT_IDLE_CLASS,
    };
  }
  return {
    known: false,
    text: QUICK_SLOT_UNKNOWN_TEXT,
    title: QUICK_SLOT_UNMEASURED_NOTE,
    className: QUICK_SLOT_UNKNOWN_CLASS,
  };
}
