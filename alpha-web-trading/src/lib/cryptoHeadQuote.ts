/**
 * cryptoHeadQuote — 웹 ⟪코인 매매화면⟫ 의 머리줄·호가 가운데줄·하단 정보바가
 * **서버가 한 번도 주지 않은 시세**를 수로 적지 않게 한다 (순수 · 판정과 글자를
 * 한 벌에서 낸다)
 *
 * ★★§178 — 근거는 전부 소스다(추측 0건 · 2026-10-16 에 셌다)★★
 * ⑴ ★씨앗값이 통째로 지어낸 수다★ `components/CryptoTrading.tsx` 의
 *   `DEFAULT_TICKER` 가 `price: 0, change24h: 0, volume24h: 0` 이고
 *   `useState<CoinTicker>(DEFAULT_TICKER)` 로 `selected` 를 세운다.
 * ⑵ ★그 씨앗이 남는 회가 다섯 갈래다★ 폴링(`fetchTickers`)이 `selected` 를
 *   덮어쓰는 조건은 `res.ok` ∧ `data.length > 0` ∧ ⟪고른 종목이 그 목록에 있다⟫ 다 —
 *   첫 회신 전 · `fetch` 실패(`catch { }` 가 삼킨다) · `res.ok` 거짓 ·
 *   빈 목록 · 고른 종목이 목록에 없는 회에는 ★그 0 이 그대로 남는다★.
 * ⑶ ★화면은 그 0 을 ⟪현재가⟫ 라고 적었다★ `formatCoinPrice(0)` → 「0」 이 세 곳
 *   (머리줄 · 호가 표 가운데줄 · 하단 정보바)이었다.
 * ⑷ ★변동 줄은 더 나아갔다★ `selected.change24h >= 0 ? "▲" : "▼"` 라 `0` 이
 *   ★상승 빨강 ▲0.00%★ 로 떨어져 ⟪잰 적도 없는 것⟫ 을 「변동 없음」 이라 단정했다.
 * ⑸ ★거래대금도 「0」 이었다★ `fmt(0)` → 「0」.
 * ⑹ ★그 옆에 「● 실시간」 이 붙어 있었다★ — 아무것도 못 받은 회에도 그대로 떴다.
 * ⑺ ★같은 앱의 형제 호가창은 이미 바로잡혀 있었다★ 멀티호가(`multiOrderbookQuote`)·
 *   주식 호가창(`orderbookCodeView`)이 같은 씨앗 결함을 `—` 와 사유로 닫았다 —
 *   ★코인 화면만 남았다★.
 *
 * ★새 어휘를 짓지 않는다★ 글자는 형제 한 벌 `multiOrderbookQuote` 의
 * `QUOTE_UNKNOWN_TEXT`(`—`)·`QUOTE_UNKNOWN_NOTE`(`시세 없음`)를 ★그대로 부른다★ —
 * 같은 앱의 세 호가창이 한 글자도 다르지 않다.
 *
 * ★⟪잰 0⟫ 은 삼키지 않는다(§178)★ 서버가 실제로 답한 회(가격 > 0)의 등락 `0` 은
 * 종전 그대로 `▲0.00%` 로 적는다 — 「모른다」 와 「변동 없음」 은 다른 말이다.
 */
import { formatCoinPrice } from "./coinPriceText.ts";
import {
  QUOTE_UNKNOWN_TEXT,
  QUOTE_UNKNOWN_NOTE,
} from "./multiOrderbookQuote.ts";

export { QUOTE_UNKNOWN_TEXT, QUOTE_UNKNOWN_NOTE };

/** 머리줄 오른쪽 배지 — 받은 회에만 ⟪실시간⟫ 이라고 적는다. */
export const CRYPTO_LIVE_TEXT = "● 실시간";
export const CRYPTO_NOT_LIVE_TEXT = `○ ${QUOTE_UNKNOWN_NOTE}`;

export interface CryptoHeadTicker {
  price?: number | null;
  change24h?: number | null;
  volume24h?: number | null;
}

export interface CryptoHeadView {
  /** 서버가 이 종목의 시세를 ⟪한 번이라도⟫ 준 회인가. */
  known: boolean;
  /** 현재가 자리 글자 — 모르는 회는 `—` 다. */
  priceText: string;
  /** 등락 글자(`▲1.23%`) — 모르는 회는 ★빈 글자★ 다(0픽셀). */
  changeText: string;
  /** 등락 화살표만 쓰는 자리 — 모르는 회는 빈 글자다. */
  changeArrow: string;
  /** 등락을 ⟪상승색⟫ 으로 칠할 회인가. 모르는 회는 거짓(중립색). */
  changeUp: boolean;
  /** 거래대금 자리 글자 — 모르는 회는 `—` 다. */
  volumeText: string;
  /** 머리줄 배지 글자. */
  liveText: string;
  /** 모르는 회의 사유 한 줄 — 아는 회는 빈 글자다. */
  note: string;
}

/**
 * 거래대금 표기 — 종전 `CryptoTrading.tsx` 의 지역 `fmt` 를 ★그대로★ 옮겼다
 * (수가 한 글자도 달라지지 않는다 · 시험이 네 자리를 센다).
 */
export function formatCoinVolume(n: number): string {
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1) + "B";
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return n.toLocaleString("ko-KR");
  return n.toLocaleString("ko-KR", { maximumFractionDigits: 4 });
}

/**
 * ★판정은 ⟪가격⟫ 하나로 한다★ 이 화면에서 시세가 들어오는 길은 하나
 * (`/api/crypto/tickers` → `setSelected(updated)`)이고, 그 응답의 가격은 KRW
 * 체결가라 ★0 이나 음수로 오지 않는다★ ⇒ `price > 0` 이 곧 ⟪받았다⟫ 다.
 * 같은 잣대를 이 앱이 이미 쓰고 있다(`limitPriceField.limitPriceResetOffer` 가
 * `currentPrice <= 0` 을 ⟪모른다⟫ 로 본다) — ★새 잣대를 만들지 않았다★.
 *
 * ★받은 회의 칸은 한 글자도 안 바꾼다★ 가격을 받은 회의 등락·거래대금은
 * 종전 글자 그대로다(등락 `0` 도, 거래대금 `0` 도).
 */
export function cryptoHeadView(t: CryptoHeadTicker | null | undefined): CryptoHeadView {
  const price = t?.price;
  const known = typeof price === "number" && Number.isFinite(price) && price > 0;
  if (!known) {
    return {
      known: false,
      priceText: QUOTE_UNKNOWN_TEXT,
      changeText: "",
      changeArrow: "",
      changeUp: false,
      volumeText: QUOTE_UNKNOWN_TEXT,
      liveText: CRYPTO_NOT_LIVE_TEXT,
      note: QUOTE_UNKNOWN_NOTE,
    };
  }
  const chg = t?.change24h;
  const chgKnown = typeof chg === "number" && Number.isFinite(chg);
  const up = chgKnown && chg >= 0;
  const vol = t?.volume24h;
  return {
    known: true,
    priceText: formatCoinPrice(price as number),
    changeText: chgKnown ? `${up ? "▲" : "▼"}${Math.abs(chg as number).toFixed(2)}%` : "",
    changeArrow: chgKnown ? (up ? "▲" : "▼") : "",
    changeUp: up,
    volumeText:
      typeof vol === "number" && Number.isFinite(vol)
        ? formatCoinVolume(vol)
        : QUOTE_UNKNOWN_TEXT,
    liveText: CRYPTO_LIVE_TEXT,
    note: "",
  };
}
