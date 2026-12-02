/**
 * ★「30일 미리보기」 결과 상자의 줄 높이★
 *
 * 예약매매 등록 폼(`app/scheduled-new.tsx`)이 [30일 미리보기] 를 누른 고객에게
 * **화면에 남겨** 보여 주는 상자다(`previewCard` — Alert 이 아니다). 세 자리다 ::
 *   · `previewLine`  — 진입·청산·손익 줄(조건이 걸린 회)
 *   · `previewMiss`  — 「진입 조건 미달성」 한 줄(조건이 한 번도 안 걸린 회)
 *   · `previewNote`  — 그 숫자가 **무엇으로 계산된 것인지** 말하는 ⚠️ 고지
 *
 * ★이 상자가 왜 값이 큰가★ 고객은 이 숫자를 보고 [전략 등록] 을 누른다 — 돈이 실제로
 * 나가는 판단을 여기서 한다. 그런데 `previewNote` 는 그 숫자의 **한계**를 말하는 유일한
 * 자리다(실제 일봉 몇 봉인지 · 어느 구간인지 · 지표는 종가로 판정해 실시간 엔진과 진입
 * 시점이 다를 수 있다는 것 · 앞 몇 봉은 «안 재봄» 이라는 것 · 슬리피지·세금·수수료
 * 미반영). 이 줄이 붙어 흐린 덩어리가 되면 고객은 위의 「+2.86%」만 읽고 등록한다.
 * 미리보기를 못 낸 회에는 같은 자리가 **왜 못 냈는지와 다음에 무엇을 할지**를 말한다 —
 * 그것도 안 읽히면 같은 버튼을 반복해 누른다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 두 자리를
 * `.ai-team/measure-lineheight-ratio.py` 로 셌다 ::
 *   · `previewLine`·`previewMiss` — **fs 12 / lh 18**(비 1.50) → 145% 환산비 **1.034**
 *   · `previewNote`               — **fs 10 / lh 15**(비 1.50) → 145% 환산비 **1.034**
 * 글자가 줄상자를 넘지는 않지만 한글(Noto Sans KR)의 자연 줄상자 1.3 보다 좁아 윗줄
 * 받침과 아랫줄 첫 획이 붙는다. 배율로 보면 **116% 어름부터** 1.3 아래로 내려간다
 * (18 / (12 × 1.1538) = 1.30 · 115% 는 1.3043 으로 아직 넉넉하다 — 시험이 양쪽을 다
 * 못 박는다).
 *
 * ★한 줄뿐인 자리가 아니다 — 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 세 자리 모두 같은 상자 안이라 글이 서는 안쪽 폭이 **306px** 로 같다(360dp −
 * `container` paddingHorizontal 14×2 − `previewCard` padding 12×2 − borderWidth 1×2).
 *   · `previewMiss` 고정 한 벌(37자) :: 100% 319px **2줄** · 145% 458px 2줄 —
 *     배율 1 에서 이미 두 줄이다.
 *   · `previewLine` 청산 줄(36자 · 「청산 2026-09-15 @ 72,000원 (목표가 도달(TP))」) ::
 *     100% 231px 1줄 · **130% 308px 부터 2줄** · 145% 340px 2줄.
 *   · `previewNote` 결과 고지(101자) :: 100% 644px **3줄** · 130% 872px 3줄 ·
 *     145% 930px **4줄**. 지표 조건이면 `how`·`gap` 문장이 더 붙어 훨씬 길어진다
 *     (`scheduled_strategy.py:745~757`).
 *
 * ★두 값을 하나로 합치지 않았다★ 비는 둘 다 1.50 이지만 글자 크기가 12 와 10 이고
 * 색·역할도 다르다(`textSecondary` 결과 숫자 vs `textMuted` ⚠️ 고지). 한 자리의 글자
 * 크기가 달라져도 다른 쪽이 조용히 끌려가지 않게 자리마다 따로 들고 간다.
 *
 * ★같은 상자의 `previewMismatch` 는 여기 묶지 않았다★ 그 줄은 fs 11 / lh 16 로 이미
 * `SCHEDULED_EXIT_GATE_LINE_HEIGHT`(청산 설정 ⚠️ 상자 한 벌)가 키우고 있다 — 근거가
 * 다른 값을 한 이름에 묶으면 한쪽 근거로 다른 쪽이 끌려간다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`scheduledPreviewLineHeight.test.ts`).
 */
export const SCHEDULED_PREVIEW_LINE_HEIGHTS = {
  previewResult: 18,
  previewNote: 15,
} as const;

export default SCHEDULED_PREVIEW_LINE_HEIGHTS;
