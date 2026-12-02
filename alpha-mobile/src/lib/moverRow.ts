/**
 * 폰 「등락 상위」 탭 한 줄 — 미국주식 줄이 무슨 값인지 줄마다 밝힌다
 * (2026-09-07, 조각 ㉠-12)
 *
 * ★왜 이 파일이 생겼나(소스로 잰 것 — 추측 0건)★
 * 관심종목 탭은 조각 ㉠-9″ 에서 이미 고쳤다 — 줄마다 `usWatchRow()` 가
 * 「USD · 실시간 근사(Yahoo Finance)」 같은 한 마디를 붙인다. 그런데 **바로 옆
 * 등락 상위 탭은 그 판정을 쓰지 않았다.** `loadMovers()` 는 응답을 그대로
 * `price: it.price` 로 꽂고 `sourceNote` 를 한 번도 채우지 않았다
 * (`app/(tabs)/info.tsx` — `judgeUsQuote`/`usWatchRow` 호출 0건).
 *
 * 그래서 「미국」 배지 옆의 `241.5` 가:
 *   · 달러인지 원인지 화면 어디에도 없다. 같은 칸의 국내주식 줄은 원이다.
 *   · 실시세인지 장마감 최근가인지 일봉 종가인지 줄에서는 알 수 없다.
 *
 * ★탭 맨 위 한 줄은 이 문제를 못 푼다 — 오히려 틀릴 수 있다★
 * 백엔드 `movers` 는 notice 를 **바스켓 전체에 한 줄** 준다
 * (`market_dashboard.py:_us_market_notice`). 그 규칙은 `any_live` — 일곱 종목 중
 * **하나라도** 장중이면 전부에게 「실시간 근사」라고 말한다. Yahoo 가 일부 심볼만
 * 실패하면 그 줄은 FDR 일봉(`source: 'fdr_daily'`)으로 채워지는데, 맨 위 한 줄은
 * 여전히 「실시간 근사」다. 고객은 일봉 종가를 지금 값으로 읽고 지정가를 낸다(§178).
 *
 * ★그런데 응답에는 줄마다 판정할 재료가 이미 있다★ `_us_stocks_live()` 는
 * 항목마다 `source`(`'yahoo'`/`'fdr_daily'`)와 `market_state` 를 함께 준다.
 * 이 모듈은 그 둘을 **시세 탭·관심종목이 쓰는 그 판정**(`judgeUsQuote`)에 넘길
 * 뿐이다 — 규칙을 세 벌 두면 같은 응답을 세 화면이 다르게 말하게 된다.
 */

import { judgeUsQuote, type UsQuoteResp } from './usStockQuote';

/** 등락 상위 한 줄에 그릴 값. `null` 은 **모른다**는 뜻이지 0 이 아니다. */
export interface MoverRowValue {
  price: number | null;
  changePct: number | null;
  /** 모르면 `null` — 화면이 '-' 를 그린다("거래량 0" 이 아니다). */
  volume: number | null;
  /** 값을 **못 그린** 사유. 그릴 수 있으면 `undefined`. */
  note?: string;
  /** 값을 그렸을 때 **그 값이 무엇인지**(통화·실시세/장마감/일봉). */
  sourceNote?: string;
}

/** 이 모듈이 보는 칸만. `source`·`market_state` 는 옛 서버엔 없을 수 있다. */
export interface MoverItemLike {
  symbol?: string | null;
  price?: number | null;
  change_pct?: number | null;
  volume?: number | null;
  source?: string | null;
  market_state?: string | null;
}

function fin(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * 등락 상위 한 줄.
 *
 * ★국내주식·코인은 종전과 한 글자도 다르지 않다★ 배지(「국내」·「코인」)가 이미
 * 원화임을 말하고 값의 출처도 한 벌이라, 줄마다 덧붙일 사실이 없다. 모든 줄에
 * 한 마디씩 붙이면 정작 밝혀야 하는 미국주식 줄의 단서가 묻힌다.
 *
 * ★미국주식은 시세 탭과 **같은 판정**이라 다음이 그대로 따라온다(§178)★
 * · `change_pct` 가 없으면 가격도 안 그린다(0 으로 채우면 화면이 「보합」이라 말한다).
 * · `price` 가 0 이하면 안 그린다.
 * · 사유는 백엔드가 준 말을 그대로 전한다.
 */
export function moverRow(asset: string, item: MoverItemLike): MoverRowValue {
  const vol = fin(item.volume);
  if (asset !== 'us_stock') {
    return {
      price: fin(item.price),
      changePct: fin(item.change_pct),
      volume: vol != null && vol > 0 ? vol : null,
    };
  }

  // ★대조할 '요청 심볼' 이 없다★ 등락 상위는 내가 고른 종목이 아니라 서버가 고른
  // 바스켓이다. 빈 문자열을 넘겨 종목 대조 갈래를 건너뛴다 — 제 응답의 심볼을
  // 제 응답과 대조하는 것은 아무것도 지켜 주지 않는다.
  const v = judgeUsQuote('', item as UsQuoteResp);
  if (!v.ok) return { price: null, changePct: null, volume: null, note: v.reason };
  return {
    price: v.price,
    changePct: v.changePct,
    // 야후 갈래는 거래량을 주지 않아 백엔드가 0 을 채운다 — 0 은 '모름' 이다.
    volume: v.volume > 0 ? v.volume : null,
    sourceNote: v.priceNote,
  };
}

/**
 * 미국주식 줄마다 출처를 적었을 때 맨 위에 남기는 말.
 *
 * 백엔드 notice 의 앞부분(「실시간 근사」/「장마감 최근가」/「일봉 종가」)은 줄마다
 * 다시 적었으므로 여기서 되풀이하지 않는다 — 되풀이하면 섞인 응답에서 맨 위 한 줄과
 * 줄의 말이 어긋난다. 컴플라이언스 문구는 백엔드가 쓰던 그대로 남긴다.
 */
export const US_MOVERS_NOTICE =
  '미국주식 시세는 참고 정보이며 투자판단은 본인 책임입니다 · 값의 출처는 종목마다 아래에 적었습니다.';

/**
 * 등락 상위 탭 맨 위 한 줄.
 *
 * ★줄마다 밝힌 회차에만 바꾼다★ 옛 서버가 `source` 를 안 주면 줄에는 아무 단서도
 * 못 적는다. 그때 맨 위 한 줄까지 지우면 고객은 출처를 어디서도 못 본다 —
 * 그런 회차에는 백엔드가 준 말을 그대로 둔다.
 */
export function moversTopNotice(
  asset: string,
  backendNotice: string | null | undefined,
  rows: MoverRowValue[],
): string {
  const given = typeof backendNotice === 'string' ? backendNotice : '';
  if (asset !== 'us_stock') return given;
  const drawn = rows.filter((r) => r.price != null);
  if (drawn.length === 0) return given;
  if (!drawn.every((r) => !!r.sourceNote)) return given;
  return US_MOVERS_NOTICE;
}
