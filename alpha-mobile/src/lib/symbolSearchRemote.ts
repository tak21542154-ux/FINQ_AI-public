/**
 * symbolSearchRemote — 폰 「종목 검색」이 **기기에 담긴 목록 밖의 종목**도 찾게 하는
 * 한 벌(순수). 합치는 규칙·못 찾았을 때 할 말이 여기 있고, 화면은 고르지 않는다.
 *
 * ★고객이 겪던 일 — 소스로 셌다(2026-09-26 · 추측 0건)★
 * 시세 탭의 종목 검색창(`src/ui/StockSearchModal.tsx`)은 `searchSymbols` **하나**만
 * 부른다. 그 재료는 `src/data/symbols.ts` 에 손으로 적어 둔 **149개**
 * (국내 50 · 미국 50 · 코인 49)뿐이고, 네트워크를 타는 자리가 **0곳**이었다.
 * 그 밖의 종목을 치면 화면은 「검색 결과가 없습니다 · 다른 키워드로 시도해보세요」
 * 라고만 말한다 — KRX 만 약 2,900종목이라 **없다고 말한 종목의 대부분이 실제로는
 * 있는 종목**이다. 고객은 그 말을 「상장 안 된 종목인가 보다」 로 읽는다(§178).
 *
 * ★PC 는 이미 이렇게 한다★ `alpha-desktop/src/components/trading/StockInfoBar.tsx`
 * 가 번들 95종목 + `GET /api/paper-trading/search`(전 종목) 를 합쳐 그린다
 * (`lib/mergeSearchResults`·`lib/stockSearchNotice`). 폰에만 그 자리가 없었다.
 * 백엔드 라우트는 그대로 쓴다 — 서버는 **한 줄도 안 바꾼다.**
 *
 * ★번들 검색을 없애지 않는다★ 즉시 뜨고 비행기모드에서도 되며 섹터·시장 이름으로도
 * 찾는다. 서버는 **보완**으로만 쓴다 — 실패하면 번들 결과만 남고 검색은 안 죽는다.
 */

import type { AssetClass, SymbolItem } from '../data/symbols';
import { apiErrorText } from './apiErrorText';

/** `GET /api/paper-trading/search` 의 `market` 값(백엔드 pattern 과 같은 다섯). */
export type PaperSearchMarket = 'kr_stock' | 'us_stock' | 'crypto' | 'spot' | 'futures';

/**
 * 이 탭을 **어느 시장에 물어볼 것인가**. 「전체」는 `null` 이다.
 *
 * ★「전체」에 다섯 번 묻지 않는다★ 탭 하나에 요청 다섯이면 저사양 폰에서 타자마다
 * 다섯 배가 나간다. 대신 그 탭에서는 **자산군을 고르면 전 종목을 찾는다**고 화면이
 * 언제나 말한다 — 0건인 회는 `symbolSearchNote`, 몇 줄이 뜬 회는
 * `symbolSearchPartialNote` 가 같은 `ALL_TAB_HINT` 한 벌로 낸다. 침묵으로 「없다」
 * 도, 「이게 전부다」 도 만들지 않는다.
 */
export function paperSearchMarket(tab: AssetClass | 'all'): PaperSearchMarket | null {
  switch (tab) {
    case 'stock': return 'kr_stock';
    case 'us_stock': return 'us_stock';
    case 'crypto': return 'crypto';
    case 'spot': return 'spot';
    case 'futures': return 'futures';
    default: return null;
  }
}

/** 서버가 준 한 줄. `market`·`caution` 은 없을 수 있다. */
export interface RemoteSymbolRow {
  code?: string | null;
  name?: string | null;
  market?: string | null;
  caution?: string | null;
}

/**
 * 서버 목록을 화면이 그리는 모양으로 옮긴다.
 *
 * ★없는 값을 채우지 않는다(§178)★ 거래소를 안 알려준 항목(미국·코인)에는 이름을
 * 지어 붙이지 않고 `market` 을 비운다 — 화면이 있을 때만 그린다.
 * ★거래소가 지정한 사실은 버리지 않는다★ `caution`(관리종목·스팩)은 시장 칸에
 * 이어 붙인다(PC `StockInfoBar` 의 `meta` 와 같은 꼴). 막지는 않는다 — 실전에서도
 * 살 수 있는 종목이고, 좋다·나쁘다는 말하지 않는다(컴플라이언스).
 * ★코드가 없는 줄은 버린다★ 고를 수 없는 줄을 목록에 세우지 않는다.
 */
export function remoteSymbolItems(
  rows: ReadonlyArray<RemoteSymbolRow> | null | undefined,
  assetClass: AssetClass,
): SymbolItem[] {
  const out: SymbolItem[] = [];
  for (const r of rows || []) {
    const code = (r?.code ?? '').trim();
    if (!code) continue;
    const market = (r?.market ?? '').trim();
    const caution = (r?.caution ?? '').trim();
    const meta = caution ? (market ? `${market} · ${caution}` : caution) : market;
    out.push({
      code,
      name: (r?.name ?? '').trim() || code,   // 이름을 모르면 코드를 그대로 — 지어내지 않는다
      assetClass,
      ...(meta ? { market: meta } : {}),
    });
  }
  return out;
}

/**
 * 번들 결과와 서버 결과를 합친다 — PC `lib/mergeSearchResults` 와 **같은 세 규칙**.
 *   ① **번들이 먼저** — 즉시 뜨고 오프라인에서도 되며 섹터·시장 별칭이 붙어 있다.
 *   ② 같은 종목이 겹치면 **번들 쪽을 남긴다** — 섹터 정보가 더 낫다.
 *   ③ 상한을 넘기면 자른다 — 목록이 화면을 다 먹으면 안 된다.
 *
 * ★같은 코드가 다른 자산군에 있다★ 그래서 `code` 하나가 아니라
 * `(assetClass, code)` 짝으로 센다(`UNIQUE_SYMBOLS` 와 같은 잣대).
 * 서버가 실패하면 `remote` 가 빈 배열로 들어와 번들 결과만 남는다.
 */
export function mergeSymbolHits(
  local: ReadonlyArray<SymbolItem> | null | undefined,
  remote: ReadonlyArray<SymbolItem> | null | undefined,
  limit = 30,
): SymbolItem[] {
  const key = (s: SymbolItem) => `${s.assetClass}:${s.code}`;
  const merged = [...(local || [])];
  const seen = new Set(merged.map(key));
  for (const r of remote || []) {
    if (seen.has(key(r))) continue;   // ②
    seen.add(key(r));
    merged.push(r);
  }
  return merged.slice(0, limit);      // ③
}

/**
 * ★이 한 문장은 PC 와 한 벌이다★ `alpha-desktop/src/lib/stockSearchNotice.ts` 가
 * 쓰는 것과 **한 글자도 같다**(시험이 PC 소스를 읽어 대조한다). 침묵을 「없다」 로
 * 읽던 그 오해를 여기서 못박는 말이라, 두 기기가 다르게 말하면 안 된다.
 */
export const NOT_A_ZERO_RESULT = '검색 결과가 없다는 뜻이 아닙니다.';

/**
 * **서버 답을 기다리는 동안** 낼 말. 「없다」 가 아니라 「아직 모른다」 다.
 *
 * ★왜 있어야 하는가(소스로 셌다 · 추측 0건)★ 화면은 타자가 멎고 **300ms 뒤에야**
 * 서버를 부르고(`StockSearchModal` 의 `setTimeout`) 그 뒤 왕복이 더 걸린다. 그
 * 동안 `settledQuery` 는 이 검색어의 것이 아니므로 아래 `symbolSearchNote` 가
 * `null` 이었고, 화면은 그 자리에 **「검색 결과가 없습니다 · 다른 키워드로
 * 시도해보세요」** 를 세웠다 — 기기에 담긴 149개에 없는 종목(KRX 약 2,900 의
 * 95%)을 친 고객은 **답이 오기도 전에** 「상장 안 된 종목인가 보다」 를 읽는다.
 * 이 모듈이 고치려던 바로 그 거짓말이 **기다리는 창**에 그대로 남아 있었다(§178).
 *
 * ★PC 의 짝은 이 갈래를 이미 갖고 있다★ `alpha-desktop/src/lib/coinSearchNotice.ts`
 * 는 `if (loading)` 에서 「…불러오는 중입니다...」 를 낸다(시험이 PC 소스를 읽어
 * 그 갈래가 있는지 센다) — 폰에만 그 자리가 **0곳**이었다.
 *
 * ★어휘는 폰의 집 것이다★ 같은 부류를 이미 고친 `mockTradingLoadState` 의
 * 「불러오는 중입니다…」 와 같은 꼴로 적는다(새 말투를 만들지 않는다).
 */
export const SEARCHING_ALL_NOTE = '거래소 전 종목을 찾는 중입니다…';

/** 「전체」 탭은 서버에 안 묻는다 — 무엇을 하면 전 종목을 찾는지 그 자리에서 말한다. */
export const ALL_TAB_HINT =
  '「전체」 에서는 기기에 담긴 목록만 찾습니다. 위에서 자산군을 고르면 거래소 전 종목을 찾습니다.';

export interface SymbolSearchNote {
  text: string;
}

export interface SymbolSearchNoteInput {
  /** 고객이 지금 쳐 놓은 검색어(원문 그대로 — 다듬는 것은 이 함수가 한다). */
  query: string;
  /** 지금 고른 자산군 탭. */
  tab: AssetClass | 'all';
  /**
   * 아래 `failure`·`available`·`reason` 이 **어느 검색어의 결과인지.**
   * 지금 검색어와 다르면 아직 안 온 것이다 — 앞 검색어의 실패를 새 검색어에
   * 옮겨 붙이지 않는다.
   */
  settledQuery: string | null;
  /** 서버 검색이 던진 예외. 성공했으면 `null`. */
  failure: unknown;
  /** 서버가 「물어볼 수 있었는가」 로 답한 값. 예외 갈래면 뜻이 없다. */
  available: boolean;
  /** 서버가 준 사유. 물어봤는데 0건이면 빈 문자열이다. */
  reason: string;
  /** 화면에 실제로 뜬 줄 수(번들 + 서버 머지 결과). */
  matchCount: number;
}

/**
 * 한 줄도 못 찾았을 때 낼 말. 낼 말이 없으면 `null` — 그때 화면은 종전 그대로
 * 「검색 결과가 없습니다」 를 낸다(**서버가 물어봤는데 정말 0건인 회 하나뿐**이다).
 * 답을 기다리는 동안은 `null` 이 아니라 `SEARCHING_ALL_NOTE` 다 — 아직 모르는 것을
 * 「없다」 로 적지 않는다.
 *
 * ★없는 원인을 지어내지 않는다(§178)★ 실패한 적이 없으면 실패했다고 말하지 않고,
 * 서버가 「물어봤는데 0건」 이라고 답한 갈래는 종전대로 둔다. 이 함수가 고치려는
 * 것은 **못 물어본 것이 0건처럼 보이는 것**이다.
 */
export function symbolSearchNote(input: SymbolSearchNoteInput): SymbolSearchNote | null {
  const query = input.query.trim();
  if (!query) return null;                       // 아무것도 안 쳤으면 종전 그대로
  if (input.matchCount > 0) return null;         // 찾은 것이 있으면 목록이 곧 답이다
  // 「전체」 는 서버에 안 물었다 — 못 물어본 것을 0건으로 보이게 두지 않는다.
  if (paperSearchMarket(input.tab) === null) return { text: ALL_TAB_HINT };
  // 아직 이 검색어의 답이 안 왔다 — 앞 검색어의 실패를 옮겨 붙이지 않고, 그렇다고
  // 「없다」 고도 말하지 않는다. 기다리는 중임을 그대로 말한다(§178).
  if (input.settledQuery === null || input.settledQuery.trim() !== query) {
    return { text: SEARCHING_ALL_NOTE };
  }

  if (input.failure !== null && input.failure !== undefined) {
    const why = apiErrorText(input.failure, '종목 목록을 불러오지 못했습니다.');
    return { text: `${why} — ${NOT_A_ZERO_RESULT}` };
  }
  if (!input.available) {
    // 서버가 왜 못 물어봤는지 이미 말해 준다(예: 상장목록 미수신). 고쳐 쓰지 않는다.
    const why = input.reason.trim() || '서버가 종목 목록을 가지고 있지 않습니다.';
    return { text: `${why} — ${NOT_A_ZERO_RESULT}` };
  }
  return null;                                   // 물어봤는데 정말 0건 — 종전대로
}

/**
 * ★이 한 문장도 PC 와 한 벌이다★ `alpha-desktop/src/lib/stockSearchNotice.ts` 의
 * `stockSearchPartialNotice` 가 쓰는 관측사실 줄과 **한 글자도 같다**(시험이 PC
 * 소스를 읽어 대조한다).
 */
export const PARTIAL_OBSERVED =
  '지금 목록은 앱에 담긴 주요 종목뿐입니다(전체 종목 검색 실패).';

/**
 * **번들에서 몇 줄은 찾아졌는데 서버 전 종목 검색이 실패한 회.**
 *
 * ★위 `symbolSearchNote` 는 이 갈래에서 `null` 이다(찾은 줄이 있으면 목록이 답이다).
 * 그런데 그때 뜬 줄은 기기에 담긴 149개에서만 고른 것이라 KRX 약 2,900 의 5% 남짓인데,
 * 화면은 그냥 정상 목록으로 보인다.★ 「삼성」을 친 고객은 뜬 몇 줄을 **그게 전부**로
 * 읽고, 찾던 종목이 목록에 없으면 「상장 안 된 종목인가 보다」 로 읽는다 — 못 물어본
 * 것을 물어본 것처럼 보이게 하는 것이다(§178). PC 는 이 말을 이미 한다
 * (`stockSearchPartialNotice` · 조각 ㋿¹⁴⁷′) — 폰에만 그 자리가 **0곳**이었다.
 *
 * ★자리★ 이 말은 결과 **아래**에 둔다 — 이미 뜬 줄이 한 픽셀도 안 움직인다.
 *
 * ★뜬 줄이 번들뿐임은 소스가 보장한다★ 서버가 던지면 화면이 `setRemote([])` 로
 * 비우고, `available:false` 는 백엔드가 `items: []` 와 함께만 낸다
 * (`kr_stock_search.py:215` · `us_stock_search.py:252`·`:255` ·
 * `paper_market_crypto.py:243` · `paper_market_global.py:402`·`:430`). 그래도
 * 모르는 것을 말하지 않으려고 `bundleUsed` 를 받아 **번들이 실제로 맞힌 회에만**
 * 말한다.
 *
 * ★「전체」 탭도 이 함수가 맡는다(2026-09-26 · BACKLOG `ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ` ⑵)★ 그 탭은
 * 서버에 아예 안 묻는다(요청 다섯을 타자마다 보내지 않는다) — 실패한 적이 없으니
 * **실패했다고는 말하지 않고**, 대신 0건 회와 같은 한 벌인 `ALL_TAB_HINT` 를 낸다.
 * 종전에는 그 탭에서 몇 줄이 뜨면 한 글자도 안 나와, 번들뿐인 목록이 온전한 목록으로
 * 보였다.
 */
export function symbolSearchPartialNote(
  input: SymbolSearchNoteInput & { bundleUsed: boolean },
): SymbolSearchNote | null {
  const query = input.query.trim();
  if (!query) return null;                       // 아무것도 안 쳤으면 종전 그대로
  // 뜬 줄이 없으면 이 말이 아니라 위 `symbolSearchNote` 의 0건 안내가 맡는다.
  if (input.matchCount <= 0) return null;
  // 번들이 한 줄도 안 맞혔으면 지금 목록의 출처를 «앱에 담긴 종목» 이라고 말할 수 없다.
  if (!input.bundleUsed) return null;
  /* ★「전체」 탭 — 실패한 적은 없지만 «물어본 적도» 없다★ 그 탭은 서버에 아예 안
     묻는다(요청 다섯을 타자마다 보내지 않는다). 그래서 뜬 줄은 **언제나** 기기에
     담긴 149개에서만 고른 것인데, 종전에는 `null` 이라 한 글자도 안 나왔다 —
     0건인 회에만 `symbolSearchNote` 가 `ALL_TAB_HINT` 를 냈고, 몇 줄이 뜬 회는
     그냥 정상 목록으로 보였다. 「삼성」을 쳐서 몇 줄을 받은 고객은 그게 전부라고
     읽고, 찾던 종목이 없으면 「상장 안 된 종목인가 보다」 로 읽는다(§178).
     ★실패했다고 말하지 않는다★ 여기서 내는 말은 `PARTIAL_OBSERVED`(「전체 종목
     검색 실패」)가 아니라 0건 회와 **같은 한 벌**인 `ALL_TAB_HINT` 다 — 무엇을
     찾았는지와 무엇을 하면 전 종목을 찾는지만 적는다(새 어휘 0줄). */
  if (paperSearchMarket(input.tab) === null) return { text: ALL_TAB_HINT };
  // 아직 이 검색어의 답이 안 왔다 — 앞 검색어의 실패를 옮겨 붙이지 않는다.
  if (input.settledQuery === null || input.settledQuery.trim() !== query) return null;

  if (input.failure !== null && input.failure !== undefined) {
    const why = apiErrorText(input.failure, '종목 목록을 불러오지 못했습니다.');
    return { text: `${PARTIAL_OBSERVED} ${why}` };
  }
  if (!input.available) {
    // 서버가 왜 못 물어봤는지 이미 말해 준다. 고쳐 쓰지 않는다.
    const why = input.reason.trim() || '서버가 종목 목록을 가지고 있지 않습니다.';
    return { text: `${PARTIAL_OBSERVED} ${why}` };
  }
  // 서버도 성공했다 — 목록이 온전하다. 종전대로 아무 말도 하지 않는다.
  return null;
}
