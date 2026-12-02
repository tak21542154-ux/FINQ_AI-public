/**
 * useWebhookSavedBodyStore — 🔒 passphrase 를 저장한 뒤 그 카드에 선 **발화 본문**
 *   (조각 ᵈʳᵛ-ʷʰᵏˢᵛᵈʷⁱⁿ)
 *
 * ★왜 컴포넌트 밖으로 꺼냈나★ 이 자리는 `WebhookPanel` 의 `useState` 였다. 그래서
 *   패널이 언마운트되는 순간 들고 있던 본문이 ★통째로★ 사라졌다 — 그런데 그 블록
 *   맨 윗줄(`WEBHOOK_FIRE_BODY_SAVED_LABEL`)은 「이 본문은 **[닫기] 뒤에는** 다시 볼
 *   수 없습니다」 라고 적혀 있다. 즉 화면은 「[닫기] 를 누를 때까지는 남는다」 고
 *   약속하는데, 언마운트는 ★한 글자도 묻지 않고★ 그 약속을 깼다. 언마운트되는 길은
 *   고객이 평범하게 하는 일들이다 ::
 *     ⑴ 웹훅 **창을 닫는다**(`system/ToolWindowHost` — `openTool` 이 null 이면
 *        `return null` 이라 패널이 통째로 빠진다)
 *     ⑵ 다른 부가서비스로 **갈아탄다**(`openTool` 은 하나다 — 전략마켓을 열면 웹훅이
 *        빠진다)
 *     ⑶ 매매 화면의 웹훅 탭(`screens/TradingScreen:463`)과 플로팅 창을 ★오간다★
 *   passphrase 는 어떤 응답에도 담기지 않으므로(`webhooks.py` `_to_dict` 는
 *   `has_passphrase` 불리언만) 서버가 다시 지어 줄 수 없고, 되찾는 길은 ★같은 값을
 *   처음부터 다시 적는 것★ 하나였다. 그 사이 고객의 트레이딩뷰 얼럿은 옛 본문
 *   그대로라 ★발화마다 403★ 인데, 거절 분기(`webhooks.py:357-360`)가
 *   `fire_count`·`last_fired_at` 대입보다 ★앞★ 이라 카드는 「⚡ 발화 0회 · 활성」 으로
 *   멀쩡해 보인다 — ★조용히 영원히 0회★ 다.
 *
 * ★비우는 자리는 늘지 않았다★ 지우는 길은 종전 그대로 셋이다([닫기] · 저장 성공 ·
 *   ‹없애기›) — 전부 `WebhookPanel` 의 `setSavedBodyFor(id, null)` 한 길을 탄다.
 *   여기가 새로 더하는 것은 ★세션이 끝나는 회★ 하나뿐이다(아래).
 *
 * ★디스크에 0바이트★ `persist` 를 쓰지 않는다 — 본문에는 passphrase 가 그대로 들어
 *   있어서 localStorage 에 적으면 ★비밀을 평문으로 남기는 것★ 이다. 이 자리는
 *   종전과 같은 ★렌더러 메모리★ 이고, 앱을 다시 켜면 비어 있다.
 *
 * ★세션이 끝나면 버린다★ 메모리라도 로그아웃한 뒤까지 들고 있으면 같은 PC 의 다음
 *   사람이 앞 사람의 passphrase 를 읽는다. `alpha:auth-changed`(익명↔인증 '플립' —
 *   `api/backend.setAuthToken`)를 듣고 ★전부★ 버린다. 토큰 **갱신**에는 뜨지 않는
 *   이벤트라(그쪽은 `AUTH_TOKEN_CHANGED_EVENT`) 자동 갱신이 돌아간 회에 본문이
 *   사라지는 일은 없다.
 */
import { create } from 'zustand'
import { webhookFireBodySlotsAfter, type WebhookFireBodySlots } from '../lib/webhookFireBody'

export interface WebhookSavedBodyState {
  /** 웹훅 id → 그 카드가 들고 있는 본문. 값이 없는 카드는 열쇠 자체가 없어 ★0픽셀★ 이다. */
  savedBodies: WebhookFireBodySlots
  /**
   * `useState` 의 **갱신 함수 꼴** 그대로다 — `WebhookPanel` 의 `setSavedBodyFor` 는
   * 한 글자도 바뀌지 않았고, 슬롯을 실제로 고치는 판정은 여전히 ★한 벌★ 이다
   * (`lib/webhookFireBody.webhookFireBodySlotsAfter` — 테스트가 돌려 센다).
   */
  setSavedBodies: (fn: (prev: WebhookFireBodySlots) => WebhookFireBodySlots) => void
  /** 세션이 끝나는 회에 ★전부★ 버린다. 이미 비었으면 상태를 건드리지 않는다. */
  clearSavedBodies: () => void
}

export const useWebhookSavedBodyStore = create<WebhookSavedBodyState>((set) => ({
  savedBodies: {},
  // ★같으면 상태를 건드리지 않는다★ `webhookFireBodySlotsAfter` 는 비울 열쇠가 애초에
  //   없는 회에 `prev` 를 ★그대로★ 돌려준다. 그 회에 새 객체를 합치면 zustand 는
  //   `Object.is` 검사를 통과하지 못해 구독자를 헛되이 깨운다(저사양 PC — 창 안
  //   패널이 다시 그려진다. `useToolWindowStore.refitOpenWindow` 와 같은 한 벌이다).
  setSavedBodies: (fn) =>
    set((s) => {
      const next = fn(s.savedBodies)
      return next === s.savedBodies ? s : { savedBodies: next }
    }),
  clearSavedBodies: () =>
    set((s) => (Object.keys(s.savedBodies).length === 0 ? s : { savedBodies: {} })),
}))

if (typeof window !== 'undefined') {
  window.addEventListener('alpha:auth-changed', () => {
    useWebhookSavedBodyStore.getState().clearSavedBodies()
  })
}
