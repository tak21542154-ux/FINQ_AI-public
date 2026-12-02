/**
 * 폰 모의투자 화면이 **조회에 실패한 것을 '계좌에 아무것도 없다' 로 말하지 않게** 한다
 * (조각 ㋧″, §178).
 *
 * ★고치기 전에 있던 것★ `app/mock-trading.tsx`
 *  · `load()` 의 `catch` 가 `console.warn('mock-trading load', …)` **한 줄뿐**이었다
 *    (`:122~124`). 화면에는 아무것도 남지 않는다.
 *  · 그래서 첫 조회가 막히면 `instances`·`holdings`·`executed` 가 빈 배열 그대로 남고
 *    화면은 그것을 **계좌 사실로** 찍었다:
 *      「모의투자 인스턴스 없음」 · 「보유 종목 (0) · 보유 없음」 · 「최근 체결 (0) · 체결 없음」.
 *  · 고객이 읽는 뜻은 '통신이 막혔다' 가 아니라 **'내 모의계좌가 비어 있다'** 다.
 *    인스턴스를 다시 만들려 하거나, 방금 낸 주문이 안 들어갔다고 읽는다.
 * 화면㉕(`aadfe293`)·화면㉖(`1fe951c3`)과 **같은 병**이고, 그 둘이 쓴 규칙을 따른다 —
 * **못 셌으면 `—` 를 내고 0 이라고 말하지 않는다.**
 *
 * ★이 화면은 5초 폴링이라 갈래가 셋이다★ (`useFocusInterval(load, 5000)`)
 *  · `loading` — 아직 한 번도 응답이 안 왔다(막 열었다). 0 건이라고 말할 근거가 없다.
 *  · `never`   — 한 번도 못 받았는데 실패까지 했다. 여기가 위의 그 자리다.
 *  · `stale`   — **받아 둔 것은 있는데 방금 새로고침이 실패했다.** 손에 든 목록은
 *                사실이지만 **'지금' 이 아니다.** 지우지 않고(그러면 방금까지 보이던
 *                보유가 사라져 더 나쁘다) 낡았다는 것만 한 줄로 말한다.
 *  · `ok`      — 방금 받았다.
 *
 * ★사유를 해석하지 않는다★ 실패 사유 문장은 화면이 `quoteFailNote(null, err)` 로
 * 만들어 그대로 넘긴다(규칙을 두 벌로 두지 않는다). 이 모듈은 그 문장을 **붙이기만** 한다.
 *
 * 이 모듈은 **판정만** 한다. 주문·조회·리셋 호출 경로는 한 줄도 건드리지 않는다.
 */

import {
  quoteFailNote,
  quoteRouteLine,
  rawErrorText,
  type QuoteRoute,
} from './quoteFailNote';

export type MockTradingPhase = 'ok' | 'loading' | 'never' | 'stale';

/** 못 센 건수 자리에 찍는 글자. 화면㉕·화면㉖ 과 같은 것을 쓴다. */
export const UNKNOWN_COUNT_TEXT = '—';

export interface MockTradingSectionInput {
  /** 마지막 조회가 실패했나. */
  loadError?: boolean | null;
  /** 이 화면이 **한 번이라도** 응답을 받아 본 적이 있나. */
  everLoaded?: boolean | null;
  /** 실패 사유 한 줄(`quoteFailNote`). 없으면 아무 말도 덧붙이지 않는다. */
  failNote?: string | null;
  /** 손에 든 건수. 모르면 `null`. */
  received?: number | null;
  /** **성공했는데 0건일 때** 낼 말 — 화면이 원래 쓰던 문구 그대로 넣는다. */
  emptyLabel: string;
  /**
   * 「0건」을 **계좌 사실로 말할 수 없는 사유** 한 줄(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ²).
   *
   * ★왜 `emptyLabel` 과 따로인가★ `emptyLabel`·`STALE_EMPTY_TEXT` 는 **응답을 받았다**는
   * 전제 위의 말이다(「보유 없음」·「마지막으로 받았을 때는 비어 있었습니다」). 그런데
   * 서버가 200 을 주면서 **일부 계좌를 물어보지도 못했다**고 적어 보내는 회가 있다
   * (`X-Holdings-Unreachable` · `lib/holdingsCoverage`). 그 회의 0건은 '없다' 가
   * 아니라 '확인되지 않았다' 라서, 받은 회에 한해 이 문장이 그 자리를 **대신한다**.
   * 없으면(`null`) 종전 문구 그대로다 — 지어내지 않는다(§178).
   */
  unknownEmptyNote?: string | null;
}

export interface MockTradingSectionView {
  phase: MockTradingPhase;
  /** 건수를 계좌 사실로 찍어도 되나. `false` 면 화면은 숫자를 쓰지 않는다. */
  countsKnown: boolean;
  /** 헤더 괄호 안에 그대로 넣을 글자. 못 셌으면 `—`. */
  countText: string;
  /** 목록이 비었을 때 그 자리에 낼 문구. 실패면 **0건이 아니라는 것**을 말한다. */
  emptyText: string;
  /** 손에 든 값이 '지금' 이 아닐 수 있으면 그 사실 한 줄. 아니면 `null`. */
  staleNote: string | null;
}

const LOADING_TEXT = '불러오는 중입니다…';
const FAILED_EMPTY_TEXT = '불러오지 못했습니다 — 0건이라는 뜻이 아닙니다.';
const STALE_TEXT = '방금 새로고침이 실패했습니다 — 마지막으로 받은 목록이라 지금과 다를 수 있습니다.';
/** 마지막 성공 조회가 실제로 0건이었고, 그 뒤 새로고침이 막힌 경우. */
const STALE_EMPTY_TEXT = '마지막으로 받았을 때는 비어 있었습니다.';

function count(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
}

/** 사유가 있으면 아랫줄로 붙인다. 없으면 앞줄만 — 없는 말을 지어내지 않는다. */
function withNote(head: string, failNote?: string | null): string {
  const tail = typeof failNote === 'string' ? failNote.trim() : '';
  return tail ? `${head}\n${tail}` : head;
}

/**
 * 카드 하나(인스턴스 · 보유 종목 · 최근 체결)가 지금 무엇을 말해야 하는지 정한다.
 *
 * 세 카드가 **같은 `load()` 한 번**에 실려 오므로 판정도 한 벌이다 —
 * 카드마다 규칙이 갈리면 한 화면이 서로 반대되는 말을 하게 된다(화면㉕ 가 겪은 일).
 */
export function mockTradingSection(input: MockTradingSectionInput): MockTradingSectionView {
  const received = count(input.received);
  const failed = input.loadError === true;
  const everLoaded = input.everLoaded === true;

  if (failed && !everLoaded) {
    return {
      phase: 'never',
      countsKnown: false,
      countText: UNKNOWN_COUNT_TEXT,
      emptyText: withNote(FAILED_EMPTY_TEXT, input.failNote),
      staleNote: null,
    };
  }

  if (!failed && !everLoaded) {
    // 아직 첫 응답이 안 왔다. 0 건이라고 말할 근거가 없다.
    return {
      phase: 'loading',
      countsKnown: false,
      countText: UNKNOWN_COUNT_TEXT,
      emptyText: LOADING_TEXT,
      staleNote: null,
    };
  }

  const countText = received === null ? UNKNOWN_COUNT_TEXT : received.toLocaleString();

  /*
    ★받은 회가 0건이어도 «없다» 고 못 하는 때가 있다(§178)★ 서버가 일부 계좌를
    물어보지도 못한 회다. 그 사유가 있으면 「보유 없음」·「마지막으로 받았을 때는
    비어 있었습니다」를 **쓰지 않는다** — 둘 다 단정이고, 그 회에는 거짓이다.
    0건이 아닐 때는 아무것도 안 바꾼다(그 자리는 화면이 목록 아래에 따로 적는다).
  */
  const unknownEmpty =
    received === 0 && typeof input.unknownEmptyNote === 'string' && input.unknownEmptyNote.trim()
      ? input.unknownEmptyNote.trim()
      : null;

  if (failed) {
    // 받아 둔 것은 있는데 방금 새로고침이 막혔다. 목록은 지우지 않는다.
    return {
      phase: 'stale',
      countsKnown: received !== null,
      countText,
      emptyText: withNote(unknownEmpty ?? STALE_EMPTY_TEXT, input.failNote),
      staleNote: withNote(STALE_TEXT, input.failNote),
    };
  }

  return {
    phase: 'ok',
    countsKnown: received !== null,
    countText,
    emptyText: unknownEmpty ?? input.emptyLabel,
    staleNote: null,
  };
}

/**
 * 「자산 추이」 카드가 **차트를 그려도 되는가**(조각 ㊳¹³ᵃ).
 *
 * ★왜 별도 판정인가★ 이 카드는 빈 배열을 넘기면 차트가 스스로
 * 「매매 2건 이상 누적되면 자산 추이가 표시됩니다 (현재 0건)」 을 찍는다.
 * 그 말은 **성공해서 0건일 때만 참**이다. 조회가 막힌 것을 그렇게 그리면
 * 실패를 '아직 매매를 안 했다' 로 뒤집어 말하게 된다(§178) — 고치기 전
 * `app/mock-trading.tsx` 의 `catch { setSnapshots([]) }` 가 그것이었다.
 *
 * 그래서 그리는 자리는 둘뿐이다:
 *  · `ok` — 방금 받았다. 0건이면 0건이 맞다.
 *  · `stale` 인데 **손에 든 곡선이 있다** — 그 곡선은 사실이다(지금이 아닐 뿐이고,
 *    그 사실은 `staleNote` 가 따로 말한다).
 * `stale` 인데 0건이면 그 '0건' 은 마지막 성공 시점의 말이라 차트에 맡기지 않고
 * `emptyText`(「마지막으로 받았을 때는 비어 있었습니다.」)가 대신 말한다.
 */
export function showsTrendChart(view: MockTradingSectionView, received: number): boolean {
  if (!view.countsKnown) return false;
  return view.phase === 'ok' || received > 0;
}

/* ──────────────────────────────────────────────────────────────────────────
 * 「종목 선택」 빠른선택 시세 (조각 ㊳¹³ᶠ¹)
 * ────────────────────────────────────────────────────────────────────────── */

/**
 * ★고치기 전에 있던 것★ `app/mock-trading.tsx` 의 `loadQuotes()` 는 6종목을
 * `Promise.all` 로 한 번에 두드리고, 실패한 종목마다 `catch { return null }` 로
 * **예외를 통째로 버렸다.** 그래서 칩(`:408`)이 두 가지를 **같은 한 글자**로 찍었다:
 *  · 서버가 답은 했는데 값이 없다(`available === false`) — 그때는 「시세 없음」이 참이다.
 *  · 아예 못 물어봤다(`인증 만료` · `API Error: 500 — …` · `서버가 응답하지 않습니다
 *    (110초 대기) … 절전에서 깨어나는 중`) — 그때 「시세 없음」은 **거짓**이다(§178).
 * 고객은 여섯 칩이 전부 「시세 없음」인 것을 보고 *시장이 조용하다* 거나 *장이
 * 닫혔다* 고 읽었다. 실제로는 세션이 끊겨 있어, 그 상태로 주문가를 손으로 넣고
 * 매수를 눌러도 같은 이유로 막힌다.
 *
 * ★한 줄로 뭉뚱그려도 되는 자리인지 먼저 쟀다★ 여섯이 **같은 라우트**를 **같은
 * `Promise.all` 한 번에** 두드리므로 인증·네트워크·서버 실패는 여섯에 동시에,
 * 같은 사유로 난다 — 그때는 한 줄이 맞다. 사유가 갈리면 갈린 대로 전부 낸다.
 */
export const QUICK_QUOTE_ROUTE: QuoteRoute = {
  label: '모의투자 빠른선택 시세',
  path: '/api/paper-trading/quote',
};

/** 서버가 답했는데 값이 없다 — 종전 문구 그대로다(그때는 그 말이 맞다). */
export const QUOTE_ABSENT_TEXT = '시세 없음';
/** 못 물어봤다. '없다' 고 단정하지 않는다(§178). */
export const QUOTE_NOT_RECEIVED_TEXT = '받지 못함';

/** 칩 아래 한 줄. 값이 있으면 값, 없으면 **왜 없는지가 갈린다.** */
export function quickQuoteChipText(price: number | undefined, failed: boolean): string {
  if (price) return `${Math.round(price).toLocaleString()}원`;
  return failed ? QUOTE_NOT_RECEIVED_TEXT : QUOTE_ABSENT_TEXT;
}

/**
 * 「종목 선택」 카드 아래에 적을 안내문. 던져진 예외가 하나도 없으면 `null` —
 * 그때 칩의 「시세 없음」은 서버가 한 말이라 **덧붙일 것이 없다.**
 *
 * ★사유를 해석하지 않는다★ 문장은 `quoteFailNote` 한 벌 그대로 만든다.
 */
export function quickQuoteFailNote(errors: unknown[]): string | null {
  if (errors.length === 0) return null;

  const seen = new Set<string>();
  const distinct: unknown[] = [];
  for (const e of errors) {
    const key = rawErrorText(e) ?? '';
    if (seen.has(key)) continue;
    seen.add(key);
    distinct.push(e);
  }

  const head =
    `종목 ${errors.length}개의 시세를 받지 못했습니다. 시세가 없는 것이 아니라 받지 못한 것입니다.`;

  if (distinct.length === 1) return `${head}\n${quoteFailNote(QUICK_QUOTE_ROUTE, distinct[0])}`;

  // 사유가 갈렸다 — 하나로 줄이면 그중 하나는 거짓이 된다. 전부 내고 라우트는 한 번만.
  const bodies = distinct.map((e) => quoteFailNote(null, e)).join('\n');
  return `${head}\n${bodies}\n${quoteRouteLine(QUICK_QUOTE_ROUTE)}`;
}

/* ------------------------------------------------------------------ *
 * 세 카드의 성패를 «자기 라우트» 로 가른다 (조각 ᵈʳᵛ-ᵐᵏᵈᵛᵈ · 2026-09-27)
 * ------------------------------------------------------------------ */

/**
 * ★지어낸 문제가 아니다 · 소스로 셌다(추측 0건)★ 이 파일 머리말은 세 카드가
 * 「같은 `load()` 한 번에 실려 오므로 판정이 한 벌이어야 한다」고 적어 두었다.
 * 그 전제가 **거짓이었다** — `app/mock-trading.tsx` `load()` 는 세 라우트를 한
 * `Promise.all` 로 묶는데, 셋은 서로 다른 라우트이고 함께 터질 이유가 없다:
 *   · `/api/instances/dashboard` → 「잔고」 카드의 **총자산·손익**
 *   · `/api/account/holdings`    → 「보유 종목」 카드
 *   · `/api/account/executed`    → 「최근 체결」 카드
 * `Promise.all` 은 **하나만 거절돼도 통째로 throw** 하므로 ⑴ 이미 손에 들어온
 * 나머지 둘의 답이 `set…` 에 닿지 못해 **버려지고** ⑵ 한 `catch` 가 세 카드를
 * 모두 실패로 물들여, 멀쩡히 답한 카드가 「(—) 불러오지 못했습니다」로 섰다.
 * 첫 조회에 체결 장부만 막힌 고객은 **총자산도 보유도 못 보고** 주문 폼 앞에
 * 선다 — 형제 화면들이 이미 고친 그 병이다(`paperAccountLoadState` 머리말 ·
 * `paper-trading.tsx:53` · `paper-stats.tsx:50` · `ai-research.tsx:53` ·
 * `community.tsx:58` 은 전부 `settle()` 로 갈라 놓았고, 이 화면만 안 갈랐다).
 *
 * ★같은 화면이 이미 갈라 놓은 자리가 증거다★ 「자산 추이」(`snapStatus`)는
 * **다른 try·다른 라우트**라 자기 성패로 판정한다(조각 ㊳¹³ᵃ). 위 셋도 같은
 * 성질인데 한 묶음으로 남아 있었다.
 *
 * ★새 어휘를 0글자 지었다★ 문장은 `quoteFailNote` 한 벌이 짓고, 라우트 이름은
 * 계좌 탭이 쓰는 `HOLDINGS_ROUTE`·`EXECUTED_ROUTE`(`accountFailNote.ts`)와
 * 인스턴스 쪽 `INSTANCES_ROUTE`(`instancesFailNote.ts`)를 그대로 쓴다. 아래
 * 한 줄만 새로 짓는데, 그것도 「잔고」라는 **카드 제목 그대로**다.
 *
 * ★`settle()` 도 새로 짓지 않는다★ 형제 넷과 같은 `paperStatsLoadState` 것이다.
 */
export { settle } from './paperStatsLoadState';
export type { Settled } from './paperStatsLoadState';

/** 「잔고」 카드(총자산·손익)를 채우는 라우트. 라벨은 그 카드 제목 그대로다. */
export const MOCK_BALANCE_ROUTE: QuoteRoute = {
  label: '잔고',
  path: '/api/instances/dashboard',
};

/** 카드 하나의 조회 성패 — `mockTradingSection` 이 그대로 받는 세 칸이다. */
export interface MockTradingLoadStatus {
  loadError: boolean;
  everLoaded: boolean;
  failNote: string | null;
}

/**
 * 거절된 요청 하나를 그 카드의 `{loadError·everLoaded·failNote}` 로 접는다.
 *
 * ★`everLoaded` 를 실패가 내리지 않는다★ 「한 번도 못 받았다(`never`)」와
 * 「받아 뒀는데 방금 새로고침이 막혔다(`stale`)」는 다른 사실이고, 화면이 그
 * 둘에 다른 말을 한다(이 파일 위쪽 `mockTradingSection`). 그래서 실패한 회는
 * **앞서 받아 본 적이 있는지를 그대로 물려받는다.**
 *
 * ★사유를 해석하지 않는다★ 받은 예외를 `quoteFailNote` 에 그대로 넘긴다.
 */
export function mockTradingLoadStatus(
  outcome: { err: unknown },
  route: QuoteRoute,
  prevEverLoaded: boolean,
): MockTradingLoadStatus {
  if (outcome.err === null) {
    return { loadError: false, everLoaded: true, failNote: null };
  }
  return {
    loadError: true,
    everLoaded: prevEverLoaded === true,
    failNote: quoteFailNote(route, outcome.err),
  };
}
