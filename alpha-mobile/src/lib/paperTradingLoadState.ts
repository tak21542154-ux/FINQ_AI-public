// 폰 '모의투자' 메인 화면의 세 조회를 따로 판정한다 (§178)
//
// 왜 있나 — 화면(`app/paper-trading.tsx`)이 세 요청을 `Promise.all` 로 묶고
// `catch` 에서 **셋 다 버렸다**(`:46~58`). 그런데 셋은 서로 다른 라우트다:
//   · `/api/ai/paper/summary`        → `paper_trading.get_portfolio_summary`
//   · `/api/ai/paper/trades`         → 거래 로그
//   · `/api/ai/paper/equity-history` → 자산 추이(차트용)
//     (`app/api/routes/ai_paper_trading.py:24·29·37` — 서로 다른 핸들러다)
// 그래서 자산 추이 하나만 막혀도 **이미 손에 들어온** 총 자산·수익률·보유 종목과
// 거래 로그가 통째로 사라지고 「모의투자 정보를 가져오지 못했습니다」만 남았다.
// 받아 온 것을 버리는 것도 §178 위반이다 — 있는 것을 없다고 말한 것이다.
//
// 판정 규칙은 조각 ㋓′(`src/lib/paperStatsLoadState.ts`)와 같다: **실패를 값으로
// 담고**(`null` 하나로 '없음' 과 '못 물어봄' 을 겸하지 않는다), 하나라도 받았으면
// 받은 것을 그린다. `settle()` 도 새로 짓지 않고 그쪽 것을 그대로 쓴다.

import type { Settled } from './paperStatsLoadState';
import { apiErrorText } from './apiErrorText';

export { settle } from './paperStatsLoadState';
export type { Settled } from './paperStatsLoadState';

/** 화면에서 부르는 이름. 사유 문구가 무엇을 못 받았는지 이름으로 말한다. */
const NAME = {
  summary: '요약(총 자산·수익률·보유 종목)',
  trades: '거래 로그',
  equity: '자산 추이',
} as const;

/**
 * 못 받은 까닭을 **버리지 않는다**(§178 · 2026-09-20 조각 ᵈʳᵛ-h).
 *
 * ★지어낸 문제가 아니다 · 소스로 셌다★ 이 함수는 `Settled.err` 를 **한 번도 읽지**
 * **않았다** — 세 조회가 어떻게 실패했든 아래 사유 상자는 언제나 같은 고정 문장을
 * 냈고, 셋 다 실패한 회에는 「네트워크·서버 상태를 확인해 주세요.」 라고 **원인까지**
 * **단정**했다. 그런데 이 세 라우트(`app/api/routes/ai_paper_trading.py:24·29·37`)는
 * 인증을 걸지 않으므로(소스로 셌다) 여기 떨어지는 실패는 대부분 **서버가 답한 회**다:
 *   · `API Error: 500 — <사유>` — 서버가 받고 거절했다. 고객 인터넷은 멀쩡하다.
 *   · `서버가 응답하지 않습니다 (110초 대기). 서버가 절전에서 깨어나는 중일 수
 *     있습니다 — …` — `timedFetch` 의 콜드스타트 갈래(`src/api/client.ts:151`).
 *     우리는 「깨어나는 중」임을 **알고 있는데** 고객에게는 안 알려 줬다.
 *   · `Network request failed` — 이때만 「닿지 못했다」이고, 그것도 고객 인터넷인지는
 *     모른다(`apiErrorText` 머리말의 2026-09-18 실측).
 *
 * ★새 어휘를 짓지 않는다★ 던져진 값을 고객이 읽을 한국어로 바꾸는 한 벌은 폰에
 * 이미 있다(`apiErrorText`). 사유가 없으면 **사유 자리를 통째로 뺀다** — 형제
 * `instanceFillsThrownNote` 와 합치는 방식까지 같다.
 */
function reasonTail(said: { name: string; reason: string }[]): string {
  if (said.length === 0) return '';
  const distinct = Array.from(new Set(said.map((x) => x.reason)));
  // 까닭이 하나면 이름을 붙이지 않는다 — 실패한 것이 무엇인지는 앞 문장이 이미 말했다.
  if (distinct.length === 1) return ` ${distinct[0]}`;
  return ' ' + said.map((x) => `${x.name}: ${x.reason}`).join(' ');
}

export type PaperTradingLoadState<S, T, E> = {
  /** 받아 온 요약. 못 받았으면 null. */
  summary: S | null;
  /** 받아 온 거래 로그. ★`null` = 못 물어봄, `[]` = 체결이 없음★ 둘은 다르다. */
  trades: T[] | null;
  /** 받아 온 자산 추이. ★`null` = 못 물어봄, `[]` = 아직 기록이 없음★ */
  equity: E[] | null;
  /** 셋 다 못 받았다 — 화면에 그릴 것이 하나도 없다. */
  allFailed: boolean;
  /** 일부만 못 받았다 — 받은 것은 그대로 그리고 못 받은 것만 사유를 낸다. */
  partial: boolean;
  /** 사유 상자 제목. 셋 다 성공이면 null(상자를 아예 내지 않는다). */
  errorTitle: string | null;
  /** 사유 상자 본문. 무엇을 못 받고 무엇을 받았는지 이름으로 말한다. */
  errorDesc: string | null;
};

export function paperTradingLoadState<S, T, E>(input: {
  summary: Settled<S>;
  trades: Settled<T[]>;
  equity: Settled<E[]>;
}): PaperTradingLoadState<S, T, E> {
  const summaryOk = input.summary.err === null;
  const tradesOk = input.trades.err === null;
  const equityOk = input.equity.err === null;

  const summary = summaryOk ? input.summary.data : null;
  const trades = tradesOk ? input.trades.data : null;
  const equity = equityOk ? input.equity.data : null;

  const failed: string[] = [];
  const kept: string[] = [];
  /** 못 받은 것 중 **까닭까지 손에 쥔** 것. 없는 까닭은 지어내지 않는다(§178). */
  const said: { name: string; reason: string }[] = [];
  const mark = (isOk: boolean, name: string, err: unknown) => {
    if (isOk) { kept.push(name); return; }
    failed.push(name);
    const reason = apiErrorText(err, '').trim();
    if (reason) said.push({ name, reason });
  };
  mark(summaryOk, NAME.summary, input.summary.err);
  mark(tradesOk, NAME.trades, input.trades.err);
  mark(equityOk, NAME.equity, input.equity.err);
  const tail = reasonTail(said);

  if (failed.length === 0) {
    return {
      summary, trades, equity,
      allFailed: false, partial: false, errorTitle: null, errorDesc: null,
    };
  }

  if (kept.length === 0) {
    return {
      summary: null, trades: null, equity: null,
      allFailed: true,
      partial: false,
      errorTitle: '모의투자 정보를 가져오지 못했습니다',
      // ★원인을 고르지 않는다★ 종전에는 「네트워크·서버 상태를 확인해 주세요.」 라고
      // 단정했다 — 서버가 500 으로 답한 회에도 고객이 제 와이파이만 붙잡았다.
      // 아는 만큼(=던져진 사유)만 싣고, 다시 시도 권유는 화면이 이미 붙인다
      // (`app/paper-trading.tsx:159` — 「화면을 아래로 당기면 다시 시도합니다.」).
      errorDesc:
        `요약·거래 로그·자산 추이를 모두 받지 못했습니다.${tail} ` +
        '예시 성과로 대체하지 않습니다.',
    };
  }

  // 일부만 실패 — 받은 것은 버리지 않는다.
  return {
    summary, trades, equity,
    allFailed: false,
    partial: true,
    errorTitle: `${failed.join('·')}를 불러오지 못했습니다`,
    errorDesc:
      `${kept.join('·')}는 정상적으로 받아 아래에 그대로 표시했습니다. ` +
      `${failed.join('·')}만 조회에 실패했습니다 — 값이 0 이거나 기록이 없다는 뜻이 아닙니다.${tail} ` +
      '화면을 아래로 당기면 다시 시도합니다.',
  };
}
