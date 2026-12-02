/**
 * onboardingStepGuide — 7일 온보딩 체크리스트가 «가리키는 이름» 한 벌.
 *
 * ★고치기 전에 무엇이 틀렸나 (2026-09-20 실측 · `git grep` · 소스로 셌다 · 추측 0건)★
 * 「텔레그램 알림 연동」 단계의 안내가 **상단 타이틀바의 ✈ Telegram 버튼**에서
 * 연동하라고 했는데, 그 이름의 버튼은 PC 에 **0곳**이다:
 *   · `TitleBar.tsx` 가 그리는 버튼은 `🔄 새로고침`·`⚙ 설정`·`👤 마이페이지`·
 *     `⎋ 로그아웃` + 창 컨트롤이고, 「Telegram」 이라는 글자는 **한 곳도 없다.**
 *   · 실제 연동 자리는 `👤 마이페이지` 를 연 뒤 그 안의
 *     `✈ 텔레그램 알림 설정`(`MyPageModal.tsx:174`) 이다.
 * 게다가 그 단계의 [연동 위치로 이동] 은 `setMainTab('trading')` 만 해서 **실시간 매매
 * 탭으로 갈 뿐** 연동 자리를 열지 않았다 — 버튼 이름이 약속한 일을 안 했다.
 *
 * ★규약은 `ᵈʳᵛ-n` 이 이미 못박은 그것이다★ 같은 사실이라도 **그 기기에 실재하는
 * 이름**으로 적는다(`licensePurchaseGuide.ts` 의 `SUPPORT_BOARD_NAME` 과 같은 한 벌).
 * 여기 상수는 전부 **화면에 렌더되는 글자 그대로**이고, 새 어휘를 짓지 않았다.
 */

/** 타이틀바에서 마이페이지를 여는 버튼 이름 — `TitleBar.tsx` 의 그 글자 그대로. */
export const MYPAGE_BUTTON_NAME = '👤 마이페이지'

/** 마이페이지 안에서 텔레그램 연동을 여는 버튼 이름 — `MyPageModal.tsx` 의 그 글자 그대로. */
export const TELEGRAM_SETTING_NAME = '✈ 텔레그램 알림 설정'

/** 실시간 매매 메인 탭 이름 — `TradingScreen.tsx` 의 그 글자 그대로. */
export const TRADING_TAB_NAME = '실시간 매매'

/** 도구 탭줄의 커뮤니티 버튼 이름 — `ToolTabsBar.tsx` 의 그 글자 그대로. */
export const COMMUNITY_TAB_NAME = '💬 커뮤니티'

/** 도구 탭줄의 알림함 버튼 이름 — `ToolTabsBar.tsx` 의 그 글자 그대로. */
export const NOTIFICATIONS_TAB_NAME = '🔔 알림함'

/**
 * 텔레그램 연동을 어디서 하는지 — 실재하는 두 이름을 순서대로 적는다.
 *
 * ★없는 버튼을 가리키지 않는다★ 「Telegram」 이라는 영문 이름은 이 앱 화면에
 * 없으므로 쓰지 않는다.
 */
export const TELEGRAM_STEP_DESC =
  `상단 타이틀바 [${MYPAGE_BUTTON_NAME}] → [${TELEGRAM_SETTING_NAME}] 에서 연동합니다.`

/** 그 단계의 이동 버튼 이름 — 누르면 실제로 마이페이지가 열린다. */
export const TELEGRAM_STEP_CTA = '마이페이지 열기'

/** 커뮤니티 단계 안내 — 두 이름 모두 실재한다. */
export const COMMUNITY_STEP_DESC =
  `[${TRADING_TAB_NAME}] 탭의 [${COMMUNITY_TAB_NAME}] 에서 의견을 나눠 보세요.`
