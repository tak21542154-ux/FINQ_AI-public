/**
 * aiResearchMetricLabels — 「🔬 AI 매매 연구실」의 **지표 이름표 넷**을 한 곳에서 낸다.
 *
 * ★왜 있나(실측 2026-10-02 · 추측 0건)★ 이 화면은 **같은 지표 넷을 두 번** 보여 주는데
 * 두 자리의 이름표가 **서로 달랐고 둘 다 영문이 섞여 있었다** ::
 *
 *     챔피언 카드(`app/ai-research.tsx:149`)  점수 / Sharpe / MaxDD / 거래
 *     실험 이력 줄(`app/ai-research.tsx:205`)  score / Sharpe / DD   / trades
 *
 * 즉 ⑴ 같은 수를 위에서는 「점수」, 바로 밑에서는 `score` 라 적었고 ⑵ 같은 낙폭을
 * `MaxDD` 와 `DD` **두 가지 영문 줄임말**로 적었다. 고객이 위아래를 맞대어 읽을 수
 * 없는 자리였다.
 *
 * ★이 화면에 닿는 길이 둘이다★ 홈 탭 「🔬 AI 매매 연구실」(`app/(tabs)/index.tsx:395`)·
 * 시스템 탭(`app/(tabs)/system.tsx:476`) · 이력을 주는 `GET /api/ai/autoresearch/
 * experiments` 는 **공개 라우트**다(`ai_autoresearch.py:58`). 그 줄은 고객이
 * 「이 전략을 믿어도 되나」를 재는 자리다(`src/lib/aiResearchLineHeights.ts:5`).
 *
 * ★앱 전수 글자 시험이 왜 못 잡았나★ `customerWordingSurface.test.ts` 의 뽑개는
 * 한글이 **섞인** 텍스트 노드만 모은다(`[가-힣]`) — `score 0.42`·`DD 3.40%` 처럼
 * 순영문으로 나가는 글자는 그 그물을 통째로 빠져나간다. 앞 회차(`98c1f5527`)가
 * 같은 줄의 판정(`✗ DISCARDED`)을 걷어내며 그 구멍을 재어 두었고, 이 조각이 그
 * 구멍에서 나온 나머지 넷이다.
 *
 * ★★새 어휘를 **0개** 지었다 — 넷 다 이 저장소가 고객에게 이미 쓰는 낱말이다★★
 *   · 「점수」   — 이 화면의 챔피언 카드가 이미 쓴다(`ai-research.tsx:149`) ·
 *                 「📰 브리핑」도 쓴다(`briefing.tsx:226` — 「점수 72」).
 *   · 「샤프」   — 「🛒 마켓 상세」가 쓴다(`marketplace-detail.tsx:717`) · PC 백테스트
 *                 미리보기도 같은 낱말이다(`BacktestPreviewModal.tsx:273`).
 *   · 「최대낙폭」 — 「🛒 마켓 상세」(`marketplace-detail.tsx:698` — 「최대낙폭(MDD)」)·
 *                 「모의 성과」(`paper-performance.tsx:369`)·「예약매매 만들기」
 *                 (`scheduled-new.tsx:2087`) 셋이 쓴다.
 *   · 「거래수」 — 「🛒 마켓 상세」가 쓴다(`marketplace-detail.tsx:715`) · PC 백테스트
 *                 결과도 같은 낱말이다(`BacktestModal.tsx:526` — 「총 거래수」).
 * ★「샤프지수」·「폐기」처럼 더 긴/센 말을 지어 쓰지 않았다★ — PC·폰이 갈라진다.
 *
 * ★★글자가 **한 벌**에서 나온다 — 갈라 두면 또 어긋난다★★ 종전에 두 자리가 어긋나
 * 있었던 것이 바로 «같은 이름표를 두 군데 손으로 적어 둔» 탓이다. 그래서 챔피언
 * 카드와 실험 이력 줄이 **이 파일 하나**를 부른다(시험이 두 자리를 같이 못 박는다).
 *
 * ★★고객이 잃는 것이 0건이다 — 재고 나서 적는다(§178)★★
 * 실측 하네스 `_measure_airesmetric.cjs` · 결과 `_airesmetric_measured.json`
 * (폰 폭 360·390·412·430 × 글씨배율 100·115·130·145% = **16칸 전수**) ::
 *   ⑴ 챔피언 카드 이름표는 **한 칸도 접히지 않는다** — 네 칸 전부 1줄이다.
 *      가장 긴 「최대낙폭」(4글자)이 가장 좁은 셀(360px → **77.0px**)에서도,
 *      가장 큰 배율(145% → 글씨 15.95px)에서도 1줄이다.
 *   ⑵ 실험 이력 칩 줄의 **상자 높이가 16칸 전부 종전과 똑같다**
 *      (100% 16px · 115% 19px · 130% 21px · 145% 24px — 접히는 배율도 그대로).
 *      ★단위 「건」을 붙이면 이것이 깨진다 — 재서 알았다★ 「거래수 1,234건」으로
 *      적으면 360px 는 **115% 부터**, 390px 는 130% 부터, 430px 는 145% 부터
 *      두 줄로 접혔다(50·54·60px). 그래서 「건」을 **빼고** 적는다 — 이름표가
 *      「거래수」라 단위 없이도 셈이라는 것이 읽힌다.
 *   ★`expMetrics` 는 `flexWrap: 'wrap'` 이고 두 자리 다 `numberOfLines` 가 0건이라
 *   접혀도 **잘리는 글자는 없다**★ — 그래도 종전 높이를 지키는 꼴을 골랐다.
 *   ★하네스가 RN 의 `flexShrink: 0` 기본값을 쓴다★ web 기본값 1 을 그대로 두면
 *   칩이 줄어들어 「접히지 않는다」고 **거짓으로** 재게 된다(처음 한 번 그렇게 쟀다).
 *
 * ★기계가 읽는 칸 0개 변경★ 서버 응답 필드(`score`·`sharpe`·`max_drawdown_pct`·
 * `num_trades`)는 이름도 값도 그대로 오고 간다 — 이 파일은 **그리는 글자만** 만든다.
 * 넷 다 `number`(널 아님)로 선언되어 있다(`src/api/client.ts:2754`·`:3136`) —
 * 없는 널 갈래를 지어 막지 않는다(§178).
 */

/** 지표 넷의 이름표 — 챔피언 카드와 실험 이력 줄이 **같은 이 한 벌**을 쓴다. */
export const AI_RESEARCH_METRIC_LABELS = {
  score: '점수',
  sharpe: '샤프',
  maxDrawdown: '최대낙폭',
  trades: '거래수',
} as const;

export type AiResearchMetricKey = keyof typeof AI_RESEARCH_METRIC_LABELS;

/** 실험 이력 줄이 그리는 칩 하나. `key` 는 시험·배열 키 용도이고 화면에 안 나간다. */
export interface ExperimentMetricChip {
  key: AiResearchMetricKey;
  text: string;
}

/**
 * 실험 한 줄의 지표 넉 칩. ★서버 숫자를 가공하지 않는다★ 자리수도 종전 그대로다
 * (`score`·`sharpe` 소수 둘 · `max_drawdown_pct` 소수 둘 + `%`).
 * 거래수만 `toLocaleString()` 으로 세자리 쉼표를 넣는다 — **챔피언 카드가 이미
 * 그렇게 적고 있어서**(`num_trades.toLocaleString()`) 위아래가 같아진다.
 */
export function experimentMetricChips(exp: {
  score: number;
  sharpe: number;
  max_drawdown_pct: number;
  num_trades: number;
}): ExperimentMetricChip[] {
  const L = AI_RESEARCH_METRIC_LABELS;
  return [
    { key: 'score', text: `${L.score} ${exp.score.toFixed(2)}` },
    { key: 'sharpe', text: `${L.sharpe} ${exp.sharpe.toFixed(2)}` },
    { key: 'maxDrawdown', text: `${L.maxDrawdown} ${exp.max_drawdown_pct.toFixed(2)}%` },
    { key: 'trades', text: `${L.trades} ${exp.num_trades.toLocaleString()}` },
  ];
}
