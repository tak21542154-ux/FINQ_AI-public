/**
 * ★AI 포착 종목 간편 등록 모달(`app/ai-picks.tsx`)의 **동의 칸 위쪽** 세 자리의 줄 높이★
 *
 * 이웃 둘과 겹치지 않는다 :: `aiPicksListLineHeight` 는 모달을 **열기 전** 목록 화면을
 * 재고, `aiPicksConsentLineHeight` 는 모달 **맨 아래 법적 동의 칸**을 잰다. 여기 셋은
 * 그 사이, 고객이 [예] 를 눌러 모달을 열고 **금액을 넣기 전까지 읽는 글**이다 ::
 *   · `modalLegal`   — 시트를 열면 종목명 바로 아래 **무조건** 서는 고지.
 *     「매수 추천이 아니다 · 조건 도달 시 사전 동의 범위 내에서만 실행된다」.
 *     이 모달을 연 **모든 고객이 100% 보는 유일한 줄**이다.
 *   · `modalWarn`    — 주문을 걸 **계좌가 없거나 전부 미연동**일 때 그 사유를 적는 줄.
 *     **두 자리**가 이 이름을 쓴다(계좌 0개 · 있는데 전부 죽음). 이 줄이 안 읽히면
 *     고객은 왜 등록이 막히는지 모른 채 시트를 닫는다.
 *   · `modalSugText` — 「진입: 시장가 즉시 · 목표 +n% · 손절 -n% · 물타기 n차…」 요약.
 *     고객이 **이 조건으로 자기 돈이 나간다**는 것을 확인하는 유일한 자리다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 그래서 큰글씨 고객 화면에서 비가 떨어진다
 * (`.ai-team/measure-lineheight-ratio.py` 로 셌다 · 추측 0건) ::
 *   · `modalLegal`   — fs 11(`FontSize.xs`) / lh 17 · 비 1.5455 · 145% 환산비 **1.066**
 *   · `modalWarn`    — fs 12(`FontSize.sm`) / lh 18 · 비 1.50   · 145% 환산비 **1.034**
 *   · `modalSugText` — fs 11(`FontSize.xs`) / lh 17 · 비 1.5455 · 145% 환산비 **1.066**
 * 셋 다 1 은 넘으므로 **잘리지는 않는다** — 한글(Noto Sans KR)의 자연 줄상자 1.3 에
 * 못 미쳐 윗줄 받침과 아랫줄 첫 획이 **붙는** 쪽이다.
 *
 * ★폭을 소스로 셌다(2026-09-29 · 360dp 기준 · 추측 0건)★ 세 자리가 **한 폭이 아니다** ::
 *   · 시트 안쪽 **336px** = 360 − `modalSheet` paddingHorizontal(`Spacing.lg` 12)×2.
 *     (시트 안 `ScrollView` 의 contentContainer 는 `paddingBottom` 뿐이라 가로를 안 먹는다.)
 *   · `modalWarn` 은 상자가 **없다** — 시트 안에 맨 `<Text>` 로 서므로 그대로 **336px**.
 *   · `modalLegal` 은 제 배경 상자를 갖는다(`padding: Spacing.md` 8) → **320px**.
 *   · `modalSugText` 는 `modalSug` 상자 안이다(`padding: Spacing.md` 8) → **320px**.
 *   이 셈은 같은 파일의 `consentBox`(336 − 테두리 1×2 − padding 12×2 = 310px)와 같은
 *   잣대다 — `aiPicksConsentLineHeight` 가 적어 둔 수와 맞는다.
 *
 * ★그 문장이 실제로 여러 줄이 되는가도 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`
 * · 안드로이드 `char`)★ 비만 낮고 한 줄뿐인 자리는 고칠 결함이 0개다. 글귀를 지어내지
 * 않았다 — 고지·사유는 화면 소스 그대로고, 요약 줄은 백엔드 `_suggest_strategy` 를
 * **실제로 불러** 받은 값으로 조립했다(입력 지표만 이쪽에서 극단까지 넣었다) ::
 *   · 고지(77자 · 320px · fs 11) — 100% **2줄** · 115~145% **3줄**
 *   · 계좌 0개(41자 · 336px · fs 12) — 네 배율 다 **2줄**
 *   · 전부 미연동(109자 · 336px) — 100% 3줄 · 115% 4줄 · 130% 4~5줄 · **145% 5줄**
 *   · 요약 가장 긴 꼴(65자 · 320px · fs 11) — 네 배율 다 **2줄**
 *   · 요약 흔한 꼴(62자) — 네 배율 다 **2줄**
 * 즉 세 자리 다 **모든 배율에서 여러 줄**이다 — 고칠 것이 0개인 회가 없다.
 *
 * ★요약 줄의 «지표가 없어 화면 기본값으로 그리는 회»는 1줄이다 — 그래도 같이 간다(§178)★
 * `target.suggested` 가 통째로 비면 화면이 `?? 3` 으로 「진입: 시장가 즉시 · 목표 +3% ·
 * 손절 -3% · 유효 5일」(36자)을 그리고 물타기 마디가 빠진다 — 100~130% **1줄** ·
 * 145% **2줄**이다. 다만 서버 `_suggest_strategy` 는 `tiers` 를 **2 아래로 내지 않아**
 * (공식 하한 `2.0 + …`) 실제로 오는 회는 물타기 마디가 늘 붙는다.
 *
 * ★세 값을 한 이름에 묶지 않았다★ 글자 크기부터 11/12/11 로 갈리고 폭도 320/336/320 이다.
 * 근거가 다른 값을 한 이름에 묶으면 한쪽이 바뀔 때 다른 쪽이 조용히 끌려간다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`aiPicksModalLineHeight.test.ts`).
 */
export const AI_PICKS_MODAL_LINE_HEIGHTS = {
  modalLegal: 17,
  modalWarn: 18,
  modalSugText: 17,
} as const;

export default AI_PICKS_MODAL_LINE_HEIGHTS;
