/**
 * futuresAccount.ts — 웹 선물 매매화면의 ★포지션·잔고★ 가 ⟪물어본 결과⟫ 만 적게 한다.
 *
 * ★왜 있는가(§178 · 2026-10-15 에 소스와 ⟪운영 403 실측⟫ 으로 셌다 · 추측 0건)★
 *  ⑴ ★두 호출이 토큰을 0건 싣고 있었다★ `FuturesTrading.tsx` 에 `Authorization`·
 *     `token`·`authFetch` 가 ★0건★ 이었다(`grep` 으로 셌다). 그런데 두 라우트는
 *     전부 `Depends(get_current_user)` 다(`futures.py` `get_positions`·
 *     `get_futures_balance`). 운영에서 직접 쟀다(2026-10-15) ::
 *       `GET https://api.krai.co.kr/api/futures/positions?exchange=bybit` ·
 *       `.../balance?exchange=bybit` → ★둘 다 HTTP 403 `{"detail":"Not authenticated"}`★
 *  ⑵ ★화면은 그 실패를 ⟪값⟫ 으로 바꿔 적었다★ `if (posRes.ok)` 가 거짓이라 포지션은
 *     초기값 `[]` 에 남아 ★「포지션 없음」★ 이 됐다 — ⟪물어보지 못한 것⟫ 과 ⟪정말로
 *     없는 것⟫ 이 ★같은 글자★ 였다. 「계좌 요약」 은 잔고·사용중·가용 셋 다 `-` 였고,
 *     그 `-` 역시 ⟪0원⟫ 인지 ⟪못 물어봤다⟫ 인지 가릴 길이 0개였다.
 *  ⑶ ★그 문을 열면 ⟪가짜 5,000 USDT⟫ 가 기다리고 있었다★ 같은 라우트의
 *     `_get_adapter` 는 어댑터를 **키 없이** 만들어 `_mock` 이 언제나 True 라,
 *     `get_balance()` 가 `MOCK_BALANCE`(`total 5,000` · `free 4,823.45`)를 돌려준다.
 *     토큰만 싣고 끝냈다면 그 수가 ★고객의 잔고라는 이름으로★ 화면에 섰다 —
 *     그래서 백엔드가 `source:"none"` + `reason` 으로 ⟪못 얻었다⟫ 를 내게 같이 고쳤고,
 *     이 파일이 그 규약을 읽는다.
 *  ⑷ ★게다가 그 수는 화면을 죽일 수 있었다★ 종전 화면은 `bal.total` 을 ⟪수⟫ 로 알고
 *     `.toFixed(2)` 를 불렀다. ccxt 통일 잔고의 `total` 은 ★통화별 객체★
 *     (`{"USDT": 5000.0}`)다 — 객체에 `.toFixed` 는 ★없다★(화면이 하얗게 죽는다).
 *     아래 `usdtAmount` 가 ⟪수⟫ 와 ⟪통화별 객체⟫ 를 둘 다 읽어 그 길을 닫는다.
 *
 * ★이 파일이 지키는 것★
 *  ⒜ ⟪물어보지 못했다⟫ 와 ⟪물어봤고 0개다⟫ 를 ★다른 글자★ 로 적는다.
 *  ⒝ 못 얻은 이유를 갈라 적는다 — ⟪불러오는 중⟫·⟪로그인이 필요하다⟫·
 *     ⟪서버가 말한 사유(키 없음 등)⟫·⟪읽지 못한 응답⟫.
 *  ⒞ 수가 아닌 것을 수로 적지 않는다 — 읽어내지 못하면 ★사유를 적는다★.
 *  ⒟ 고객 화면에 거래소 영문 코드를 적지 않는다(`localizeExchangeCode` 한 벌을 쓴다).
 *  ⒠ ★주문 경로는 한 글자도 건드리지 않는다★ 주문은 실자금이 나가는 길이라
 *     ⟪소유자 확인⟫ 이 먼저다 — 이 파일에 주문 관련 함수가 ★0개★ 인 것이 그 약속이다.
 */

import { localizeExchangeCode, UNKNOWN_TEXT } from "./futuresTickers.ts";

/** 계좌 질문의 답. `known` 이 거짓이면 화면은 `note` 를 적는다(값을 적지 않는다). */
export interface AccountAnswer<T> {
  known: boolean;
  value: T | null;
  note: string;
}

export const ACCOUNT_LOADING_NOTE = "선물 계좌를 불러오는 중입니다…";
export const ACCOUNT_LOGIN_NOTE = "로그인하면 이 거래소의 선물 계좌를 불러옵니다.";
/** 사유를 알아내지 못한 실패. ★지어내지 않는다★(§178) */
export const ACCOUNT_FAIL_NOTE = "선물 계좌를 불러오지 못했습니다. 잠시 후 다시 시도됩니다.";
/** 응답은 받았지만 잔고를 읽어내지 못한 회. ⟪0원⟫ 이라고 적지 않는다. */
export const BALANCE_SHAPE_NOTE = "선물 계좌 잔고를 읽지 못했습니다 (응답 형식을 알 수 없습니다).";
/** ★물어봤고 정말로 0개인 회★ — ⟪물어보지 못한 회⟫ 와 다른 말이다. */
export const POSITIONS_EMPTY_NOTE = "열린 포지션이 없습니다.";

function gap<T>(note: string): AccountAnswer<T> {
  return { known: false, value: null, note };
}

/**
 * HTTP 상태가 ⟪답을 못 얻은 이유⟫ 를 말하는가. 말하면 그 글자, 아니면 `null`.
 *
 * ★401·403 을 ⟪로그인⟫ 으로 갈라 적는다★ 운영 실측이 바로 이 둘이었다(403).
 * 영문 `detail`("Not authenticated")을 그대로 적지 않는다 — 고객이 읽는 글자다.
 */
export function accountHttpNote(status: number): string | null {
  if (status === 401 || status === 403) return ACCOUNT_LOGIN_NOTE;
  if (status >= 200 && status < 300) return null;
  return `선물 계좌를 불러오지 못했습니다 (HTTP ${status}).`;
}

/** 서버가 `source:"none"`·`available:false` 로 ⟪못 얻었다⟫ 를 말한 회의 사유. */
function serverGapNote(o: Record<string, unknown>): string | null {
  if (o.available === false || o.source === "none") {
    const r = typeof o.reason === "string" ? o.reason.trim() : "";
    return r ? localizeExchangeCode(r) : ACCOUNT_FAIL_NOTE;
  }
  return null;
}

/** 거래소가 말한 증거금 모드. ★안 말한 회는 `null` 이다★(바이비트가 그렇다). */
export type PositionMarginMode = "cross" | "isolated" | null;

export interface FuturesPositionRow {
  symbol: string;
  side: "long" | "short";
  /**
   * 수량. ★이 칸만 `number` 로 둔다 — 0 이 올 수 없다★
   * 백엔드가 `ccxt_adapter.py:272` 에서
   * `[p for p in raw if float(p.get("contracts", 0) or 0) != 0]` 로
   * ⟪수량 0·`None`⟫ 을 ★걸러서★ 내려주므로, 화면에 닿는 줄은 언제나 0 이 아니다.
   * (그래서 이 칸은 ⟪고치지 않았다⟫ — 없는 문제를 만들지 않는다 · §178)
   */
  contracts: number;
  /** 거래소가 준 진입가. ★안 준 회는 `null`★ (`omit_zero` → `None`). */
  entryPrice: number | null;
  /** 거래소가 준 마크가. ★안 준 회는 `null`★ (`omit_zero` → `None`). */
  markPrice: number | null;
  /**
   * 거래소가 준 청산가. ★안 준 회는 `null` 이다 — `0` 이 아니다★
   * (ccxt 가 `None` 을 주는 회가 실재한다 — 아래 `positionLiquidationView` 주석).
   */
  liquidationPrice: number | null;
  /**
   * 거래소가 준 미실현 손익. ★안 준 회는 `null` 이다 — `0` 이 아니다★
   *
   * ★0 과 ⟪모름⟫ 을 가르는 길이 있다 — 그래서 `null` 로 둘 수 있다★
   * 바이비트는 통일 칸을 `omit_zero` 로 내려 ⟪진짜 0⟫ 까지 `None` 이 된다.
   * 그대로 `null` 로 적으면 ★방금 진입한 포지션의 사실인 0 이 「—」 로 사라진다★.
   * 그래서 파서가 거래소 원본(`info`)의 같은 칸을 한 번 더 읽는다 —
   * `"0"` 이면 ⟪사실인 0⟫ 이고, `""`·없음이면 ⟪모름⟫ 이다(아래 `rawPnlOf`).
   */
  unrealizedPnl: number | null;
  /** 거래소가 준 레버리지. ★안 준 회는 `null`★ — ccxt 자신이 그 갈래를 갖고 있다. */
  leverage: number | null;
  /** 거래소가 말한 증거금 모드. ★바이비트는 ⟪언제나⟫ 안 말한다 → `null`★ */
  marginMode: PositionMarginMode;
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** ⟪가격으로 쓸 수 있는 수⟫ 만 통과. 0·음수·NaN·빈값은 ★값이 아니다★ → `null`. */
function posNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * ⟪손익으로 쓸 수 있는 수⟫ 만 통과. ★0 도 음수도 값이다★ — 가격과 다르다.
 * `null`·`undefined`·빈 글자·수가 아닌 것만 ★값이 아니다★ → `null`.
 */
function pnlNum(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "string" && v.trim() === "") return null;
  if (typeof v === "boolean") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * 거래소 ⟪원본⟫(`info`)에 적힌 미실현 손익. 통일 칸이 `null` 인 회에만 읽는다.
 *
 * ★지어내는 것이 아니다★ 여기서 읽는 수는 ccxt 가 통일 칸을 만들 때 쓴 ★바로 그 칸★
 * 이다(아래 대조). 다만 ccxt 가 중간에서 `omit_zero` 로 ⟪0 을 지운다⟫ ::
 *   · 바이비트 `bybit.py:6535` `unrealisedPnl = self.omit_zero(self.safe_string(
 *     position, 'unrealisedPnl'))` → `omit_zero`(`base/exchange.py:1994`)는
 *     `''` 뿐 아니라 ★`float(x) == 0` 인 것까지 `None`★ 으로 바꾼다.
 *     ⇒ 통일 칸만 보면 ⟪진짜 0⟫ 과 ⟪안 줬다⟫ 가 ★같은 `null`★ 이다.
 *   · 그런데 원본은 그 둘을 가른다 — 같은 파일의 응답 예시가
 *     `"unrealisedPnl": "0"`(`:3425`·`:3640`) 과 `"unrealisedPnl": ""`(`:6347`·`:6446`)
 *     로 ★둘 다★ 있다.
 * 백엔드는 ccxt 포지션 딕셔너리를 그대로 싣고(`ccxt_adapter.py:270` ·
 * `futures.py:282`) ccxt 는 `'info': position` 을 언제나 함께 담으므로,
 * 그 원본이 화면까지 온다.
 *
 * 읽는 칸 — 거래소마다 이름이 다르다(설치된 ccxt 4.5.64 로 쟀다) ::
 *   바이비트 `unrealisedPnl` · 바이낸스 `unrealizedProfit`(`binance.py:9856`)·
 *   `unRealizedProfit`(`:10068`)· 옵션 `unrealizedPNL`(`:10478`) · OKX `upl`(`okx.py:5933`).
 */
function rawPnlOf(info: unknown): number | null {
  if (!info || typeof info !== "object") return null;
  const o = info as Record<string, unknown>;
  for (const key of ["unrealisedPnl", "unrealizedProfit", "unRealizedProfit", "unrealizedPNL", "upl"]) {
    const n = pnlNum(o[key]);
    if (n !== null) return n;
  }
  return null;
}

/**
 * ccxt 가 말한 증거금 모드를 ⟪아는 둘⟫ 로만 좁힌다. 그 밖은 ★`null`★ 이다.
 *
 * ★지어내지 않는다★ 종전 화면은 `marginMode === "cross" ? "교차" : "격리"` 였다 —
 * 즉 ⟪모른다⟫ 가 ★「격리」★ 로 적혔다. 바이비트는 `parse_position` 이
 * `'marginMode': None,  # tradeMode was deprecated`(설치된 `bybit.py`) 라
 * ★단 한 번도★ 이 칸을 주지 않으므로, 바이비트 고객의 ⟪교차⟫ 포지션은 종전에
 * ★전부 「격리」 라고 적혔다★.
 */
function marginModeOf(v: unknown): PositionMarginMode {
  const s = String(v ?? "").trim().toLowerCase();
  if (s === "cross") return "cross";
  if (s === "isolated") return "isolated";
  return null;
}

/**
 * `/api/futures/positions` 응답을 ⟪줄⟫ 과 ⟪사유⟫ 로 가른다.
 *
 * ★빈 목록도 ⟪답⟫ 이다★ 서버가 `available:true` 로 0개를 말한 회는 `known:true` ·
 * 빈 배열이다 — 화면이 「열린 포지션이 없습니다」 를 적을 수 있는 유일한 회다.
 */
export function parseFuturesPositions(data: unknown): AccountAnswer<FuturesPositionRow[]> {
  if (!data || typeof data !== "object") return gap(ACCOUNT_FAIL_NOTE);
  const o = data as Record<string, unknown>;
  const serverGap = serverGapNote(o);
  if (serverGap) return gap(serverGap);
  if (!Array.isArray(o.positions)) return gap(ACCOUNT_FAIL_NOTE);
  const rows: FuturesPositionRow[] = [];
  for (const raw of o.positions) {
    if (!raw || typeof raw !== "object") continue;
    const p = raw as Record<string, unknown>;
    const symbol = typeof p.symbol === "string" ? p.symbol : "";
    if (!symbol) continue;
    rows.push({
      symbol,
      side: p.side === "short" ? "short" : "long",
      contracts: num(p.contracts),
      entryPrice: posNum(p.entryPrice),
      markPrice: posNum(p.markPrice),
      liquidationPrice: posNum(p.liquidationPrice),
      unrealizedPnl: pnlNum(p.unrealizedPnl) ?? rawPnlOf(p.info),
      leverage: posNum(p.leverage),
      marginMode: marginModeOf(p.marginMode),
    });
  }
  return { known: true, value: rows, note: "" };
}

export interface FuturesBalance {
  total: number;
  used: number;
  free: number;
}

/**
 * 잔고 칸 하나를 ⟪수⟫ 로 읽는다. 못 읽으면 `null`(0 이 아니다).
 *
 * ★두 모양을 다 읽는다★ ccxt 통일 잔고는 `total` 을 ★통화별 객체★ 로 주고
 * (`{"USDT": 5000.0}`), 거래소 원본(`info`)은 `totalWalletBalance` 처럼 ⟪수⟫ 로 준다.
 * 종전 화면은 앞쪽을 수로 알고 `.toFixed(2)` 를 불러 ★화면이 죽을 길★ 이 있었다.
 */
export function usdtAmount(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  if (v && typeof v === "object") {
    const n = Number((v as Record<string, unknown>).USDT);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * `/api/futures/balance` 응답을 ⟪세 수⟫ 와 ⟪사유⟫ 로 가른다.
 *
 * 읽는 순서 ⑴ 통화별 묶음 `balance.USDT.{free,used,total}` (ccxt 통일 모양)
 *          ⑵ 꼭대기 `balance.{total,used,free}` (수 또는 통화별 객체)
 *          ⑶ 거래소 원본 `totalWalletBalance`·`totalInitialMargin`
 * ★`total` 을 못 읽은 회는 ⟪0⟫ 이 아니라 ⟪사유⟫ 다★
 */
export function parseFuturesBalance(data: unknown): AccountAnswer<FuturesBalance> {
  if (!data || typeof data !== "object") return gap(ACCOUNT_FAIL_NOTE);
  const o = data as Record<string, unknown>;
  const serverGap = serverGapNote(o);
  if (serverGap) return gap(serverGap);
  const bal = o.balance;
  if (!bal || typeof bal !== "object") return gap(BALANCE_SHAPE_NOTE);
  const b = bal as Record<string, unknown>;
  const perCcy = (b.USDT && typeof b.USDT === "object" ? b.USDT : {}) as Record<string, unknown>;

  const pick = (key: "total" | "used" | "free", fallback?: unknown): number | null => {
    const fromCcy = usdtAmount(perCcy[key]);
    if (fromCcy !== null) return fromCcy;
    const fromTop = usdtAmount(b[key]);
    if (fromTop !== null) return fromTop;
    return usdtAmount(fallback);
  };

  const total = pick("total", b.totalWalletBalance);
  if (total === null) return gap(BALANCE_SHAPE_NOTE);
  const used = pick("used", b.totalInitialMargin);
  const free = pick("free");
  // ★없는 수를 만들지 않는다★ `used` 를 모르면 ⟪가용 = 전체⟫ 라고 적지 않는다 —
  //   `free` 를 직접 받은 회에만 그 수를 쓰고, 둘 다 있으면 서버 값을 그대로 쓴다.
  if (used === null && free === null) return gap(BALANCE_SHAPE_NOTE);
  const usedNum = used !== null ? used : total - (free as number);
  const freeNum = free !== null ? free : total - (used as number);
  return { known: true, value: { total, used: usedNum, free: freeNum }, note: "" };
}

export interface FuturesBalanceView {
  known: boolean;
  totalText: string;
  usedText: string;
  freeText: string;
  /** `known` 이 거짓인 회에 ★그 자리에 적을 한 줄★. 참이면 빈 글자다. */
  note: string;
}

/** 「계좌 요약」 세 칸의 글자. 답이 없으면 세 칸 모두 `—` 이고 사유를 따로 적는다. */
export function futuresBalanceView(ans: AccountAnswer<FuturesBalance> | null | undefined): FuturesBalanceView {
  const v = ans && ans.known ? ans.value : null;
  if (!v) {
    return {
      known: false,
      totalText: UNKNOWN_TEXT,
      usedText: UNKNOWN_TEXT,
      freeText: UNKNOWN_TEXT,
      note: (ans && ans.note) || ACCOUNT_LOADING_NOTE,
    };
  }
  const t = (n: number) => n.toFixed(2);
  return { known: true, totalText: t(v.total), usedText: t(v.used), freeText: t(v.free), note: "" };
}

/**
 * 포지션 목록이 비어 있는 회에 ★그 자리에 적을 한 줄★.
 *
 * ★이 함수가 이 회차의 몸통이다★ 종전에는 이 자리가 ⟪무조건⟫ 「포지션 없음」 이어서,
 * 운영에서 403 으로 ★한 번도 물어보지 못한 회⟫ 까지 「없음」 이라고 적었다.
 */
export function positionsEmptyNote(ans: AccountAnswer<FuturesPositionRow[]> | null | undefined): string {
  if (!ans) return ACCOUNT_LOADING_NOTE;
  return ans.known ? POSITIONS_EMPTY_NOTE : ans.note;
}

// ── 포지션 줄의 ⟪청산가⟫·⟪청산까지⟫ — 거래소가 안 준 회에 0 을 적지 않는다 ────────
//
// ★왜 있는가(§178 · 2026-10-17 에 ⟪설치된 ccxt 소스⟫ 로 쟀다 · 추측 0건)★
//   BACKLOG 의 조각 `ᵈʳᵛ-ᶠᵘᵗˡⁱᑫᶻᵉʳᵒ ㊁` 가 「⟪실제로 null 이 오는가⟫ 를 먼저 재라 ·
//   0 이 온다고 확인되면 그때 고쳐라」 로 남겨 둔 자리다. ★쟀다 · 온다★ ::
//   ⑴ 백엔드는 ccxt 포지션을 ⟪그대로⟫ 내려준다 — `ccxt_adapter.py:270`
//      `raw = await self.exchange.fetch_positions(symbols)` → 수량 0만 걸러서 반환하고
//      `futures.py:282` 가 `{"positions": positions}` 로 그 딕셔너리를 그대로 싣는다.
//   ⑵ ★ccxt 4.5.64(이 저장소 `.venv` 에 설치된 그 버전)가 `None` 을 낸다★ ::
//      · 바이비트 `bybit.py:6544` `liquidationPrice = self.omit_zero(self.safe_string(
//        position, 'liqPrice'))` — `omit_zero`(`base/exchange.py:1994`)는 `''`·`'0'` 을
//        ★`None` 으로★ 바꾼다. 그리고 바이비트 응답 예시 자신이 `"liqPrice":""` 다
//        (같은 파일 `:6407`·`:9117`·`:9168`).
//      · 바이낸스 `binance.py:10070` 도 같은 `omit_zero` 다(`liquidationPrice: "0"` →
//        `None`) · 옵션 포지션(`parse_option_position`)은 `:10490` 에서 ★무조건 `None`★.
//      · OKX `okx.py:5955` `safe_number(position, 'liqPx')` — `liqPx` 가 `''` 면 `None`.
//      ⟹ ★교차 증거금·청산가 미산출 포지션에서 JSON `null` 이 그대로 화면에 온다★.
//   ⑶ ★그런데 화면은 그 `null` 을 0 으로 바꿔 적었다★ 종전 `liquidationPrice:
//      num(p.liquidationPrice)` 가 `null → 0` 이고, 포지션 줄이
//      `pos.liquidationPrice.toFixed(1)` → ★「청산가 0.0」★,
//      `((markPrice - 0) / markPrice) * 100` → ★「청산까지 100.0%」★ 을 적었다.
//      레버리지 화면에서 그 두 수는 ⟪청산 위험이 없다⟫ 로 읽힌다 — 같은 화면의
//      예상 청산가 카드는 2026-10-16 에 이미 이 병을 닫았는데(`e8ba9327f`)
//      ★포지션 줄만★ 그 잣대 밖에 있었다.
//
// ★지어내지 않는다★ 거래소가 안 준 청산가를 이 앱이 ⟪추정해 채우지 않는다⟫ —
//   카드의 추정식(유지증거금 0.5% 가정)은 ⟪고객이 넣은 지정가⟫ 로 미리 보는 값이고,
//   열려 있는 실제 포지션의 청산가는 거래소가 다른 포지션의 증거금까지 함께 세어
//   정한다. 그래서 ★`—` 와 사유★ 를 적고 거래소 화면을 가리킨다.

/** 거래소가 청산가를 안 준 회(격리 등). ⟪0⟫ 이라고 적지 않는다. */
export const POSITION_LIQ_UNKNOWN_NOTE =
  "이 포지션의 청산가를 거래소가 내려주지 않았습니다 — 거래소 화면에서 확인해 주세요.";

/** ★교차 증거금★ 회의 사유. 그 회가 `null` 이 오는 가장 흔한 까닭이다. */
export const POSITION_LIQ_CROSS_NOTE =
  "교차 증거금 포지션은 거래소가 청산가를 내려주지 않는 경우가 있습니다 — 거래소 화면에서 확인해 주세요.";

/** 「청산가」 라벨 툴팁. 두 사유가 같은 자리를 가리킨다는 것을 적는다. */
export const POSITION_LIQ_TITLE =
  "거래소가 내려준 청산가입니다 — 받지 못한 회에는 수를 적지 않고 사유를 적습니다.";

export interface PositionLiquidationView {
  /** 거래소가 청산가를 ★실제로 줬는가★. 거짓이면 두 칸이 `—` 다. */
  known: boolean;
  /** 「청산가」 칸. 아는 회는 ★종전과 같은 꼴★(`toFixed(1)`)이다. */
  priceText: string;
  /** 「청산까지」 칸(`%` 포함). 청산가나 마크가를 모르면 `—` 다. */
  distText: string;
  /** 모르는 회에 적을 한 줄. 아는 회는 `''` 라 ★0픽셀★ 이다. */
  note: string;
}

/**
 * 포지션 줄의 청산가 두 칸.
 *
 * ★판정과 글자를 같은 한 벌에서 낸다★ 갈라지면 화면이 또 0 을 청산가로 적는다.
 *
 * @param liquidationPrice 거래소가 준 청산가. `null`·0·음수는 ★값이 아니다★.
 * @param markPrice        거리(%)를 세는 바탕. 값이 아니면 거리만 `—` 다.
 * @param marginMode       `cross` 면 ⟪교차라서 안 올 수 있다⟫ 는 사유를 적는다.
 */
export function positionLiquidationView(
  liquidationPrice: unknown,
  markPrice: unknown,
  marginMode?: unknown,
): PositionLiquidationView {
  const liq = posNum(liquidationPrice);
  if (liq === null) {
    const cross = String(marginMode ?? "").trim().toLowerCase() === "cross";
    return {
      known: false,
      priceText: UNKNOWN_TEXT,
      distText: UNKNOWN_TEXT,
      note: cross ? POSITION_LIQ_CROSS_NOTE : POSITION_LIQ_UNKNOWN_NOTE,
    };
  }
  const priceText = liq.toFixed(1);
  const mark = posNum(markPrice);
  if (mark === null) {
    // 청산가는 아는데 마크가를 못 받은 회 — 거리를 ⟪100%⟫ 라고 적지 않는다.
    return { known: true, priceText, distText: UNKNOWN_TEXT, note: "" };
  }
  return {
    known: true,
    priceText,
    distText: `${(((mark - liq) / mark) * 100).toFixed(1)}%`,
    note: "",
  };
}

// ── 포지션 줄의 ⟪증거금 모드⟫·⟪진입가⟫·⟪마크가⟫·⟪레버리지⟫ ────────────────────
//
// ★왜 있는가(§178 · 2026-10-17 에 ⟪설치된 ccxt 4.5.64 소스⟫ 로 쟀다 · 추측 0건)★
//   BACKLOG 조각 `ᵈʳᵛ-ᶠᵘᵗˡⁱᑫᶻᵉʳᵒ ㊁-2` 가 「같은 줄의 ⟪다른 칸⟫(`entryPrice`·
//   `markPrice`·`contracts`·`leverage`)은 아직 `num()`(=`null → 0`)이다 —
//   ★집기 전에 재라★ · ccxt 가 그 넷에도 `None` 을 내는지 세고 ★내지 않는다면
//   고치지 마라★」 로 남겨 둔 자리다. ★넷을 다 쟀다★ ::
//   ⒜ `marginMode` → ★바이비트는 ⟪언제나⟫ `None` 이다★
//      `bybit.py` `parse_position` 의 반환이 `'marginMode': None,  # tradeMode was
//      deprecated` 다(조건 없는 리터럴). OKX 는 `mgnMode`(`okx.py`), 바이낸스는
//      `marginType`/`isolatedMargin` 으로 ⟪실값⟫ 을 준다 ⇒ 네 탭 가운데
//      ★바이비트 탭만 이 칸이 구조적으로 비어 있다★.
//   ⒝ `markPrice` → ★`None` 이 온다★ 바이낸스 `parse_position_risk` 가
//      `markPrice = self.parse_number(self.omit_zero(self.safe_string(position,
//      'markPrice')))` 다 — `omit_zero`(`base/exchange.py:1994`)가 `''`·`'0'` 을
//      `None` 으로 바꾼다. 바이비트는 `safe_string(position,'markPrice')` 인데
//      그 파일의 응답 예시 하나(linear swap)에 ★`markPrice` 키 자체가 없다★.
//   ⒞ `entryPrice` → ★`None` 이 온다★ 바이비트가
//      `self.omit_zero(self.safe_string_n(position, ['entryPrice','avgPrice',
//      'avgEntryPrice']))` 다(⒝ 와 같은 `omit_zero`).
//   ⒟ `leverage` → ★`None` 이 온다★ 바이낸스 `parse_position_risk` 자신이
//      `leverageString = self.safe_string(position, 'leverage')` 뒤에
//      `if leverageString is not None: … else: initialMarginString =
//      self.safe_string(position, 'initialMargin')` 라는 ★없을 때의 갈래★ 를
//      갖고 있다 — 라이브러리가 ⟪안 올 수 있다⟫ 를 스스로 적어 둔 칸이다.
//   ⒠ `contracts` → ★0 이 올 수 없다 · 고치지 않았다★ 백엔드가
//      `ccxt_adapter.py:272` 에서 수량 0·`None` 을 ★걸러서★ 내려준다.
//
// ★종전에 화면이 적던 것(그래서 이 한 벌이 있다)★
//   `{pos.leverage}x` → ★「0x」★ · `{pos.entryPrice.toFixed(1)}` → ★「0.0」★ ·
//   `{pos.markPrice.toFixed(1)}` → ★「0.0」★ ·
//   `pos.marginMode === "cross" ? "교차" : "격리"` → ★모르는 회가 「격리」★.
//   레버리지 화면에서 「0x · 격리」 는 ⟪위험이 거의 없다⟫ 로 읽힌다 — 교차 포지션은
//   계좌 전체가 담보라 그 반대다.

/** 거래소가 증거금 모드를 안 말한 회의 배지 글자. ⟪격리⟫ 라고 단정하지 않는다. */
export const POSITION_MARGIN_UNKNOWN_TEXT = "증거금 모드 미수신";

/** 「증거금 모드」 배지 툴팁(아는 회·모르는 회 공용). */
export const POSITION_MARGIN_TITLE =
  "거래소가 내려준 증거금 모드입니다 — 받지 못한 회에는 모드를 단정하지 않습니다 (바이비트는 이 값을 내려주지 않습니다).";

/** 「진입가」·「마크가」 라벨 툴팁. 0 을 수로 적지 않는다는 약속을 적는다. */
export const POSITION_PRICE_TITLE =
  "거래소가 내려준 값입니다 — 받지 못한 회에는 수를 적지 않고 `—` 를 적습니다.";

/** 「레버리지」 배지 툴팁. */
export const POSITION_LEVERAGE_TITLE =
  "거래소가 내려준 레버리지입니다 — 받지 못한 회에는 배수를 단정하지 않습니다.";

export interface PositionMarginModeView {
  /** 거래소가 ★실제로 말했는가★. 거짓이면 배지가 ⟪모른다⟫ 를 적는다. */
  known: boolean;
  /** 배지 글자. 아는 회는 ★종전과 같은 두 글자★(「교차」·「격리」)다. */
  text: string;
  /** 배지 툴팁(아는 회에도 붙는다 — 같은 약속을 가리킨다). */
  title: string;
}

/** 포지션 줄의 ⟪증거금 모드⟫ 배지. 판정과 글자를 같은 한 벌에서 낸다. */
export function positionMarginModeView(marginMode: unknown): PositionMarginModeView {
  const mode = marginModeOf(marginMode);
  if (mode === null) {
    return { known: false, text: POSITION_MARGIN_UNKNOWN_TEXT, title: POSITION_MARGIN_TITLE };
  }
  return { known: true, text: mode === "cross" ? "교차" : "격리", title: POSITION_MARGIN_TITLE };
}

/**
 * 포지션 줄의 ⟪가격⟫ 한 칸(진입가·마크가). 값이 아니면 `—` 다.
 *
 * ★아는 회는 종전과 한 자리도 다르지 않다★ 꼴이 `toFixed(1)` 그대로다.
 */
export function positionPriceText(v: unknown): string {
  const n = posNum(v);
  return n === null ? UNKNOWN_TEXT : n.toFixed(1);
}

/** 포지션 줄의 ⟪레버리지⟫ 배지 글자. 모르면 ★「0x」 가 아니라 `—`★ 다. */
export function positionLeverageText(v: unknown): string {
  const n = posNum(v);
  return n === null ? UNKNOWN_TEXT : `${n}x`;
}

// ── 포지션 줄의 ⟪미실현 손익⟫ 과 머리줄의 ⟪합계⟫ ──────────────────────────────
//
// ★왜 있는가(§178 · 2026-10-17 에 ⟪설치된 ccxt 4.5.64 소스⟫ 로 쟀다 · 추측 0건)★
//   BACKLOG 조각 `ᵈʳᵛ-ᶠᵘᵗˡⁱᑫᶻᵉʳᵒ ㊁-2-2` 가 ★「집기 전에 ⟪합계를 어떻게 적을지⟫ 를
//   먼저 정해야 한다」★ 로 남겨 둔 자리다. 그 까닭은 둘이었다 ::
//     ⑴ ⟪손익 0원⟫ 은 ★사실인 회가 있다★(방금 진입한 포지션) — 그래서 `null` 이
//        왔다고 무턱대고 `—` 로 바꾸면 ★그것이 새 거짓말★ 이다.
//     ⑵ 머리줄 합계가 `rows.reduce((s,p) => s + p.unrealizedPnl, 0)` 라서, 못 받은
//        줄의 0 을 그대로 더했다 — ⟪일부만 아는 회⟫ 가 ⟪전부 아는 수⟫ 처럼 적혔다.
//
// ★⑴ 을 어떻게 풀었나 — 0 과 ⟪모름⟫ 을 ⟪원본⟫ 으로 가른다★
//   바이비트는 통일 칸을 `omit_zero` 로 내려 ★진짜 0 까지 `None`★ 이 된다
//   (`bybit.py:6535`). 그 하나만 보면 둘을 가를 길이 0개다. 그래서 파서가
//   거래소 원본 `info.unrealisedPnl` 을 한 번 더 읽는다(`rawPnlOf`) —
//   `"0"` 이면 ⟪사실인 0⟫ 이라 ★종전처럼 「+0.00 USDT」 를 적고★,
//   `""`·없음이면 ⟪모름⟫ 이라 `—` 를 적는다. ⟪지어낸 수는 0개⟫ 다.
//
// ★⑵ 를 어떻게 적기로 정했나 — ⟪센 줄의 합⟫ 과 ⟪못 센 줄 수⟫ 를 함께 적는다★
//   고를 수 있던 셋을 적어 둔다(다음 회차가 다시 고민하지 않게) ::
//     ⒜ 하나라도 모르면 합계를 통째로 `—` 로 — ⟪아는 수까지 숨긴다⟫. 버렸다.
//     ⒝ 모르는 줄을 0 으로 더한다 — ★종전 거짓말 그대로★. 버렸다.
//     ⒞ ⟪아는 줄만 더한 수⟫ + ★「미수신 N건」★ 을 ⟪같은 자리에⟫ 적는다. ← 골랐다.
//   ⒞ 는 합계를 ⟪전부 아는 수⟫ 로 읽히게 두지 않으면서 아는 만큼은 보여 준다.
//   ★한 줄도 못 센 회★(모든 줄이 미수신)는 더할 것이 0개라 ⒜ 와 같아진다 — `—` 다.
//   ★포지션이 0개인 회★ 는 ⟪모르는 것이 0건⟫ 이라 종전처럼 「+0.00 USDT」 다
//   (열린 포지션이 없으면 미실현 손익이 0 인 것은 ⟪사실⟫ 이다).

/** 거래소가 미실현 손익을 안 준 회에 적을 한 줄. ⟪0달러⟫ 라고 적지 않는다. */
export const POSITION_PNL_UNKNOWN_NOTE =
  "이 포지션의 미실현 손익을 거래소가 내려주지 않았습니다 — 거래소 화면에서 확인해 주세요.";

/** 「미실현 손익」 라벨 툴팁(아는 회·모르는 회 공용). */
export const POSITION_PNL_TITLE =
  "거래소가 내려준 미실현 손익입니다 — 받지 못한 회에는 0 이라고 적지 않고 `—` 를 적습니다.";

/** 머리줄 합계 툴팁 — ⟪전부 아는 회⟫. */
export const POSITIONS_PNL_TOTAL_TITLE =
  "열린 포지션의 미실현 손익 합계입니다.";

/** 머리줄 합계 뒤에 붙는 ⟪못 센 줄⟫ 표시의 앞머리. */
export const POSITIONS_PNL_PARTIAL_PREFIX = "미수신";

export interface PositionPnlView {
  /** 거래소가 ★실제로 줬는가★. 거짓이면 수를 적지 않는다. */
  known: boolean;
  /** 손익 칸 글자. 아는 회는 ★종전과 같은 꼴★(`+0.00 USDT`)이다. */
  text: string;
  /** 아는 회에만 뜻이 있다 — 참이면 빨강, 거짓이면 파랑(종전 잣대 그대로). */
  positive: boolean;
  /** 모르는 회에 적을 한 줄. 아는 회는 `''` 라 ★0픽셀★ 이다. */
  note: string;
}

/**
 * 포지션 줄의 ⟪미실현 손익⟫ 한 칸.
 *
 * ★아는 회는 종전과 한 글자도 다르지 않다★ 부호·`toFixed(2)`·` USDT` 그대로다.
 */
export function positionPnlView(v: unknown): PositionPnlView {
  const n = pnlNum(v);
  if (n === null) {
    return { known: false, text: UNKNOWN_TEXT, positive: false, note: POSITION_PNL_UNKNOWN_NOTE };
  }
  return { known: true, text: `${n >= 0 ? "+" : ""}${n.toFixed(2)} USDT`, positive: n >= 0, note: "" };
}

export interface PositionsPnlTotalView {
  /** 합계를 ⟪수로 적을 수 있는가⟫. 거짓이면 `text` 가 `—` 다. */
  known: boolean;
  /** 센 줄이 ⟪전부가 아닌가⟫. 참이면 화면이 `partialText` 를 나란히 적는다. */
  partial: boolean;
  /** 손익을 받은 줄 수. */
  knownCount: number;
  /** 손익을 못 받은 줄 수. */
  unknownCount: number;
  /** 합계 글자. 아는 회는 ★종전과 같은 꼴★, 한 줄도 못 센 회는 `—` 다. */
  text: string;
  /** 「미수신 N건」. 전부 아는 회는 `''` 라 ★0픽셀★ 이다. */
  partialText: string;
  /** 색 잣대(아는 회에만 뜻이 있다). */
  positive: boolean;
  /** 합계 툴팁 — 몇 줄을 세고 몇 줄을 못 셌는지 그 자리에서 말한다. */
  title: string;
}

/**
 * 머리줄 ⟪포지션 현황⟫ 의 손익 합계.
 *
 * ★못 받은 줄의 0 을 더하지 않는다★ 그 0 은 ⟪수⟫ 가 아니라 ⟪모름⟫ 이었다.
 * 대신 ⟪센 줄의 합⟫ 을 적고 그 옆에 ⟪못 센 줄 수⟫ 를 적는다.
 */
export function positionsPnlTotalView(
  rows: ReadonlyArray<{ unrealizedPnl: number | null }> | null | undefined,
): PositionsPnlTotalView {
  const list = rows ?? [];
  const knowns = list.filter((r) => r.unrealizedPnl !== null) as { unrealizedPnl: number }[];
  const unknownCount = list.length - knowns.length;
  if (knowns.length === 0 && unknownCount > 0) {
    // 한 줄도 못 셌다 — 더할 것이 0개다. ⟪0 USDT⟫ 라고 적지 않는다.
    return {
      known: false,
      partial: true,
      knownCount: 0,
      unknownCount,
      text: UNKNOWN_TEXT,
      partialText: `${POSITIONS_PNL_PARTIAL_PREFIX} ${unknownCount}건`,
      positive: false,
      title: `열린 포지션 ${list.length}건의 미실현 손익을 거래소에서 받지 못해 합계를 적지 않습니다.`,
    };
  }
  const sum = knowns.reduce((s, r) => s + r.unrealizedPnl, 0);
  const text = `${sum >= 0 ? "+" : ""}${sum.toFixed(2)} USDT`;
  if (unknownCount === 0) {
    return {
      known: true,
      partial: false,
      knownCount: knowns.length,
      unknownCount: 0,
      text,
      partialText: "",
      positive: sum >= 0,
      title: POSITIONS_PNL_TOTAL_TITLE,
    };
  }
  return {
    known: true,
    partial: true,
    knownCount: knowns.length,
    unknownCount,
    text,
    partialText: `${POSITIONS_PNL_PARTIAL_PREFIX} ${unknownCount}건`,
    positive: sum >= 0,
    title: `열린 포지션 ${list.length}건 가운데 ${knowns.length}건만 더한 합계입니다 — 나머지 ${unknownCount}건은 거래소가 미실현 손익을 내려주지 않았습니다.`,
  };
}
