/**
 * ★AI 포착 종목 **목록 화면**(`app/ai-picks.tsx`)의 세 자리의 줄 높이★
 *
 * 이웃 파일 `aiPicksConsentLineHeight` 는 **간편 등록 모달** 안의 동의 문서를 잰다.
 * 여기 셋은 모달을 열기 전, 화면을 열자마자 고객이 읽는 글이다 ::
 *   · `legalText`  — 화면 맨 위 **상시** 법적 고지 배너(`legalBanner`). 「기술적 신호
 *     기반 참고 후보이며 매수 추천이 아니다 · 투자 자문·수익 보장·일임이 아니다」.
 *     이 화면에 들어온 **모든 고객이 100% 보는 유일한 줄**이다.
 *   · `reasonText` — 카드마다 서는 「왜 이 종목이 올라왔는가」 한 줄
 *     (서버 `signal_scanner.compute_signal` 의 `reason`). 고객이 [예]/[아니오] 를
 *     누를 때 **보는 근거의 전부**다.
 *   · `errorDesc`  — 스캐너에 못 닿은 회의 사유(`apiErrorText`). 이 줄이 안 읽히면
 *     고객은 후보가 0건인 것과 못 불러온 것을 **구별하지 못한다**.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 그래서 큰글씨를 켠 고객 화면에서는 비가 떨어진다
 * (`.ai-team/measure-lineheight-ratio.py` 로 셌다 · 추측 0건) ::
 *   · `legalText`  — fs 11(`FontSize.xs`) / lh 16 · 비 1.4545 · 145% 환산비 **1.003**
 *   · `reasonText` — fs 12(`FontSize.sm`) / lh 18 · 비 1.50   · 145% 환산비 **1.034**
 *   · `errorDesc`  — fs 12(`FontSize.sm`) / lh 18 · 비 1.50   · 145% 환산비 **1.034**
 * 셋 다 1 은 넘으므로 **잘리지는 않는다** — 한글(Noto Sans KR)의 자연 줄상자 1.3 에
 * 못 미쳐 윗줄 받침과 아랫줄 첫 획이 **붙는** 쪽이다.
 *
 * ★폭을 소스로 셌다(2026-09-29 · 360dp 기준 · 추측 0건)★ 배너와 카드는 **다른 상자**다 ::
 *   · 배너 안쪽 **312px** = 360 − `legalBanner` paddingHorizontal(`Spacing.lg` 12)×2
 *     − 아이콘 16 − `gap` 8. (배너는 `ScrollView` **밖**이라 목록 패딩이 안 붙는다.)
 *   · 카드 안쪽 **311px** = 360 − `ScrollView` contentContainer padding 12×2
 *     − `card` padding(`Spacing.lg` 12)×2 − 테두리(hairline)×2.
 *     `errorCard` 는 `card` 에 색만 덧칠하므로 폭이 같다.
 *
 * ★그 문장이 실제로 여러 줄이 되는가도 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`
 * · 안드로이드 `char`)★ 비만 낮고 한 줄뿐인 자리는 고칠 결함이 0개다. 글귀는 지어내지
 * 않았다 — 배너는 화면 소스 그대로고, `reason` 은 백엔드 `compute_signal` 을 **실제로
 * 불러** 받은 꼴이며(입력 시계열만 이쪽에서 만들었다), 오류는 `NETWORK_FAIL_TEXT` 다 ::
 *   · 배너 고지(83자 · 312px) — 100/115/130% **3줄** · 145% **4줄**
 *   · `reason` 가장 긴 꼴(89자 · 311px) — 100% **2줄** · 115~145% **3줄**
 *   · `reason` 흔한 꼴(74자)  — 100/115% **2줄** · 130/145% **3줄**
 *   · `reason` 가장 짧은 꼴(62자) — 네 배율 다 **2줄**
 *   · 서버에 닿지 못함(`NETWORK_FAIL_TEXT` 63자) — 100% **2줄** · 115~145% **3줄**
 * 즉 배너와 카드 근거는 **모든 배율에서 여러 줄**이다 — 고칠 것이 0개인 회가 없다.
 *
 * ★`errorDesc` 의 짧은 갈래는 1줄이다 — 그래도 같이 간다(§178)★ 백엔드 503 사유
 * (「신호 스캐너 데이터 연결 안 됨」 17자)와 화면 기본값(23자)은 네 배율 다 1줄이다.
 * 한 이름이라 함께 가지만, **여러 줄이 되는 회는 망이 끊긴 갈래**라고 여기 적어 둔다.
 *
 * ★`AI_PICKS_CONSENT_LINE_HEIGHTS` 에 묶지 않았다★ 저쪽은 모달 시트 안(폭 310/292px)의
 * 동의 문서이고 여기는 목록 화면(312/311px)이다. 근거가 다른 값을 한 이름에 묶으면
 * 한쪽이 바뀔 때 다른 쪽이 조용히 끌려간다.
 *
 * ★세 값을 하나로 합치지 않았다★ 배너는 11, 카드 둘은 12 로 글자 크기부터 갈린다.
 * 지금 뒤 둘이 같은 18 이라도 자리마다 따로 들고 간다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`aiPicksListLineHeight.test.ts`).
 */
export const AI_PICKS_LIST_LINE_HEIGHTS = {
  legalText: 16,
  reasonText: 18,
  errorDesc: 18,
} as const;

export default AI_PICKS_LIST_LINE_HEIGHTS;
