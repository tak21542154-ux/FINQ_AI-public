// 폰 '모의투자 상세 통계' 화면의 두 조회를 따로 판정한다 (§178)
//
// 왜 있나 — 화면(`app/paper-stats.tsx`)이 두 요청을 `Promise.all` 로 묶고
// `catch` 에서 **둘 다 `null` 로 버렸다**(`:45~57`). 그런데 둘은 서로 다른
// 엔드포인트다:
//   · `/api/ai/paper/stats`    → `paper_stats.get_full_stats`
//   · `/api/ai/paper/accuracy` → `signal_accuracy.analyze_accuracy`
//     (`ai_paper_trading.py:54~58` — 라우트 안에서 **지연 import** 라 따로 터진다)
// 그래서 정확도 쪽만 막혀도 **이미 손에 들어온** 누적 통계·일별 손익·종목별
// 기여도가 통째로 사라지고 「모의투자 통계를 불러오지 못했습니다」만 남았다.
// 받아 온 것을 버리는 것도 §178 위반이다 — 있는 것을 없다고 말한 것이다.
//
// 같은 병을 `app/(tabs)/market.tsx:250~278`(`IssueSubtab`)이 이미 고쳐 뒀다.
// 판정 규칙을 그쪽에 맞춘다: **실패를 값으로 담고**(`null` 하나로 '없음' 과
// '못 물어봄' 을 겸하지 않는다), 하나라도 받았으면 받은 것을 그린다.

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
 * 못 받은 까닭을 **버리지 않는다**(§178 · 2026-09-20 조각 ᵈʳᵛ-h¹).
 *
 * ★지어낸 문제가 아니다 · 소스로 셌다★ 이 함수는 `Settled.err` 를 **한 번도 읽지**
 * **않았다** — 두 조회가 어떻게 실패했든 사유 상자는 언제나 같은 고정 문장을 냈고,
 * 둘 다 실패한 회에는 「네트워크·서버 상태를 확인한 뒤」 라고 **원인까지 단정**했다.
 * 그런데 이 두 라우트(`app/api/routes/ai_paper_trading.py:47·54`)는 인증을 걸지
 * 않으므로 여기 떨어지는 실패는 대부분 **서버가 답한 회**다(`API Error: 500 — <사유>`).
 * 정확도 쪽은 라우트 안에서 **지연 import** 라 그 import 가 터진 회도 여기로 온다.
 * 콜드스타트 갈래(`src/api/client.ts`)는 우리가 「절전에서 깨어나는 중」임을
 * **알고 있는데** 그 말을 버리고 있었다.
 *
 * ★새 어휘를 짓지 않는다★ 던져진 값을 고객이 읽을 한국어로 바꾸는 한 벌은 폰에
 * 이미 있다(`apiErrorText`). 사유가 없으면 **사유 자리를 통째로 뺀다** — 합치는
 * 방식까지 형제 `paperTradingLoadState.reasonTail` 과 같다.
 */
function reasonTail(said: { name: string; reason: string }[]): string {
  if (said.length === 0) return '';
  const distinct = Array.from(new Set(said.map((x) => x.reason)));
  // 까닭이 하나면 이름을 붙이지 않는다 — 실패한 것이 무엇인지는 앞 문장이 이미 말했다.
  if (distinct.length === 1) return ` ${distinct[0]}`;
  return ' ' + said.map((x) => `${x.name}: ${x.reason}`).join(' ');
}

export type PaperStatsLoadState<S, A> = {
  /** 받아 온 통계. 못 받았으면 null. */
  stats: S | null;
  /** 받아 온 정확도. 못 받았으면 null. */
  accuracy: A | null;
  /** 둘 다 못 받았다 — 화면에 그릴 것이 하나도 없다. */
  allFailed: boolean;
  /** 한쪽만 못 받았다 — 받은 쪽은 그대로 그리고, 못 받은 쪽만 사유를 낸다. */
  partial: boolean;
  /** 사유 상자 제목. 둘 다 성공이면 null(상자를 아예 내지 않는다). */
  errorTitle: string | null;
  /** 사유 상자 본문. 무엇을 못 받았는지 이름으로 말한다. */
  errorDesc: string | null;
};

export function paperStatsLoadState<S, A>(input: {
  stats: Settled<S>;
  accuracy: Settled<A>;
}): PaperStatsLoadState<S, A> {
  const statsOk = input.stats.err === null;
  const accOk = input.accuracy.err === null;

  const stats = statsOk ? input.stats.data : null;
  const accuracy = accOk ? input.accuracy.data : null;

  /** 못 받은 것 중 **까닭까지 손에 쥔** 것. 없는 까닭은 지어내지 않는다(§178). */
  const said: { name: string; reason: string }[] = [];
  const mark = (isOk: boolean, name: string, err: unknown) => {
    if (isOk) return;
    const reason = apiErrorText(err, '').trim();
    if (reason) said.push({ name, reason });
  };
  mark(statsOk, '누적 통계', input.stats.err);
  mark(accOk, '신호 정확도', input.accuracy.err);
  const tail = reasonTail(said);

  if (statsOk && accOk) {
    return { stats, accuracy, allFailed: false, partial: false, errorTitle: null, errorDesc: null };
  }

  if (!statsOk && !accOk) {
    return {
      stats: null,
      accuracy: null,
      allFailed: true,
      partial: false,
      errorTitle: '모의투자 통계를 불러오지 못했습니다',
      // ★원인을 고르지 않는다★ 종전에는 「네트워크·서버 상태를 확인한 뒤」 라고
      // 단정했다 — 서버가 500 으로 답한 회에도 고객이 제 와이파이만 붙잡았다.
      // 아는 만큼(=던져진 사유)만 싣는다. 다시 시도 권유는 그대로 둔다(읽기 전용
      // 조회라 다시 당겨도 이중 주문 같은 것이 없다).
      errorDesc:
        `누적 통계와 신호 정확도를 모두 받지 못했습니다.${tail} ` +
        '당겨서 새로고침해 주세요. 예시 성과로 대체하지 않습니다.',
    };
  }

  // 한쪽만 실패 — 받은 쪽은 버리지 않는다.
  const failed = statsOk ? '신호 정확도' : '누적 통계';
  const kept = statsOk ? '누적 통계·일별 손익·종목별 기여도' : '신호 정확도';

  return {
    stats,
    accuracy,
    allFailed: false,
    partial: true,
    errorTitle: `${failed}를 불러오지 못했습니다`,
    errorDesc:
      `${kept}는 정상적으로 받아 아래에 그대로 표시했습니다. ` +
      `${failed}만 조회에 실패했습니다 — 값이 0 이거나 기록이 없다는 뜻이 아닙니다.${tail} ` +
      '당겨서 새로고침해 주세요.',
  };
}
