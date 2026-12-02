/**
 * 모의투자 화면의 **고른 종목코드**가 자산군을 따라가게 하는 판정 한 벌.
 *
 * ★왜 필요한가★ `paper-account.tsx` 는 자산군을 바꿀 때 백엔드 종목 목록을 받아
 * 첫 종목을 고른다. 그런데 그 조회가 실패하면 `catch` 가 목록만 비우고 **고른
 * 종목은 그대로 뒀다** — 국내주식(`005930`)을 보다가 업비트로 바꾸고 목록이 막히면
 * 코인 계좌에 `005930` 이 선택된 채 남는다. 주문 버튼에는 종목 가드가 없어서 그
 * 코드가 그대로 전송되고 거부당한다. 고객은 왜 안 되는지 알 길이 없다.
 *
 * 같은 파일이 검색어에는 이미 같은 일을 해 뒀다(`:127` — "자산군을 바꾸면 검색을
 * 비운다. 안 그러면 코인 화면에 삼성전자가 남는다"). 고른 종목만 그 밖에 있었다.
 *
 * ★규칙은 하나다 — 이 시장의 것이라고 말할 수 있는 코드만 남긴다.★
 * 말할 수 없으면 **비운다**. 틀린 종목이 남는 것보다 비는 쪽이 낫다(§178 — 이
 * 시장의 종목이 아닌 것을 이 시장의 선택인 것처럼 보여 주지 않는다).
 */

/** 국내주식은 화면이 고정 종목표(QUICK_STOCKS)를 쓰므로 목록 조회가 없다. */
export const KR_STOCK_DEFAULT_CODE = '005930';

export type PaperCodeSource =
  | { kind: 'kr_stock' }                                   // 고정 종목표 — 기본값으로
  | { kind: 'list'; items: { code: string }[] }            // 목록을 받았다
  | { kind: 'unavailable' };                               // 목록을 못 받았다(조회 실패)

/**
 * 자산군이 바뀐 뒤 골라 둘 종목코드.
 *
 * - `kr_stock` — 고정표라 기본 종목으로 돌아간다.
 * - `list` — 받은 목록의 첫 종목. 목록이 **비어 있으면**(서버가 0건을 준 것)
 *   지어내지 않고 빈 문자열이다.
 * - `unavailable` — 조회가 막혔다. ★이전 시장의 코드를 남기지 않는다★
 *
 * 화면은 빈 문자열일 때 검색으로 직접 찾으라는 안내를 이미 띄운다.
 */
export function nextPaperCode(source: PaperCodeSource): string {
  if (source.kind === 'kr_stock') return KR_STOCK_DEFAULT_CODE;
  if (source.kind === 'unavailable') return '';
  return source.items[0]?.code || '';
}

/**
 * 주문 전 종목 가드. 코드가 없으면 **무엇을 하면 되는지**를 말한다.
 *
 * ★사유를 지어내지 않는다★ 목록이 왜 없는지는 이 함수가 모른다 — 화면의 목록
 * 안내(「종목 목록을 가져오지 못했습니다 …」)가 그 자리에서 이미 말하고 있다.
 * 여기서는 지금 눌러도 안 되는 이유 하나만 정확히 말한다.
 */
export const NO_PAPER_CODE_NOTE =
  '종목을 먼저 선택해 주세요. 목록이 비어 있으면 검색창으로 직접 찾을 수 있습니다.';

/** 주문 가능한 코드인지. 공백만 있는 값도 종목이 아니다. */
export function isPaperCodeReady(code: string | null | undefined): boolean {
  return typeof code === 'string' && code.trim().length > 0;
}

/* ------------------------------------------------------------------ *
 * 종목 목록 조회의 **결과를 말하는 자리** (조각 ㊳¹³ᵇ · 2026-09-04)
 * ------------------------------------------------------------------ */

/**
 * ★왜 여기에 더하나★ `paper-account.tsx` 의 종목 안내는 한 줄로 못박혀 있었다 —
 * 「종목 목록을 가져오지 못했습니다 (거래소 공개 API 응답 없음).」
 * 두 가지가 틀렸다.
 *
 * 1. **사유를 단정한다.** 그 `catch` 는 예외를 인자로 받지도 않았는데
 *    「거래소 공개 API 응답 없음」이라고 못박았다. 실제로 `src/api/client.ts` 가
 *    던지는 값은 `인증 만료`(`:158`·`:161` — refresh 까지 실패해 다시 눌러도 안 풀린다) ·
 *    `API Error: {status} — {detail}`(`:173`) · `서버가 응답하지 않습니다 (110초 대기) …
 *    절전에서 깨어나는 중`(`:95`) 이다. 세션이 끊긴 고객은 거래소를 의심하게 됐다(§178).
 * 2. **`ownItems.length === 0` 하나로 세 가지를 겸했다.** 아직 받는 중 · 받았는데 0건 ·
 *    받다 실패했다. 초기값이 빈 배열이라 화면에 뜨자마자(요청이 끝나기도 전에)
 *    「가져오지 못했습니다」가 먼저 서 있었고, 서버가 200 으로 0건을 줘도 같은 말을 했다.
 *
 * 판정은 형제 화면들과 같은 규칙이다 — 실패를 값으로 담고(`scheduledRegNote.ts` 의
 * `RegLoadState`), 사유 문장은 `quoteFailNote` 한 벌을 그대로 쓴다. 여기서 새로
 * 짓는 글자는 라우트 한 줄뿐이다.
 */
export type PaperMarketsLoadState = 'loading' | 'loaded' | 'failed';

/** 목록을 두드리는 라우트 — 문의가 오면 이 한 줄로 어디가 막혔는지 갈린다. */
export const PAPER_MARKETS_ROUTE = {
  label: '모의투자 종목 목록',
  path: '/api/paper-trading/markets',
} as const;

/** 검색창이 있는 자산군에서만 덧붙인다 — 없는데 권하면 못 할 일을 시키는 것이다. */
const SEARCH_HINT = '아래 검색창으로 종목을 직접 찾을 수 있습니다.';

/**
 * 「종목」 카드 안내문. 그릴 것이 없으면 `null` — 상자를 아예 내지 않는다.
 *
 * ★사유를 해석하지 않는다★ 받은 말을 그대로 전한다(`failNote` 로 만들어 넘긴다).
 * 이 함수는 **무엇을 말할 자리인가**만 정한다.
 */
export function paperMarketsNote(input: {
  /** 고정 종목표를 쓰는 국내주식이면 false — 이 안내 자체가 없다. */
  usesOwnPicker: boolean;
  state: PaperMarketsLoadState;
  /** 받아 둔 종목 수. `loaded` 일 때만 뜻이 있다. */
  count: number;
  /** 실패 사유 — 화면이 `quoteFailNote(PAPER_MARKETS_ROUTE, err)` 로 만들어 넘긴다. */
  failNote?: string | null;
  searchable: boolean;
}): string | null {
  if (!input.usesOwnPicker) return null;

  if (input.state === 'loading') {
    // ★못 받았다고 먼저 말하지 않는다★ 아직 물어보는 중이다.
    return '종목 목록을 불러오는 중입니다.';
  }

  if (input.state === 'failed') {
    const head = '종목 목록을 가져오지 못했습니다.';
    const why = (input.failNote || '').trim();
    const tail = input.searchable ? SEARCH_HINT : null;
    return [why ? `${head}\n${why}` : head, tail].filter(Boolean).join(' ');
  }

  if (input.count > 0) return null;

  // 받기는 받았다 — 0건인 것을 '못 받았다' 로 말하면 그것도 지어낸 말이다.
  return [
    '종목 목록을 받았지만 거래 가능한 종목이 0건입니다.',
    input.searchable ? SEARCH_HINT : null,
  ].filter(Boolean).join(' ');
}
