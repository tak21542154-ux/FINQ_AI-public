/**
 * cryptoCandles.ts — 코인 매매화면 캔들 차트가 ⟪서버가 실제로 주는 모양⟫ 을 읽고,
 * 못 읽은 회에는 ⟪빈 격자⟫ 가 아니라 사유를 적게 한다.
 *
 * ★왜 있는가(§178 · 2026-10-15 에 소스로 셌다)★
 *  `CryptoTrading.tsx` 는 캔들 응답을 `data.candles` 로 읽었다 ::
 *      if (data && Array.isArray(data.candles) && data.candles.length > 0) setCandles(data.candles)
 *  그런데 `GET /api/crypto/candles/{market}` 은 `response_model=List[CandleItem]`
 *  (`alpha-backend/app/api/routes/crypto.py:1582`) — ⟪껍데기 없는 배열⟫ 이다.
 *  `{"candles": [...]}` 는 ★다른 라우트★ 의 모양이다(`futures.py:354` ·
 *  `public_candles.py:1200`). ⇒ `data.candles` 가 늘 `undefined` 라 `setCandles` 가
 *  ★한 번도 불리지 않았고★, 캔들은 영원히 `[]` 였다.
 *
 *  그리고 `[]` 인 채로도 차트는 ⟪아무 말 없이⟫ 격자 세 줄만 그렸다
 *  (`Math.max(...[])` → `-Infinity` 라 축도 성립하지 않는다). 고객은 ⟪아직 받는 중⟫ 과
 *  ⟪못 받았다⟫ 와 ⟪이 거래소엔 없다⟫ 를 구별할 길이 0개였다.
 *
 * ★이 파일이 지키는 것★
 *  ⑴ 모양을 ⟪둘 다⟫ 받는다 — 실제 모양(배열)과, 옛 코드가 가정했던 `{candles:[]}`.
 *     서버가 어느 쪽을 주든 그림이 서야 한다(가정을 두 벌로 두지 않는다).
 *  ⑵ ⟪값이 아닌 것⟫ 은 봉이 아니다 — 숫자가 아니거나 0 이하인 가격은 버린다.
 *     0 을 가격으로 그리면 축이 통째로 무너진다.
 *  ⑶ 봉이 없으면 ★왜 없는지★ 를 낸다(그림으로 메우지 않는다).
 *  ⑷ ⟪요청한 주기⟫ 와 ⟪화면에 적는 이름표⟫ 를 ★같은 곳★ 에서 낸다. 종전 화면은
 *     이름표에 「1분봉」 을 박아 두고 요청에는 `interval` 을 ★안 실어★ 서버 기본값
 *     (`1d` = 일봉)을 받고 있었다 — 그려졌다 해도 이름표가 거짓이었다.
 */

/** 이 화면이 요청하는 캔들 주기. 이름표는 아래 `candleIntervalLabel` 이 낸다. */
export const CRYPTO_CANDLE_INTERVAL = "1m";

/** 요청하는 봉 수. 서버 상한은 200(`crypto.py` `count: le=200`). */
export const CRYPTO_CANDLE_COUNT = 100;

/** 백엔드가 받는 주기 코드 → 고객이 읽는 이름표. */
const INTERVAL_LABEL: Record<string, string> = {
  "1m": "1분봉",
  "3m": "3분봉",
  "5m": "5분봉",
  "15m": "15분봉",
  "30m": "30분봉",
  "1h": "1시간봉",
  "4h": "4시간봉",
  "1d": "일봉",
  "1w": "주봉",
  "1M": "월봉",
};

/** 모르는 주기는 ★지어내지 않고★ 코드를 그대로 적는다(§178). */
export function candleIntervalLabel(interval: string): string {
  return INTERVAL_LABEL[interval] ?? interval;
}

export interface CandleBar {
  open: number;
  high: number;
  low: number;
  close: number;
}

function bar(raw: unknown): CandleBar | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const open = r.open;
  const high = r.high;
  const low = r.low;
  const close = r.close;
  for (const v of [open, high, low, close]) {
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return null;
  }
  return {
    open: open as number,
    high: high as number,
    low: low as number,
    close: close as number,
  };
}

/**
 * 캔들 응답을 봉 목록으로 읽는다.
 *
 * 받는 모양 둘 :: ⒜ `[{open,high,low,close,...}, …]`(이 라우트가 실제로 주는 것) ·
 * ⒝ `{candles:[…]}`(옛 코드가 가정했던 것 · 형제 라우트들의 모양).
 * 읽을 수 없으면 ★빈 배열★ 이다 — 화면이 사유를 적는다.
 */
export function parseCandleList(raw: unknown): CandleBar[] {
  let list: unknown = raw;
  if (!Array.isArray(list) && typeof list === "object" && list !== null) {
    const wrapped = (list as Record<string, unknown>).candles;
    if (Array.isArray(wrapped)) list = wrapped;
  }
  if (!Array.isArray(list)) return [];
  const out: CandleBar[] = [];
  for (const item of list) {
    const b = bar(item);
    if (b) out.push(b);
  }
  return out;
}

export type CandleLoadState = "loading" | "ready" | "failed";

export type CandleChartView =
  | { kind: "bars"; bars: CandleBar[] }
  | { kind: "empty"; reason: string };

/** 사유를 못 얻은 실패에 쓰는 문장. 상태코드를 지어내지 않는다. */
export const CANDLE_FAIL_NOTE = "캔들을 불러오지 못했습니다.";

/**
 * 그릴 것이 있으면 봉을, 없으면 ★왜 없는지★ 를 낸다.
 *
 * ★ 봉 0개로는 축이 성립하지 않는다 ★ `Math.max(...[])` 는 `-Infinity` 다 —
 * 종전 화면은 그 상태로도 격자를 그려 ⟪계산이 끝난 빈 차트⟫ 처럼 보였다.
 */
export function candleChartView(
  state: CandleLoadState,
  bars: readonly CandleBar[],
  failNote?: string,
): CandleChartView {
  if (state === "loading") return { kind: "empty", reason: "캔들을 불러오는 중입니다." };
  if (state === "failed") {
    const note = typeof failNote === "string" ? failNote.trim() : "";
    return { kind: "empty", reason: note !== "" ? note : CANDLE_FAIL_NOTE };
  }
  if (bars.length === 0) {
    return { kind: "empty", reason: "이 거래소에서 받은 캔들이 없습니다." };
  }
  return { kind: "bars", bars: [...bars] };
}
