// 폰 '🔬 AI 매매 연구실' 화면의 두 조회를 따로 판정한다 (§178)
//
// 왜 있나 — 화면(`app/ai-research.tsx`)이 두 요청을 `Promise.all` 로 묶고
// `catch` 에서 **둘 다 버렸다**(`:36~47` `setBest(null)` · `setExperiments([])`).
// 그런데 둘은 서로 다른 라우트이고 서로 다른 함수가 답한다:
//   · `/api/ai/autoresearch/best`        → `ai_autoresearch.py:46`
//     `get_champion()` 이 없으면 **`seed_baseline()` 까지 부른다** — 여기가 제일 무겁다.
//   · `/api/ai/autoresearch/experiments` → `ai_autoresearch.py:58`
//     `list_experiments(limit, asset_class)` — 목록 읽기 하나뿐이다.
// 함께 터질 이유가 없는 둘인데, 실험 이력 하나만 막혀도 **이미 손에 들어온**
// 챔피언 전략 카드(점수·Sharpe·MaxDD·거래수)와 핵심 파라미터가 통째로 사라졌다.
// 받아 온 것을 버리는 것도 §178 위반이다 — 있는 것을 없다고 말한 것이다.
//
// 판정 규칙은 형제 화면(`paperStatsLoadState.ts` — 조각 ㋓′ `a6ab53b4`,
// `paperAccountLoadState.ts` — 조각 ㋓⁗ `563c8b53`)을 그대로 따른다:
// **실패를 값으로 담고**(`null` 하나로 '없음' 과 '못 물어봄' 을 겸하지 않는다),
// 하나라도 받았으면 받은 것을 그린다.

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
const UNKNOWN_REASON = '알 수 없는 오류';

function reason(err: unknown): string {
  if (err instanceof Error && err.message) return apiErrorText(err, UNKNOWN_REASON);
  if (typeof err === 'string' && err !== '') return apiErrorText(err, UNKNOWN_REASON);
  return UNKNOWN_REASON;
}

// ── 실험 이력 빈상태(못 받은 회)의 설명 줄 ─────────────────────────────────
// ★왜 여기로 옮겼나★ 화면(`app/ai-research.tsx`)이 이 줄을 **손수** 적고 있었고,
// 그 문장은 사유를 얻은 회에도 늘 「네트워크·서버 상태를 확인한 뒤」였다. 그래서
// 세션이 만료된 날 화면 위 사유 상자는 「세션이 만료되었습니다. 다시 로그인해주세요.」
// 라고 말하는데 바로 아래 빈상태는 「네트워크·서버 상태를 확인하라」고 해, 한 화면의
// 위아래가 **서로 다른 할 일**을 시켰다. 형제 화면들은 이미 사유를 앞세운다
// (`signalsFailNote`·`moversFailNote`·`recordsFailNote` — 사유가 없을 때만 종전 문구).
// ★새 어휘를 짓지 않는다★ 아래 세 토막은 전부 **이 파일·이 화면이 이미 쓰던 말**이다.
/** 사유를 한 마디도 못 얻었을 때만 쓰는 종전 앞말 — 그때는 이 말이 맞다. */
const NO_REASON_LEAD = '네트워크·서버 상태를 확인한 뒤 ';
/** 갈래를 가리지 않고 참인 '다음에 할 일'. */
const PULL_TO_REFRESH = '당겨서 새로고침해 주세요.';
/** §178 을 고객에게 못박는 뒷문장 — 갈래와 무관하게 늘 참이라 항상 남는다. */
const NOT_ABSENT = '실험이 없다는 뜻이 아니며, 예시 성과로 대체하지 않습니다.';

/** 사유를 못 얻은 회의 설명 줄 — 화면이 손수 적던 그 문장 **그대로**다. */
export const EXPERIMENTS_EMPTY_NO_REASON_DESC = `${NO_REASON_LEAD}${PULL_TO_REFRESH} ${NOT_ABSENT}`;

function experimentsEmptyDesc(err: unknown): string {
  const r = reason(err);
  //  사유가 자리표시자면 우리는 아무것도 모른다 — 종전 문구가 맞다(§178).
  if (r === UNKNOWN_REASON) return EXPERIMENTS_EMPTY_NO_REASON_DESC;
  return `실험 이력 조회에 실패했습니다(${r}) — ${NOT_ABSENT} ${PULL_TO_REFRESH}`;
}

export type AiResearchLoadState<B, E> = {
  /** 받아 온 챔피언 전략. 못 받았으면 null. */
  best: B | null;
  /**
   * 받아 온 실험 이력. ★`null` 과 `[]` 는 다른 뜻이다★
   * `null` = 못 물어봤다 / `[]` = 물어봤고 정말 실험이 없다.
   */
  experiments: E[] | null;
  /** 챔피언 전략만 못 받았는지 — 카드가 말없이 사라지는 자리다. */
  bestFailed: boolean;
  /** 실험 이력을 못 받았는지 — 빈 목록을 '실험이 없다' 로 읽으면 안 되는 자리다. */
  experimentsFailed: boolean;
  /** 둘 다 못 받았다 — 화면에 그릴 것이 하나도 없다. */
  allFailed: boolean;
  /** 한쪽만 못 받았다 — 받은 쪽은 그대로 그리고, 못 받은 쪽만 사유를 낸다. */
  partial: boolean;
  /** 사유 상자 제목. 둘 다 성공이면 null(상자를 아예 내지 않는다). */
  errorTitle: string | null;
  /** 사유 상자 본문. 무엇을 못 받았는지 이름으로 말한다. */
  errorDesc: string | null;
  /**
   * 실험 이력 **빈상태**의 설명 줄. 실험 이력을 받은 회에는 null(빈상태가 '정말 없다'
   * 라서 다른 문장을 쓴다). 못 받은 회에는 사유를 이름으로 말한다 — 화면이 이 줄을
   * 손수 적으면 위 사유 상자와 갈린다.
   */
  experimentsEmptyDesc: string | null;
};

export function aiResearchLoadState<B, E>(input: {
  best: Settled<B>;
  experiments: Settled<{ items: E[] }>;
}): AiResearchLoadState<B, E> {
  const bOk = input.best.err === null;
  const eOk = input.experiments.err === null;

  const best = bOk ? input.best.data : null;
  // 서버가 `items` 를 빼먹고 200 을 주는 갈래가 있으면 빈 배열로 본다 —
  // 물어보기는 했으므로 '못 물어봄'(null)이 아니다.
  const experiments = eOk ? (input.experiments.data?.items ?? []) : null;

  if (bOk && eOk) {
    return {
      best, experiments,
      bestFailed: false, experimentsFailed: false,
      allFailed: false, partial: false,
      errorTitle: null, errorDesc: null,
      experimentsEmptyDesc: null,
    };
  }

  if (!bOk && !eOk) {
    return {
      best: null, experiments: null,
      bestFailed: true, experimentsFailed: true,
      allFailed: true, partial: false,
      errorTitle: '연구 결과를 불러오지 못했습니다',
      errorDesc:
        `챔피언 전략과 실험 이력을 모두 받지 못했습니다(${reason(input.best.err)}). ` +
        '네트워크·서버 상태를 확인한 뒤 당겨서 새로고침해 주세요. ' +
        '예시 성과로 대체하지 않습니다.',
      experimentsEmptyDesc: experimentsEmptyDesc(input.experiments.err),
    };
  }

  // 한쪽만 실패 — 받은 쪽은 버리지 않는다.
  if (bOk) {
    return {
      best, experiments: null,
      bestFailed: false, experimentsFailed: true,
      allFailed: false, partial: true,
      errorTitle: '실험 이력을 불러오지 못했습니다',
      errorDesc:
        '챔피언 전략과 핵심 파라미터는 정상적으로 받아 아래에 그대로 표시했습니다. ' +
        `실험 이력만 조회에 실패했습니다(${reason(input.experiments.err)}) — ` +
        '실험이 없다는 뜻이 아닙니다. 당겨서 새로고침해 주세요.',
      experimentsEmptyDesc: experimentsEmptyDesc(input.experiments.err),
    };
  }

  return {
    best: null, experiments,
    bestFailed: true, experimentsFailed: false,
    allFailed: false, partial: true,
    errorTitle: '챔피언 전략을 불러오지 못했습니다',
    errorDesc:
      '실험 이력은 정상적으로 받아 아래에 그대로 표시했습니다. ' +
      `현재 챔피언 전략과 핵심 파라미터만 조회에 실패했습니다(${reason(input.best.err)}) — ` +
      '챔피언이 없다는 뜻이 아닙니다. 당겨서 새로고침해 주세요.',
    experimentsEmptyDesc: null,
  };
}
