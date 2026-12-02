/**
 * useWebhookCreatedStore — 「웹훅 생성 완료」 화면이 들고 있는 **1회뿐인 것 둘**
 *   (= `url_token` 전체와 passphrase 를 건 회의 **메시지(Message) 본문**)
 *   (조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵃᵛ)
 *
 * ★왜 컴포넌트 밖으로 꺼냈나 — ★잃는 것이 본문 하나가 아니다★★
 *   이 자리는 `WebhookCreateModal` 의 `useState<WebhookDto | null>` 이었다. 그 옆
 *   줄에는 「→ 1회 노출 화면으로 전환 (모달은 **[완료] 로만 닫힘**)」 이라는 약속이
 *   적혀 있었는데, 모달을 그리는 주체는 `WebhookPanel` 의 `createOpen` 이고 그
 *   패널은 고객이 평범하게 하는 일들로 ★언마운트★ 된다 ::
 *     ⑴ 웹훅 **창을 닫는다**(`system/ToolWindowHost` — `openTool` 이 null 이면
 *        `return null` 이라 패널이 통째로 빠진다)
 *     ⑵ 다른 부가서비스로 **갈아탄다**(`openTool` 은 하나다)
 *     ⑶ 매매 화면의 웹훅 탭(`screens/TradingScreen:463`)과 플로팅 창을 ★오간다★
 *   그 순간 `created` 도 `createOpen` 도 함께 사라지므로 ★[완료] 를 한 번도 누르지
 *   않았는데 1회 노출 화면이 영영 없어진다★. 잃는 것은 둘이다 ::
 *     · ★URL(토큰)★ — 목록은 `url_token` 을 ★전체로는 주지 않는다★. 되찾는 길은
 *       ‹삭제› 하고 다시 만드는 것 하나인데, 그러면 토큰이 새로 발급돼 트레이딩뷰
 *       얼럿을 전부 고쳐야 하고 ★삭제해도 그 웹훅이 만든 전략은 그대로 돈다★
 *       (`lib/webhookDeleteWarn`).
 *     · ★메시지 본문★ — passphrase 는 어떤 응답에도 담기지 않는다
 *       (`alpha-backend/app/api/routes/webhooks.py` `_to_dict` 는 `has_passphrase`
 *       불리언만). 서버가 다시 지어 줄 수 없다.
 *   그리고 그 회에도 ★카드는 멀쩡해 보인다★ — 본문이 없거나 어긋난 발화는 403/422 로
 *   거절되는데 그 분기(`webhooks.py:357-360`)가 `fire_count`·`last_fired_at`
 *   대입(`:434-435`)보다 ★앞★ 이라 숫자가 늘지 않고 뱃지는 초록 「활성」 이다.
 *
 * ★비우는 자리는 늘지 않았다★ 1회 노출을 끝내는 길은 ★[완료] 하나★ 그대로다
 *   (`clearReveal()` → `onCreated(); onClose()`). 여기가 새로 더하는 것은
 *   ★세션이 끝나는 회★ 하나뿐이다(아래). 배경 클릭·ESC 는 종전처럼 0개다 —
 *   성공 화면은 폼보다 앞에서 `return` 하므로 배경 핸들러에 닿지 않는다.
 *
 * ★디스크에 0바이트★ `persist` 를 쓰지 않는다 — 들고 있는 것은 passphrase 원문과
 *   발화 URL 토큰이다. localStorage 에 적으면 ★비밀을 평문으로 남기는 것★ 이다.
 *   이 자리는 종전과 같은 ★렌더러 메모리★ 이고, 앱을 다시 켜면 비어 있다.
 *
 * ★세션이 끝나면 버린다★ `alpha:auth-changed`(익명↔인증 '플립' —
 *   `api/backend.setAuthToken`)를 듣고 버린다. 같은 PC 의 다음 사람이 앞 사람의
 *   passphrase·URL 을 읽지 않게 한다. 토큰 **갱신**에는 뜨지 않는 이벤트라
 *   (그쪽은 `AUTH_TOKEN_CHANGED_EVENT`) 자동 갱신이 돌아간 회에 화면이 사라지는
 *   일은 없다 — `store/useWebhookSavedBodyStore` 와 같은 한 벌이다.
 */
import { create } from 'zustand'
import type { WebhookDto } from '../api/backend'

/** 1회 노출 화면이 서기 위해 필요한 전부. 없으면 `null` 이라 ★0픽셀★ 이다. */
export interface WebhookCreatedReveal {
  /** 생성 응답 원문 — `url_token` · `name` · `notice` · `has_passphrase` 가 여기 있다. */
  webhook: WebhookDto
  /**
   * 고객이 ★적은 그대로★ 의 passphrase. 본문은 이것으로만 지어진다
   * (`lib/webhookFireBody` 한 벌 — 이어 붙이지 않고 `JSON.stringify` 가 짓는다).
   * 폼의 입력 칸(`useState`)은 언마운트로 비므로 ★여기 눌러 담아야★ 다시 지어진다.
   */
  passphrase: string
  /** URL [복사] 를 눌렀는가 — 남은 것을 세는 한 줄이 이걸 읽는다. */
  urlCopied: boolean
  /** 본문 [복사] 를 눌렀는가. */
  bodyCopied: boolean
}

export interface WebhookCreatedState {
  reveal: WebhookCreatedReveal | null
  /** 생성 성공 꼬리에서 ★한 번★ 불린다 — 복사 두 칸은 false 로 시작한다. */
  setReveal: (webhook: WebhookDto, passphrase: string) => void
  /**
   * [복사] 를 실제로 누른 회에만 불린다. 노출이 끝난 뒤(= `reveal` 이 null)
   * 늦게 들어오면 ★상태를 건드리지 않는다★.
   */
  markCopied: (which: 'url' | 'body') => void
  /** 1회 노출을 끝낸다([완료] · 세션 끝). 이미 비었으면 상태를 건드리지 않는다. */
  clearReveal: () => void
}

export const useWebhookCreatedStore = create<WebhookCreatedState>((set) => ({
  reveal: null,
  setReveal: (webhook, passphrase) =>
    set({ reveal: { webhook, passphrase, urlCopied: false, bodyCopied: false } }),
  // ★같으면 상태를 건드리지 않는다★ 같은 버튼을 두 번 눌러도 새 객체를 만들지 않는다 —
  //   zustand 는 `Object.is` 검사를 통과하지 못해 구독자를 헛되이 깨운다(저사양 PC).
  markCopied: (which) =>
    set((s) => {
      if (!s.reveal) return s
      const key = which === 'url' ? 'urlCopied' : 'bodyCopied'
      if (s.reveal[key]) return s
      return { reveal: { ...s.reveal, [key]: true } }
    }),
  clearReveal: () => set((s) => (s.reveal === null ? s : { reveal: null })),
}))

if (typeof window !== 'undefined') {
  window.addEventListener('alpha:auth-changed', () => {
    useWebhookCreatedStore.getState().clearReveal()
  })
}
