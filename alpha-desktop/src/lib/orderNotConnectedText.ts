/**
 * orderNotConnectedText — 주문 버튼을 눌렀는데 **주문이 나가지 않은** 이유가
 * 「로그인이 안 돼 있다」 또는 「계좌가 연결돼 있지 않다」일 때의 안내 문구.
 *
 * ★왜 있나 — 지어낸 문제가 아니다★
 * 코드를 쓰기 전에 **같은 말을 쓰는 자리를 세었다.** 셋 다 있었고, 셋 다 우리 말이었다.
 *
 * ⓐ `DerivativesOrderPanel.tsx` — 「주문 미전송 — 백엔드 로그인 + 선물옵션 인스턴스 연결 필요」
 * ⓑ `CoinOrderPanel.tsx`        — 「주문 미전송 — 백엔드 로그인 + 인스턴스 연결 필요」
 * ⓒ `OrderPanel.tsx`(해외주식)  — 「해외주식 주문은 백엔드 로그인 + 인스턴스 연결이 필요합니다.」
 *
 * 세 자리는 **같은 조건**(`backendId && getAuthToken()`)의 else 인데 문장이 제각각이었고,
 * 문제가 둘 있었다.
 *
 * 1. **「백엔드」는 고객의 말이 아니다.** 돈을 내고 주문을 내려는 사람에게 백엔드는
 *    존재하지 않는 물건이다. 무엇을 하라는 것인지 알 수 없다.
 * 2. **둘을 한 문장에 뭉갰다.** 토큰이 없는 것(`getAuthToken()`)과 계좌가 안 붙은 것
 *    (`backendId`)은 ★고객이 할 일이 다르다★ — 앞은 로그인, 뒤는 계좌 연결이다.
 *    그런데 「로그인 + 인스턴스 연결 필요」라고 하니, **이미 로그인한 고객도**
 *    로그인을 다시 하러 간다. 반대도 마찬가지다.
 *
 * ★누를 곳은 «화면에 그려지는 글자» 로만 가리킨다★ **설명은 고객의 말**
 * (「연결된 계좌가 없습니다」)로 하고, 누를 곳은 `ADD_INSTANCE_TARGET` 한 벌로 짚는다.
 *
 * ★2026-09-23 · 이 자리가 «없는 이름» 을 가리키고 있었다 — 소스로 셌다(추측 0건)★
 * 머리말이 「화면의 버튼 이름이 실제로 「인스턴스 추가」다(`InstanceAddModal.tsx:318`,
 * 우측 상단)」 라고 적어 두었는데 **둘 다 거짓이었다.**
 * · `InstanceAddModal.tsx:318` 은 모의/실계좌 **토글 스위치**다(버튼 이름이 아니다).
 * · 「인스턴스 추가」라는 글자가 PC 에 그려지는 자리는 그 **모달 안의 보내기 버튼**
 *   하나뿐이고, 그것도 `step === 'success'` 일 때만이다(`InstanceAddModal.tsx:439`) —
 *   ★모달을 «이미 열어서 성공한 뒤» 에만 보이는 글자★ 라 「이것을 눌러 계좌를
 *   연결하라」로 가리킬 수 있는 자리가 아니다.
 * · 계좌가 0개인 회에 실제로 그려지는 버튼은 **하나**고 그 글자는 `+` + 「증권사 추가」
 *   다(`InstanceTabBar.tsx:241~243`). 자리도 「우측 상단」이 아니다 — 매매화면 맨 위
 *   **인스턴스 탭줄의 왼쪽**이다(계좌가 1개 이상인 회의 오른쪽 끝 추가 버튼은
 *   아이콘 `+` 만이고 「추가」라는 글자가 0곳이다 · `InstanceTabBar.tsx:623~628`).
 * 그래서 고객은 주문이 막힌 채 「인스턴스 추가」를 찾아 화면을 훑어도 못 찾았다.
 * ★새 어휘를 0줄 지었다★ 가리키는 자리 이름(「위 인스턴스 탭줄」)은 `systemRunState`·
 * `derivativesRunState` 가 이미 쓰는 말이고, 버튼 글자는 탭줄이 그리는 그것이다.
 *
 * §178 — 주문은 나가지 않았다. 그러니 「접수」·「처리 중」처럼 읽힐 말을 쓰지 않고,
 * 나가지 않았다는 것을 먼저 말한다.
 */

/**
 * 계좌를 연결하려면 누를 곳 — ★한 벌만 둔다★
 * 「위 인스턴스 탭줄」은 매매화면 맨 위 `InstanceTabBar`(`TradingScreen.tsx:210` —
 * 주문 패널 `:317` 보다 위에 선다)를 가리키고, `[+ 증권사 추가]` 는 계좌가 0개인 회에
 * 그 탭줄이 그리는 **단 하나의 버튼 글자**다(`InstanceTabBar.tsx:241~243`).
 */
export const ADD_INSTANCE_TARGET = '위 인스턴스 탭줄의 [+ 증권사 추가]'

export type OrderNotConnectedInput = {
  /** `getAuthToken()` 이 있나 — 로그인 상태 */
  loggedIn: boolean
  /** `activeInstance?.backendId` 가 있나 — 주문을 보낼 계좌가 붙어 있나 */
  hasAccount: boolean
  /** 화면이 부르는 자산 이름('해외주식'·'코인'·'선물옵션'). 없으면 자산을 말하지 않는다. */
  asset?: string
}

export type OrderNotConnectedText = {
  /** 패널 안 피드백 줄(길게 — 무엇을 해야 하는지까지) */
  feedback: string
  /** 토스트(짧게 — 무엇이 없어서 안 나갔는지) */
  toast: string
}

const NOT_SENT = '주문이 나가지 않았습니다'

/** '선물옵션' → '선물옵션 계좌', 없으면 그냥 '계좌'. 앞뒤 공백은 버린다. */
function accountLabel(asset?: string): string {
  const a = (asset ?? '').trim()
  return a ? `${a} 계좌` : '계좌'
}

/**
 * 주문 전송 조건(`backendId && getAuthToken()`)을 만족하지 못했을 때의 문구.
 * ★판정은 하지 않는다★ 호출부가 이미 가지고 있는 두 값을 받아 **말만** 만든다.
 */
export function orderNotConnectedText(input: OrderNotConnectedInput): OrderNotConnectedText {
  const { loggedIn, hasAccount, asset } = input
  const acct = accountLabel(asset)

  // 로그인이 없으면 계좌 연결도 못 한다 — 순서대로 말한다.
  if (!loggedIn && !hasAccount) {
    return {
      feedback: `${NOT_SENT} — 로그인이 되어 있지 않습니다. 로그인한 뒤 ${ADD_INSTANCE_TARGET}로 ${acct}를 연결해주세요.`,
      toast: `로그인 필요 — ${NOT_SENT}`,
    }
  }
  if (!loggedIn) {
    return {
      feedback: `${NOT_SENT} — 로그인이 되어 있지 않습니다. 다시 로그인한 뒤 주문해주세요.`,
      toast: `로그인 필요 — ${NOT_SENT}`,
    }
  }
  if (!hasAccount) {
    return {
      feedback: `${NOT_SENT} — 연결된 ${acct}가 없습니다. ${ADD_INSTANCE_TARGET}로 ${acct}를 연결한 뒤 주문해주세요.`,
      toast: `${acct} 연결 필요 — ${NOT_SENT}`,
    }
  }
  // 둘 다 있는데 여기까지 왔다 — 호출부가 잘못 부른 것이다. 그래도 ★없는 원인을
  // 지어내지 않는다★ 아는 것만 말한다: 나가지 않았다는 사실.
  return {
    feedback: `${NOT_SENT} — ${acct} 연결 상태를 확인한 뒤 다시 시도해주세요.`,
    toast: NOT_SENT,
  }
}
