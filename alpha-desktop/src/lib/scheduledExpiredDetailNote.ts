/**
 * scheduledExpiredDetailNote — 「라이선스 만료·계정 정지」로 끝난 전략 줄에 ★무엇을
 * 해야 하는지★ 를 덧붙인다.
 *
 * ★왜 있나(2026-10-17 · BACKLOG `ᵈʳᵛ-ᵉˣᵖʳᵈˡᶜⁿˢ ㊁` · 소스로 셌다 · 추측 0건)★
 * 형제 조각(`scheduledExitReasonLabel`)이 `exit_reason === 'expired'` 를 「라이선스
 * 만료·계정 정지」 라는 ★사유 이름★ 으로 바꿔 적게 했다. 그런데 ⟪사유⟫ 와 ⟪할 일⟫ 은
 * 다른 문장이다 — 같은 사건에 서버가 인스턴스 쪽에 붙이는 안내
 * (`instance_manager._account_locked_stop_notice`)는 "다시 하시려면 새로
 * 등록해 주셔야 합니다. 라이선스 갱신·계정 정지 해제는 고객센터 …로 문의해
 * 주세요." 까지 말하는데, 전략 줄에는 그 뒷문장이 ★0글자★ 다. 이 전략이
 * `exit_reason === 'expired'` 로 닫혔다는 사실 자체가 ⟪그 함수가 취소한 전략 중
 * 하나⟫ 라는 뜻이라 — 인스턴스별 집계(`when`·`prev`·건수)가 없어도 이 한 줄은
 * ★언제나 참★ 이다.
 *
 * ★새 문장을 짓지 않았다★ 아래 글자는 `instance_manager.py:171~178` 의 그 문장을
 * 그대로 옮겼다(`when`·`prev`·건수처럼 전략 하나로는 모르는 부분만 뺐다).
 * 전화번호는 이 파일이 새로 짓지 않고, 상태바가 이미 쓰는 그 번호
 * (`licensePurchaseGuide.SUPPORT_PHONE`)를 그대로 가져온다 — 두 곳이 다르면 안 된다.
 */
import { SUPPORT_PHONE } from './licensePurchaseGuide'

export const SCHEDULED_EXPIRED_DETAIL_NOTE =
  `다시 하시려면 새로 등록해 주셔야 합니다. 라이선스 갱신·계정 정지 해제는 ` +
  `고객센터 ${SUPPORT_PHONE} 로 문의해 주세요.`

/**
 * 청산 사유가 `expired`(라이선스 만료·계정 정지) 일 때만 적을 한 줄. 그 밖은 `null`
 * (아무 말도 안 한다 — 다른 사유에는 이 할 일이 없다).
 */
export function scheduledExpiredDetailNote(exitReason?: string | null): string | null {
  return (exitReason ?? '').trim() === 'expired' ? SCHEDULED_EXPIRED_DETAIL_NOTE : null
}
