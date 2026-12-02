/**
 * useWebhookCreateDraftStore — 「🔗 새 웹훅 만들기」 폼이 ★적던 중★ 들고 있던 칸
 *   (조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵈʳᶠᵗ)
 *
 * ★왜 컴포넌트 밖으로 꺼냈나★ 칸 열넷은 `WebhookCreateModal` 의 `useState` 이고
 *   모달을 그리는 주체는 `WebhookPanel` 의 `createOpen` 이다 — 패널이 언마운트되는
 *   길 셋(창 닫기 · 다른 부가서비스로 갈아타기 · 매매 화면 웹훅 탭↔플로팅 오가기)에서
 *   ★토스트 한 글자 없이★ 통째로 비워졌다. 무엇을 담고 무엇을 버리는지·되살린 회에
 *   무슨 말을 하는지는 ★한 벌★ 이 정한다(`lib/webhookCreateDraft` — 머리주석에 근거).
 *
 * ★디스크에 0바이트★ `persist` 를 쓰지 않는다 — 앱을 다시 켜면 비어 있다. 담는 것에
 *   passphrase 는 ★0글자★ 지만(그 판정은 `lib/webhookCreateDraft`), 종목·금액은
 *   그래도 고객의 매매 계획이다. 종전과 같은 ★렌더러 메모리★ 다.
 *
 * ★세션이 끝나면 버린다★ `alpha:auth-changed`(익명↔인증 '플립')를 듣고 버린다 —
 *   같은 PC 의 다음 사람이 앞 사람의 초안을 열지 않게 한다. 토큰 **갱신**에는 뜨지
 *   않는 이벤트라(그쪽은 `AUTH_TOKEN_CHANGED_EVENT`) 자동 갱신이 돈 회에 초안이
 *   사라지는 일은 없다 — 다른 두 스토어와 같은 한 벌이다.
 *
 * ★비우는 길은 셋뿐이다★ ⑴ [취소](고객이 ★고른★ 길 — 종전에도 버리는 길이었다)
 *   ⑵ 생성 성공(서버에 만들어졌으므로 초안은 쓸 데가 없다) ⑶ 세션 끝.
 *   ★배경 클릭은 0건★ 이다 — 그 길은 애초에 닫지 않는다(`lib/webhookCreateDiscard`).
 */
import { create } from 'zustand'
import type { WebhookCreateDraft } from '../lib/webhookCreateDraft'

export interface WebhookCreateDraftState {
  draft: WebhookCreateDraft | null
  /** 모달이 언마운트되는 회에 ★한 번★ 불린다. `null` 이면 적어 둘 것이 0곳이었다. */
  setDraft: (d: WebhookCreateDraft | null) => void
  /** 초안을 버린다([취소] · 생성 성공 · 세션 끝). 이미 비었으면 상태를 건드리지 않는다. */
  clearDraft: () => void
}

export const useWebhookCreateDraftStore = create<WebhookCreateDraftState>((set) => ({
  draft: null,
  // ★빈 초안으로 멀쩡한 초안을 밀어내지 않는다★ 없으면 비우는 것과 같다.
  setDraft: (d) => set((s) => (d === null ? (s.draft === null ? s : { draft: null }) : { draft: d })),
  clearDraft: () => set((s) => (s.draft === null ? s : { draft: null })),
}))

if (typeof window !== 'undefined') {
  window.addEventListener('alpha:auth-changed', () => {
    useWebhookCreateDraftStore.getState().clearDraft()
  })
}
