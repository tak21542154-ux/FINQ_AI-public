// 멈춰 있는 계좌를 **어디서 다시 켜는지** — 화면과 분리한 이름 한 벌.
//
// ★종전에는 두 기기 어디에도 없는 이름을 가리켰다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ)★
// `singleResumeWhileStopped` 의 확인 대화상자는 「계좌를 다시 쓰실 생각이면 **계좌**
// **화면**에서 [시작] 을 먼저 눌러 주세요」 라고 적었는데, PC 상단 탭줄은
// 「통합 대시보드 · 실시간 매매 · 전략매매 · 예약 매매 · SNIPER 시그널 · 조건검색」 이라
// 「계좌 화면」 이라는 자리가 없다. `git grep '계좌 화면' alpha-desktop/src` 에서
// 고객에게 그려지는 글자는 **그 문장뿐**이고 나머지는 전부 주석이다.
//
// ★폰에도 없는 이름이다★ 이 문구는 폰과 한 벌인데(`alpha-mobile/src/lib/
// singleResumeWhileStopped.ts` 가 같은 글자를 낸다) 폰 하단 탭 「계좌」 는 잔고·보유
// 화면이라 [시작] 이 없고, 폰에서 계좌를 켜는 버튼은 「인스턴스」 화면에 있다.
// ★`ᵈʳᵛ-o¹ᵃ`(「등급 비교」)·`ᵈʳᵛ-o¹ᵇ²`(「전략 화면」)와 똑같은 꼴 — 이 부류는 세 번째다★
//
// ★실제로 켜는 자리★ PC 에서 계좌별 [▶ 시작] 을 그리는 것은 `UnifiedDashboard` 의
// 계좌 표 하나뿐이고(`components/trading/UnifiedDashboard.tsx` 의 「제어」 칸), 그 패널이
// 서는 곳은 상단 메인 탭 「통합 대시보드」 다. 제품이 이미 그리로 보내고 있었다 —
// `HomeInstanceAlertBanner` 의 「통합 대시보드 계좌 표에서 … [▶ 시작]·[삭제]」 ·
// `derivativesRunState` 의 「${DASHBOARD}의 계좌별 [▶ 시작]」 이 같은 자리를 짚는다.
//
// ★이름을 두 벌로 두지 않는다★ 탭 글자와 버튼 글자를 여기서만 짓는다. 따로 가지면
// 탭·버튼 이름을 고친 날 안내만 옛 이름을 가리킨다(`ORDER_LIST_TAB_LABEL` ·
// `watchlistTabGuide` · `scheduledResumeGuide` 가 세운 그 규약 그대로다).

/**
 * 상단 메인 탭줄의 통합 대시보드 탭에 **그려지는 글자**(`TradingScreen` 의 `MAIN_TABS`).
 *
 * ★저쪽을 이 상수로 바꾸지 않았다★ `MAIN_TABS` 는 `mainTabEntry` 시험이 «글자
 * 리터럴» 로 파싱하는 자리다(탭줄 접힘 실측 근거). 그래서 여기 값과 저기 리터럴이
 * **같은지**를 `instanceStartGuide.test.ts` 가 소스로 맞대어 잰다 — 갈리면 깨진다.
 */
export const DASHBOARD_MAIN_TAB_LABEL = '통합 대시보드'

/** 계좌 표 「제어」 칸의 시작 버튼에 **그려지는 글자**(`UnifiedDashboard`). */
export const INSTANCE_START_BUTTON_LABEL = '▶ 시작'

/** 계좌 목록이 서 있는 자리 — 상태를 «확인하러» 갈 곳. */
export const INSTANCE_LIST_WHERE = `상단 「${DASHBOARD_MAIN_TAB_LABEL}」 탭 계좌 표`

/** 멈춘 계좌를 «켜러» 갈 곳 — 위 자리의 그 버튼까지 짚는다. */
export const INSTANCE_START_WHERE = `${INSTANCE_LIST_WHERE}의 [${INSTANCE_START_BUTTON_LABEL}]`

// ── 계좌를 «만들러» 갈 곳 ──────────────────────────────────────────────────
//
// ★2026-09-25 · 여기도 «없는 이름» 이었다 — 소스로 셌다(추측 0건)★
// 「증권사/거래소 인스턴스를 먼저 연결하세요 (**우측 상단 인스턴스 추가**).」 라는 한
// 문장이 세 자리에서 고객에게 그려지고 있었다(`registerTargetView` · `strategyModalSubtitle`
// · `strategySubmitGate`). 그런데
// · 「인스턴스 추가」라는 글자가 PC 에 그려지는 자리는 `InstanceAddModal.tsx:444` 의
//   보내기 버튼 하나뿐이고 그것도 `step === 'success'` 일 때만이다 — **모달을 이미 열어
//   성공한 뒤** 에만 보이는 글자라 「이것을 눌러 연결하라」로 가리킬 수 없다.
//   (`orderNotConnectedText.ts` 가 2026-09-23 에 같은 사실을 이미 세어 뒀다.)
// · 「우측 상단」도 아니다. 저 셋이 뜨는 자리는 조건검색 확인창·전략 모달·전략 폼인데,
//   그 창들의 우측 상단은 닫기 ✕ 다. 인스턴스 탭줄의 [+ 증권사 추가] 는
//   `mainTab === 'trading'` 일 때만 그려진다(`TradingScreen.tsx:210`) — 조건검색 탭에서
//   읽은 고객은 그 탭줄 자체를 볼 수 없다.
//
// ★실제로 만드는 자리★ 어느 탭에서 읽었든 닿을 수 있고 **늘 그려지는** 것은 통합
// 대시보드 「분산 포트폴리오 현황」 표 머리의 [+ 추가] 다
// (`UnifiedDashboard.tsx:2087~2091` — 조건 없이 그려진다 · `setShowPaymentModal(true)` 로
// 인스턴스 탭줄의 [+ 증권사 추가] 와 **같은 길**을 연다). 그래서 그리로 짚는다.
//
// ★폰과 같은 이름의 한 벌이다★ `alpha-mobile/src/lib/instanceStartGuide.ts` 에도
// `INSTANCE_ADD_WHERE` 가 있고, 거기도 「목록(확인하러)」과 「추가(만들러)」를 갈라 둔다.
// 값은 기기마다 실재하는 자리로 갈린다(`ᵈʳᵛ-n` 규약).

/** 「분산 포트폴리오 현황」 표 머리에 **그려지는 글자**(`UnifiedDashboard`). */
export const PORTFOLIO_PANEL_TITLE = '분산 포트폴리오 현황 (실시간 등락)'

/** 그 표 머리 오른쪽 추가 버튼에 **그려지는 글자**(`UnifiedDashboard`). */
export const INSTANCE_ADD_BUTTON_LABEL = '+ 추가'

/**
 * 계좌를 «만들러» 갈 곳 — 목록이 아니라 **추가 버튼**을 짚는다.
 *
 * ★목록과 갈라 둔다★ 「상태를 확인하라」는 `INSTANCE_LIST_WHERE`, 「계좌를 만들라」는
 * 여기다. 없는 계좌를 목록에서 찾으라고 하면 빈 표만 본다(폰 쪽 같은 상수의 머리말과
 * 같은 이유다).
 */
export const INSTANCE_ADD_WHERE =
  `상단 「${DASHBOARD_MAIN_TAB_LABEL}」 탭 「${PORTFOLIO_PANEL_TITLE}」의 [${INSTANCE_ADD_BUTTON_LABEL}]`
