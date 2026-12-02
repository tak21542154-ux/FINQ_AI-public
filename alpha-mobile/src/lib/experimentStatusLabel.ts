/**
 * experimentStatusLabel — 「🔬 AI 매매 연구실」 실험 이력 줄의 **판정 한 낱말**.
 *
 * ★왜 있나(실측 2026-10-02 · 추측 0건)★ `app/ai-research.tsx:193` 은 판정을
 * **영문 대문자**로 적고 있었다 ::
 *
 *     {kept ? '✓ KEPT' : '✗ DISCARDED'}
 *
 * 그 줄은 고객이 **「이 전략을 믿어도 되나」를 재는** 자리다
 * (`src/lib/aiResearchLineHeights.ts:5` 가 그렇게 적어 두었다). 그런데 그 판정을
 * 읽으려면 `DISCARDED` 라는 영어를 알아야 했다 — 이 앱의 다른 글자는 전부 한글이고
 * 화면들은 어르신 가독성을 기준으로 짜여 있다.
 * ★이 화면에 닿는 길이 둘이다★ 홈 탭 「🔬 AI 매매 연구실」(`app/(tabs)/index.tsx:395`)·
 * 시스템 탭(`app/(tabs)/system.tsx:476`) · 이력을 주는 `GET /api/ai/autoresearch/
 * experiments` 는 **공개 라우트**다(`ai_autoresearch.py:58` — `admin_router` 가 아니다).
 *
 * ★앱 전수 글자 시험이 왜 못 잡았나★ `customerWordingSurface.test.ts` 의 뽑개는
 * 한글이 **섞인** 텍스트 노드만 모은다(`[가-힣]`) — 순영문 판정은 그 그물을 통째로
 * 빠져나간다. 그래서 이 자리는 앱 전수 시험을 통과한 채로 남아 있었다.
 *
 * ★새 어휘를 짓지 않았다★ 「채택」은 이 기능의 백엔드가 이미 쓰는 낱말이다
 * (`ai_autoresearch.py:168` — 「챔피언 점수보다 높으면 **자동 채택**」). 뜻도 그대로다 ::
 * `kept` 는 챔피언 점수를 넘겨 **그 변형이 챔피언이 된** 회이고
 * (`autoresearch_loop.py:211` — `update_champion`), `discarded` 는 못 넘겨 챔피언이
 * 그대로 남은 회다. 그래서 반대말은 「미채택」이다 — 「폐기」처럼 실제보다 센 말을
 * 쓰지 않는다.
 *
 * ★모르는 상태에 판정을 적지 않는다(§178)★ 원장은 상태를 **네 가지**로 적어 두었는데
 * (`experiment_ledger.py:46` — `proposed/running/kept/discarded`) 화면은
 * `status === 'kept'` 가 아닌 **모든 것**을 「✗ DISCARDED」 로 적었다. 즉 아직 끝나지도
 * 않은 회가 「버려졌다」고 서는 길이 열려 있었다.
 * ★그 길이 오늘 실제로 열려 있는지도 셌다 — `record_experiment` 를 부르는 곳은
 * **한 곳**이고(`autoresearch_loop.py:199`) 거기서 나가는 값은 `kept`·`discarded`
 * **둘뿐**이다★ 그러니 이것은 오늘 벌어지는 일이 아니라 **열려 있던 길**이다 —
 * 없는 문제를 만들어 적지 않는다. 다만 막는 값은 0원이므로 여기서 함께 닫는다:
 * 아는 둘이 아니면 ✓·✗ 도 색도 **주장하지 않고** 서버가 준 글자를 그대로 둔다
 * (`licensePriceNotice.licenseGradeLabel` 이 모르는 등급에 쓰는 규율과 같은 한 벌).
 */

/**
 * 판정의 «결」. 화면의 **글자·표·색이 한 판정에서 같이 나온다** — 갈라 두면
 * 색만 되돌아가 「채택」 옆에 회색이 서는 길이 생긴다(앞 회차 `ᵈʳᵛ-ᵇˡᵏᵈᵘʸ¹` 이
 * 「색·아이콘이 아직 「샀다」고 말하고 있던 것」으로 겪은 그 자리다).
 */
export type ExperimentStatusTone = 'kept' | 'dropped' | 'unknown';

export interface ExperimentStatusLabel {
  /** 화면에 그대로 찍는 글자. 모르는 상태면 서버가 준 코드, 빈 값이면 빈 문자열. */
  text: string;
  tone: ExperimentStatusTone;
}

/** 원장이 적어 둔 상태 중 **뜻을 아는 둘**. 이 밖은 판정하지 않는다. */
const KNOWN: Record<string, ExperimentStatusLabel> = {
  kept: { text: '✓ 채택', tone: 'kept' },
  discarded: { text: '✗ 미채택', tone: 'dropped' },
};

export function experimentStatusLabel(
  status: string | null | undefined,
): ExperimentStatusLabel {
  const raw = (status ?? '').trim();
  if (!raw) return { text: '', tone: 'unknown' };
  return KNOWN[raw.toLowerCase()] ?? { text: raw, tone: 'unknown' };
}
