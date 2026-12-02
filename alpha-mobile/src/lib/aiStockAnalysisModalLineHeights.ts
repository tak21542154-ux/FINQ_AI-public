/**
 * ★「AI 종목분석」 모달의 고정 줄 높이 — **네 자리**★
 *
 * ★무엇이 걸려 있나★ `src/ui/AIStockAnalysisModal.tsx` 는 종목 하나를 눌렀을 때
 * 뜨는 분석 팝업이다. 네 칸 전부 **왜 숫자가 비었는지 · 투자자문이 아닌지**를 말하는
 * 유일한 문장이다 — 등급·점수 자체는 다른 자리가 찍는다 ::
 *   ⑴ `commentText` — 분석이 아예 없을 때 「표시할 분석이 없습니다.」(§178 빈 상태 사유).
 *   ⑵ `sectionNote` — 섹션이 `unavailable`일 때 백엔드가 준 사유 그대로
 *      (`sectionView` — 지어내지 않는다).
 *   ⑶ `sectionRowsNote` — 행이 있는 섹션에 붙는 보충 사유(예: 호가 잔량 없음).
 *   ⑷ `disclaimer` — 「⚠️ 본 분석은 투자 참고용이며 매수추천·투자자문이 아닙니다…」
 *      ★이 모달에서 "자문이 아니다"라고 말하는 문장은 이것 하나뿐이다★(CLAUDE.md 절대 원칙).
 *
 * ★줄 높이는 배율과 같이 안 커진다★ RN 은 `fontSize` 만 시스템 글씨 배율로 곱하고
 * `StyleSheet` 의 `lineHeight` 는 **안 곱한다**(`lib/scaledLineHeight` 머리주석).
 *
 * ★실측(2026-10-23 · 글리프 잉크 하네스 `_measure_moblh4.cjs`, 오프스크린 Chromium
 * canvas `TextMetrics` — 현대 한글 음절 11,172자 전체 스캔 + 실제 렌더 문장 대조)★
 *   현 소스 그대로(`old`)는 **200% 에서 넷 다 아래쪽이 잘린다**(1.91~2.91px) ·
 *   `disclaimer`(fs 10 · lh 16, 밑수 **1.6**)는 **145%** 부터 이미 샌다(0.32px) —
 *   네 칸 중 밑수가 가장 낮아 가장 먼저 깨진다. `commentText`·`sectionNote`·
 *   `sectionRowsNote`(밑수 1.8333·1.8)는 160% 까지는 안 새고 200% 에서만 샌다.
 *   `scaledLineHeight` 를 끼운 꼴(`fix`)로 같은 하네스를 돌리면 100~200% 전부
 *   **잘림 0행**이다(`_moblh4_measured.json` 24행 × 2벌, 증거 체인).
 *
 * ★값은 종전 그대로다★ 100%(배율 1 이하)에서는 `scaledLineHeight` 가 적어 둔 값을
 * 그대로 돌려주므로(`scaledLineHeight.ts:26`) 기본 글씨의 그림은 한 픽셀도 안 바뀐다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`aiStockAnalysisModalLineHeights.test.ts`).
 */
export const AI_STOCK_ANALYSIS_MODAL_LINE_HEIGHTS = {
  commentText: 22,
  sectionNote: 18,
  sectionRowsNote: 18,
  disclaimer: 16,
} as const;

export default AI_STOCK_ANALYSIS_MODAL_LINE_HEIGHTS;
