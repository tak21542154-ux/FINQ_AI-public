// 폰 '모의투자 계좌' 화면의 두 조회를 따로 판정한다 (§178)
//
// 왜 있나 — 화면(`app/paper-account.tsx`)이 두 요청을 `Promise.all` 로 묶고
// `catch` 에서 **포트폴리오를 통째로 버렸다**(`:170~183` `setPortfolio(null)`).
// 그런데 둘은 서로 다른 라우트다:
//   · `/api/paper-trading/portfolio` → `paper_trading.py:101` — **`async` + 실시세 조회**
//     (`check_liquidations` → `get_portfolio`). 시세가 늦거나 막히면 여기서 터진다.
//   · `/api/paper-trading/trades`    → `paper_trading.py:144` — 순수 DB 읽기.
// 함께 터질 이유가 없는 둘인데, 체결 내역 하나만 막혀도 예수금·평가금액·총자산·
// 보유종목·예약주문이 전부 사라졌다(화면 `:402`·`:701`·`:753` 이 `portfolio &&` 게이트다).
// ★이 화면은 주문을 넣는 자리다★ 예수금이 안 보이면 고객은 주문을 못 넣는다.
//
// 반대 방향도 있었다 — 실패해도 `trades` 는 **안 지웠다.** 「계좌를 불러오지
// 못했습니다」 밑에 낡은 체결이 아무 표식 없이 남아, 방금 받은 것처럼 읽혔다.
//
// 판정 규칙은 형제 화면(`paperStatsLoadState.ts` — 조각 ㋓′ `a6ab53b4`)과
// `app/(tabs)/market.tsx:250~278` 의 `settle()` 을 그대로 따른다:
// **실패를 값으로 담고**(`null` 하나로 '없음' 과 '못 물어봄' 을 겸하지 않는다),
// 하나라도 받았으면 받은 것을 그린다.

import { quoteFailNote } from './quoteFailNote';
import { apiErrorText } from './apiErrorText';

/** 요청 하나의 결과. `null` 로 뭉개지 않으려고 실패도 값으로 담는다. */
export type Settled<T> = { data: T; err: null } | { data: null; err: unknown };

/** 실패를 값으로 바꾼다 — `market.tsx` 의 `settle()` 과 같은 몫이다. */
export function settle<T>(p: Promise<T>): Promise<Settled<T>> {
  return p.then(
    (data) => ({ data, err: null }) as Settled<T>,
    (err: unknown) => ({ data: null, err }) as Settled<T>,
  );
}

/**
 * 사유를 **고객이 읽을 말**로. (2026-09-07, 조각 ㉠³)
 *
 * ★지어낸 문제가 아니다★ 여기 들어오는 `err` 는 `api/client.ts` 가 던진 것이고,
 * 그 형식은 `API Error: <상태코드> — <사유>` 다. 서버까지 못 갔으면 React Native 가
 * 던지는 `Network request failed` 가 그대로 온다. 예전 이 함수는 `err.message` 를
 * **날것 그대로** 돌려줬고, 그 값이 화면 문장 안에 괄호로 박혔다 —
 * 「…조회에 실패했습니다(Network request failed)」.
 * PC 의 형제 판정은 이미 `lib/apiErrorText` 를 거친다
 * (`alpha-desktop/src/lib/communityBlockState.ts:65`) — 폰만 안 거쳤다.
 *
 * ★`client.ts` 의 throw 형식은 건드리지 않는다★ `app/login.tsx` 등이 그 문자열로
 * 분기하고 있다. **표시 직전에만** 걷어낸다.
 *
 * ★사유를 지어내지 않는다(§178)★ Error 도 문자열도 아니면 예전과 똑같이
 * 자리표시자('알 수 없는 오류')다 — 없는 사유를 만들지 않는다.
 */
function reason(err: unknown): string {
  if (err instanceof Error && err.message) return apiErrorText(err, '알 수 없는 오류');
  if (typeof err === 'string' && err !== '') return apiErrorText(err, '알 수 없는 오류');
  return '알 수 없는 오류';
}

/**
 * 둘 다 못 받은 회에 까닭을 **둘 다** 싣는다(§178 · 2026-09-20 조각 ᵈʳᵛ-h²).
 *
 * ★지어낸 문제가 아니다 · 소스로 셌다★ 종전 `allFailed` 갈래는 `input.trades.err` 를
 * **한 번도 읽지 않고** 잔고 쪽 사유 하나만 괄호에 넣었다. 두 라우트는 서로 다르다
 * (`paper_trading.py:101` 은 실시세를 타는 `async`, `:144` 는 순수 DB 읽기)라
 * 갈라진 사유가 나오는 회가 있고, 그때 고객은 **체결 쪽이 왜 막혔는지를 못 봤다.**
 *
 * ★새 어휘를 짓지 않는다★ 합치는 방식은 형제 `paperTradingLoadState.reasonTail`·
 * `paperStatsLoadState.reasonTail` 과 **같다** — 까닭이 하나면 이름을 안 붙이고,
 * 둘이 갈리면 「잔고: … 체결 내역: …」 로 가른다.
 */
function reasonTail(said: { name: string; reason: string }[]): string {
  if (said.length === 0) return '';
  const distinct = Array.from(new Set(said.map((x) => x.reason)));
  // 까닭이 하나면 이름을 붙이지 않는다 — 실패한 것이 무엇인지는 앞 문장이 이미 말했다.
  if (distinct.length === 1) return ` ${distinct[0]}`;
  return ' ' + said.map((x) => `${x.name}: ${x.reason}`).join(' ');
}

/**
 * 잔고를 못 받은 회에 붙이는 한 마디 — **이 화면은 주문을 넣는 자리다.**
 *
 * ★지어낸 문제가 아니다(2026-09-26 · 소스로 셌다 · 추측 0건)★ 예수금·주문가능·
 * 총자산 블록은 `app/paper-account.tsx:545` 의 `{portfolio && …}` 게이트 안에 있어
 * 잔고를 못 받으면 통째로 사라진다. 그런데 주문 폼(`:666~800`)은 그 게이트 **밖**이라
 * 그대로 열려 있고 [주문] 버튼도 `disabled={busy}` 하나뿐이다 — 고객은 얼마가
 * 있는지 모르는 채 수량을 쳐 넣는다.
 *
 * ★한 벌로 뺀 이유★ 종전에는 이 문장이 «잔고만 실패» 갈래에 손으로 박혀 있어,
 * **둘 다 실패한 회**(더 모르는 회)에는 한 글자도 안 나왔다. 잔고를 못 받은 것은
 * 두 갈래가 똑같으므로 같은 말이 나와야 한다. PC 의 형제 한 벌
 * (`alpha-desktop/src/lib/paperAccountLoadNote.ts:53` `PAPER_PORTFOLIO_FAIL_TAIL`)은
 * 이미 «잔고가 거절되면 언제나» 이 꼬리를 붙인다 — 폰만 한쪽 갈래에서 침묵했다.
 *
 * ★막지는 않는다★ 화면이 모르는 것을 근거로 주문을 차단하면 멀쩡한 주문까지
 * 못 넣는다(`:259` 가 적어 둔 그 규약). 말만 한다.
 */
export const PAPER_AMOUNT_UNKNOWN_ORDER_WARNING =
  '금액을 확인할 수 없는 동안에는 주문을 넣지 말고 다시 시도해 주세요.';

export type PaperAccountLoadState<P, T> = {
  /** 받아 온 잔고·보유·평가. 못 받았으면 null. */
  portfolio: P | null;
  /**
   * 받아 온 체결 내역. ★`null` 과 `[]` 는 다른 뜻이다★
   * `null` = 못 물어봤다 / `[]` = 물어봤고 정말 없다.
   */
  trades: T[] | null;
  /** 둘 다 못 받았다 — 화면에 그릴 것이 하나도 없다. */
  allFailed: boolean;
  /** 한쪽만 못 받았다 — 받은 쪽은 그대로 그리고, 못 받은 쪽만 사유를 낸다. */
  partial: boolean;
  /** 사유 상자 제목. 둘 다 성공이면 null(상자를 아예 내지 않는다). */
  errorTitle: string | null;
  /** 사유 상자 본문. 무엇을 못 받았는지 이름으로 말한다. */
  errorDesc: string | null;
};

export function paperAccountLoadState<P, T>(input: {
  portfolio: Settled<P>;
  trades: Settled<{ trades: T[] }>;
}): PaperAccountLoadState<P, T> {
  const pOk = input.portfolio.err === null;
  const tOk = input.trades.err === null;

  const portfolio = pOk ? input.portfolio.data : null;
  // 서버가 `trades` 를 빼먹고 200 을 주는 갈래가 있으면 빈 배열로 본다 —
  // 물어보기는 했으므로 '못 물어봄'(null)이 아니다.
  const trades = tOk ? (input.trades.data?.trades ?? []) : null;

  if (pOk && tOk) {
    return {
      portfolio, trades,
      allFailed: false, partial: false,
      errorTitle: null, errorDesc: null,
    };
  }

  if (!pOk && !tOk) {
    return {
      portfolio: null, trades: null,
      allFailed: true, partial: false,
      errorTitle: '모의투자 계좌를 불러오지 못했습니다',
      // ★원인을 고르지 않는다★ 종전에는 「네트워크·서버 상태를 확인한 뒤」 라고
      // 단정했다 — 서버가 500 으로 답한 회에도 고객이 제 와이파이만 붙잡았다.
      // 바로 아래 형제 두 갈래는 이미 「다시 시도해 주세요.」 만 적는다.
      // ★잔고를 못 받았으므로 주문 경고도 같이 낸다★ 종전에는 이 갈래만 그 말을
      //   빼먹어, **더 모르는 회**(둘 다 실패)에 오히려 경고가 사라졌다.
      //   그 문장 안에 「다시 시도해 주세요.」 가 들어 있어 같은 말이 겹치지 않는다.
      errorDesc:
        `잔고와 체결 내역을 모두 받지 못했습니다.${reasonTail([
          { name: '잔고', reason: reason(input.portfolio.err) },
          { name: '체결 내역', reason: reason(input.trades.err) },
        ])} ` +
        `${PAPER_AMOUNT_UNKNOWN_ORDER_WARNING} ` +
        '값을 지어내 채우지 않습니다.',
    };
  }

  // 한쪽만 실패 — 받은 쪽은 버리지 않는다.
  if (pOk) {
    return {
      portfolio, trades: null,
      allFailed: false, partial: true,
      errorTitle: '체결 내역을 불러오지 못했습니다',
      errorDesc:
        `잔고·보유·평가는 정상적으로 받아 아래에 그대로 표시했습니다. ` +
        `체결 내역만 조회에 실패했습니다(${reason(input.trades.err)}) — ` +
        '체결이 없다는 뜻이 아닙니다. 다시 시도해 주세요.',
    };
  }

  return {
    portfolio: null, trades,
    allFailed: false, partial: true,
    errorTitle: '잔고·보유·평가를 불러오지 못했습니다',
    errorDesc:
      `체결 내역은 정상적으로 받아 아래에 그대로 표시했습니다. ` +
      `예수금·평가금액·보유종목만 조회에 실패했습니다(${reason(input.portfolio.err)}) — ` +
      '잔고가 0 이거나 보유가 없다는 뜻이 아닙니다. ' +
      PAPER_AMOUNT_UNKNOWN_ORDER_WARNING,
  };
}

/* ------------------------------------------------------------------ *
 * 주문 폼의 **현재가 줄** (조각 ㊳¹³ᶜ · 2026-09-04)
 * ------------------------------------------------------------------ */

/**
 * ★왜 여기에 더하나★ 같은 화면의 `loadQuote`(`app/paper-account.tsx`)가
 * `} catch { setQuote(null); setPrice('') }` 로 예외를 **인자로 받지도 않고**
 * 버렸다. 그런데 시세 줄은 `{quote && …}` 게이트 안에 있어서, 실패하면 줄이
 * **통째로 사라진다** — 화면은 한 마디도 하지 않고 주문가 입력칸까지 빈다.
 * 고객이 보는 것은 '아직 안 골랐을 때' 와 구분되지 않는 빈 폼이고, 지정가
 * 주문이라 값을 **손으로 지어 넣게 된다**(§178 — 이 화면은 주문을 넣는 자리다).
 *
 * `available === false` 갈래는 이미 `quote.reason` 을 같은 자리에 찍는다.
 * 그러니 새 자리를 만들 필요가 없다 — **같은 모양으로 실으면 된다.**
 *
 * ★새 표기 규칙 0개★ 사유 문장은 `quoteFailNote` 한 벌 그대로고, 새로 지은
 * 글자는 라우트 한 줄뿐이다. 사유를 해석하지 않는다 — 받은 말을 그대로 전한다.
 */

/** 현재가를 두드리는 라우트 — 문의가 오면 이 한 줄로 어디가 막혔는지 갈린다. */
export const PAPER_QUOTE_ROUTE = {
  label: '모의투자 현재가',
  path: '/api/paper-trading/quote',
} as const;

/**
 * 첫 줄은 **어느 갈래에서도 참인 관측 사실**이다. 화면이 이미 갖고 있던
 * 문구(`available === false` 의 기본값)와 같은 말이라 새로 짓지 않았다.
 */
export const PAPER_QUOTE_FAIL_HEAD = '현재가를 가져오지 못했습니다.';

/**
 * 현재가 조회가 **터졌을 때** 그 자리에 적을 안내문.
 *
 * ★`available === false` 와 섞지 않는다★ 그쪽은 서버가 이유를 담아 200 으로
 * 답한 것이라 `quote.reason` 이 이미 있다. 여기는 요청 자체가 실패한 갈래다.
 */
export function paperQuoteFailNote(err: unknown): string {
  return `${PAPER_QUOTE_FAIL_HEAD}\n${quoteFailNote(PAPER_QUOTE_ROUTE, err)}`;
}
