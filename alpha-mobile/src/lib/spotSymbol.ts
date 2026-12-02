// 글로벌 **현물** 종목코드 → ccxt 통일 심볼 (순수 함수 — import 0개)
//
// ★`:USDT` 를 절대 붙이지 않는다★ 무기한 선물의 ccxt 통일 심볼은
// `BASE/QUOTE:SETTLE` 이고, 백엔드(`futures.py:market_type_for`)는 **콜론 유무로
// 시장을 고른다**. 현물 심볼에 콜론을 붙이면 백엔드가 선물 마켓을 읽어
// 현물 라벨 아래에 선물 가격이 찍힌다 — `9d619f88` 회차가 없앤 바로 그 거짓이다
// (실측: 2026-08-28 KST 바이낸스 BTC/USDT 현물 80,184.65 vs 선물 80,153.6,
//  24h 거래대금은 1.30B vs 13.20B 로 열 배 차이다).
//
// 폰 전용 사본이다. 데스크톱 `src/api/coinmarket.ts:toCcxtSymbol` 은 자산군을
// 받아 선물이면 콜론을 붙이는 함수라 모양이 다르다 — 합치지 않는다(빌드가
// Vite/Metro 로 갈린다). 대신 이 함수는 **현물만** 만든다.

/**
 * `BTCUSDT` · `BTC/USDT` · `KRW-BTC` · `BTC` · `BTC/USDT:USDT` → `BTC/USDT`
 *
 * 글로벌 현물 인스턴스의 거래 대상은 USDT 마켓이라 KRW 표기는 base 만 취해
 * USDT 마켓으로 옮긴다(업비트 원화 시세로 표시하지 않는다).
 * 무엇으로도 읽을 수 없으면 `null` — 아무 심볼이나 지어내 물어보지 않는다.
 */
export function toSpotCcxtSymbol(code: string): string | null {
  const c = (code ?? '').trim().toUpperCase();
  if (!c) return null;
  // 선물 형식으로 들어와도 **정산통화 꼬리를 떼고** 현물로 되돌린다.
  const noSettle = c.includes(':') ? c.slice(0, c.indexOf(':')) : c;
  let base = '';
  let quote = 'USDT';
  if (noSettle.includes('/')) {
    const [b, q] = noSettle.split('/');
    base = b;
    quote = !q || q === 'KRW' ? 'USDT' : q;
  } else if (noSettle.startsWith('KRW-')) base = noSettle.slice(4);
  else if (noSettle.endsWith('USDT')) base = noSettle.slice(0, -4);
  else if (noSettle.endsWith('KRW')) base = noSettle.slice(0, -3);
  else base = noSettle;
  base = base.trim();
  if (!base || !quote) return null;
  return `${base}/${quote}`;
}
