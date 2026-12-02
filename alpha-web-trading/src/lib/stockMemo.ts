/**
 * stockMemo.ts — 「메모」 탭의 ⟪종목별 투자 노트⟫ 한 벌.
 *
 * ★종전 결함(§178 · 2026-10-15 에 소스로 셌다)★
 *  ⑴ `InfoTabs.tsx` 의 `memo` 초기값이 ★손박음 글★ 이었다 —
 *     「삼성전자 매매 노트 … 목표가 78,000원 / 손절가 68,000원」. 고객이 한 글자도
 *     쓰지 않았는데 ⟪고객의 메모⟫ 칸에 남의 매매 판단이 적혀 있었고, 보고 있는
 *     종목이 삼성전자가 아니어도 ★그대로★ 떴다.
 *  ⑵ 칸 이름은 「종목별」 인데 상태가 ★하나★ 였다 — 종목을 바꿔도 같은 글이 남았다.
 *  ⑶ `[저장]` 버튼에 `onClick` 이 ★0개★ 였다 — 눌러도 아무 일이 없고, 새로 고치면
 *     고객이 쓴 글이 사라지고 ⑴ 의 손박음 글이 되돌아왔다.
 *
 * ★이 한 벌이 지키는 것★
 *  · ⟪어디에 적히는지⟫ 를 판정과 ★같은 곳⟫ 에서 낸다 — 갈라지면 화면이 거짓을 말한다.
 *  · 서버에 메모를 담을 칸은 ★0개★ 다(시험이 그 0 을 센다). 그래서 이 기기에만
 *    적히고, 화면은 ★그 사실을 적는다★ — 「저장됨」 만 적으면 다른 기기에서 찾는다.
 *  · 비어 있으면 ★아무 말도 지어내지 않는다★(자리를 지우고 글자는 0픽셀).
 */

export const STOCK_MEMO_STORAGE_PREFIX = "alpha_stock_memo:";

/** 적어 두는 곳이 ⟪이 브라우저⟫ 임을 밝히는 한 줄. 서버로 보내지 않는다. */
export const STOCK_MEMO_WHERE_NOTE =
  "이 메모는 지금 쓰는 브라우저에만 저장됩니다 — 서버로 보내지 않습니다.";

/** 저장이 된 회에 적을 말. */
export const STOCK_MEMO_SAVED_TEXT = "저장했습니다";
/** 빈 칸으로 저장한 회(=지운 회)에 적을 말. */
export const STOCK_MEMO_CLEARED_TEXT = "메모를 지웠습니다";
/** 브라우저가 적기를 거절한 회에 적을 말(사생활 보호 모드 등). */
export const STOCK_MEMO_FAILED_TEXT =
  "이 브라우저가 저장을 거절했습니다 — 글을 따로 옮겨 두세요.";

export type StockMemoStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

/** 종목코드 한 개당 칸 한 개. 코드가 없으면 `null` — ⟪어느 종목인지 모르면 안 적는다⟫. */
export function stockMemoKey(code: string | null | undefined): string | null {
  const c = typeof code === "string" ? code.trim() : "";
  if (!c) return null;
  return `${STOCK_MEMO_STORAGE_PREFIX}${c}`;
}

/**
 * 적어 둔 메모를 되찾는다. 없으면 ★빈 글자★ 다 —
 * ⟪남의 노트⟫ 를 기본값으로 세우지 않는다(종전 결함 ⑴).
 */
export function loadStockMemo(
  store: StockMemoStore | null | undefined,
  code: string | null | undefined,
): string {
  const key = stockMemoKey(code);
  if (!store || !key) return "";
  try {
    const raw = store.getItem(key);
    return typeof raw === "string" ? raw : "";
  } catch {
    return "";
  }
}

export type StockMemoSaveResult = {
  /** 적혔는가. 브라우저가 거절하면 `false`. */
  ok: boolean;
  /** 화면이 그대로 적을 말. 적을 것이 없으면 `''`(0픽셀). */
  note: string;
  /** 지운 회인가(빈 글자로 저장). */
  cleared: boolean;
};

/**
 * 메모를 적어 둔다.
 *  · 빈 글자(공백만)는 ⟪지우기⟫ 로 본다 — 빈 칸을 남겨 두지 않는다.
 *  · 종목코드가 없으면 적을 곳이 없으므로 ★거절을 숨기지 않는다★.
 *  · 브라우저가 던지면 ⟪저장됨⟫ 이라고 적지 않는다(§178).
 */
export function saveStockMemo(
  store: StockMemoStore | null | undefined,
  code: string | null | undefined,
  text: string | null | undefined,
): StockMemoSaveResult {
  const body = typeof text === "string" ? text : "";
  const cleared = body.trim() === "";
  const key = stockMemoKey(code);
  if (!store || !key) {
    return { ok: false, note: STOCK_MEMO_FAILED_TEXT, cleared };
  }
  try {
    if (cleared) store.removeItem(key);
    else store.setItem(key, body);
  } catch {
    return { ok: false, note: STOCK_MEMO_FAILED_TEXT, cleared };
  }
  return {
    ok: true,
    note: cleared ? STOCK_MEMO_CLEARED_TEXT : STOCK_MEMO_SAVED_TEXT,
    cleared,
  };
}
