// 폰 관심종목 목록 — 해외주식 줄이 '무슨 값' 인지 줄마다 밝힌다 (2026-09-07, 조각 ㉠-9″)
//
// ★왜 이 파일이 생겼나(소스로 잰 것 — 추측 0건)★
// 관심종목 탭(`app/(tabs)/info.tsx`)은 자산군이 **한 목록에 섞인다** — 국내주식(원)·
// 코인(원)·해외주식(달러)이 같은 「현재가」 칸에 선다. 그 칸에는 단위가 없다.
// 그래서 AAPL 241.5 가 국내주식 줄들 사이에서 **241원**으로 읽힌다.
//
// 시세 탭은 이 문제를 이미 풀어 뒀다 — 조각 ㉠-9 가 `judgeUsQuote()` 로 출처 배지에
// 「USD · 장마감 최근가(Yahoo Finance)」 를 적게 했다. 그런데 관심종목 목록은 그
// 판정을 쓰지 않고 `q.price` 를 그대로 그렸다. 같은 응답을 두 화면이 다르게 말한다.
//
// ★더 나쁜 것 — 단서를 탭 하나로 뭉갰다★ 종전 `loadWatch()` 는 줄마다 온 `notice` 를
// `Set` 에 모아 목록 **맨 위 한 줄**로 ' · ' 이어 붙였다. 열 줄짜리 관심종목에서
// 「장마감 최근가」 가 **어느 줄 이야기인지 알 수 없다.** 고객은 실시세인 줄 알고
// 장 마감 가격으로 지정가를 낸다. (실측: 그 자리에 단서를 싣는 자산군은 해외주식
// 뿐이다 — 국내주식·코인은 값이 온 회차에 `notice` 를 주지 않는다.)
//
// 이 파일은 응답 하나를 **그 줄에 그릴 값 + 그 줄에 적을 한 마디**로 바꾼다.
// 판정 자체는 `usStockQuote.judgeUsQuote()` 를 그대로 쓴다 — 규칙을 두 벌 두면
// 같은 응답을 시세 탭은 「장마감」, 관심종목은 「실시세」 라 말하게 된다.

import { judgeUsQuote, type UsQuoteResp } from './usStockQuote';
import { quoteFailNote, DEFAULT_QUOTE_FAIL_HINT } from './quoteFailNote';

/** 관심종목 한 줄에 반영할 값. `null` 은 **모른다**는 뜻이지 0 이 아니다. */
export interface WatchQuoteRow {
  price: number | null;
  changePct: number | null;
  /** 모르면 `null` — 화면이 '-' 를 그린다("거래량 0" 이 아니다). */
  volume: number | null;
  /** 값을 **못 그린** 사유. 그릴 수 있으면 `undefined`. */
  note?: string;
  /** 값을 그렸을 때 **그 값이 무엇인지**(통화·실시세/장마감/일봉). */
  sourceNote?: string;
}

/** 값을 하나도 못 그리는 줄. 사유만 남긴다. */
function blank(note: string): WatchQuoteRow {
  return { price: null, changePct: null, volume: null, note };
}

/**
 * 해외주식 한 줄.
 *
 * 시세 탭과 **같은 판정**이라 다음이 그대로 따라온다(§178):
 * · 물어본 종목과 다른 종목이 오면 안 그린다.
 * · `change_pct` 가 없으면 가격도 안 그린다(0 으로 채우면 화면이 「보합」이라 말한다).
 * · 사유는 백엔드가 준 말을 그대로 전한다.
 */
export function usWatchRow(code: string, resp: UsQuoteResp | null | undefined): WatchQuoteRow {
  const v = judgeUsQuote(code, resp);
  if (!v.ok) return blank(v.reason);
  return {
    price: v.price,
    changePct: v.changePct,
    // 야후 갈래는 거래량을 주지 않아 판정이 0 을 돌려준다 — 0 은 '모름' 이다.
    volume: v.volume > 0 ? v.volume : null,
    sourceNote: v.priceNote,
  };
}

/**
 * 국내주식·코인 한 줄. 이 둘은 화면의 다른 칸(배지 「국내」·「코인」)이 이미
 * 원화임을 말하므로 **출처 한 줄을 덧붙이지 않는다** — 모든 줄에 붙이면
 * 해외주식 줄의 경고가 묻힌다.
 */
export function krWatchRow(
  resp: { price?: number | null; change_pct?: number | null; volume?: number | null; notice?: string } | null | undefined,
  fallbackNote: string,
): WatchQuoteRow {
  const price = typeof resp?.price === 'number' && Number.isFinite(resp.price) ? resp.price : null;
  if (price === null || price <= 0) return blank(resp?.notice || fallbackNote);
  const pct = typeof resp?.change_pct === 'number' && Number.isFinite(resp.change_pct)
    ? resp.change_pct
    : null;
  const vol = typeof resp?.volume === 'number' && Number.isFinite(resp.volume) ? resp.volume : null;
  return { price, changePct: pct, volume: vol != null && vol > 0 ? vol : null };
}

// ── 던져진 회의 사유를 버리지 않는다 (2026-09-22, 조각 ᵈʳᵛ-h⁴) ──────────────
//
// ★소스로 잰 것 — 추측 0건★ 관심종목 목록은 줄마다 `/api/market/quote` 에 따로
// 묻는데, 그 `catch` 가 예외를 **통째로 버렸다**(`app/(tabs)/info.tsx:274`
// — `catch { next[i] = { ...r, note: '시세를 불러오지 못했습니다' }; }`).
// 그래서 세션이 만료된 회에도, 백엔드가 500 으로 거절한 회에도, 서버가 절전에서
// 깨어나는 중인 회에도 줄에는 **늘 같은 일곱 글자**만 섰다. 그 예외는 이미 사유를
// 들고 있다(`API Error: {status} — {detail}` · 「세션이 만료되었습니다…」 ·
// 「서버가 응답하지 않습니다 (110초 대기) …」).
//
// ★새 어휘를 짓지 않는다★ 던져진 값을 고객이 읽을 한국어로 바꾸는 한 벌은 폰에
// 이미 있다(`quoteFailNote`) — 시세 탭·호가·계좌가 전부 그것을 쓴다. 여기서
// 판정을 다시 짜면 같은 예외를 화면마다 다르게 말하게 된다.
//
// ★다만 이 자리는 «줄» 이다★ 줄 사유는 두 줄까지만 보인다
// (`info.tsx` 의 `numberOfLines={2}`). 그래서 ⑴ 여러 줄을 ' · ' 로 잇고
// ⑵ 「백엔드 연결을 확인해 주세요.」(= 사유를 한 마디도 못 얻은 회의 기존 문구)는
// 앞 문장이 이미 하는 말이라 빼서 **기술 문자열(상태코드)이 잘리지 않게** 한다.
// 판정은 한 줄도 다시 짜지 않았다 — 자리에 맞춰 줄을 고를 뿐이다.

/** 사유를 한 마디도 못 얻었을 때의 기존 문구 — 글자 하나 바꾸지 않는다. */
export const WATCH_QUOTE_THROWN_NOTE = '시세를 불러오지 못했습니다';

/** 시세 요청이 던진 줄. 사유를 얻었으면 그 말을 그대로 뒤에 붙인다(§178). */
export function thrownWatchRow(err: unknown): WatchQuoteRow {
  const said = quoteFailNote(null, err)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && line !== DEFAULT_QUOTE_FAIL_HINT)
    .join(' · ');
  return blank(said ? `${WATCH_QUOTE_THROWN_NOTE} — ${said}` : WATCH_QUOTE_THROWN_NOTE);
}
