/**
 * scheduledExpiredDetailNote — 「라이선스 만료·계정 정지」로 끝난 전략 줄에 ★무엇을
 * 해야 하는지★ 를 덧붙인다.
 *
 * ★왜 있나(2026-10-17 · BACKLOG `ᵈʳᵛ-ᵉˣᵖʳᵈˡᶜⁿˢ ㊁` · 소스로 셌다 · 추측 0건)★
 * PC(`alpha-desktop/src/lib/scheduledExpiredDetailNote.ts`)·웹
 * (`alpha-web-trading/src/lib/scheduledStrategyList.ts` 의 `strategyExpiredDetailNote`)이
 * 이미 닫아 둔 같은 구멍이다 — 형제 조각(`scheduledExitReasonLabel`)은 `exit_reason
 * === 'expired'` 를 「라이선스 만료·계정 정지」 라는 ★사유 이름★ 으로만 바꿔 적는다.
 * 그런데 서버가 인스턴스 쪽에 붙이는 안내(`instance_manager._account_locked_stop_notice`)
 * 는 "다시 하시려면 새로 등록해 주셔야 합니다. 라이선스 갱신·계정 정지 해제는
 * 고객센터 …로 문의해 주세요." 까지 말하는데, 폰의 종료 내역 줄(「청산 사유」)에는
 * 그 뒷문장이 ★0글자★ 였다.
 *
 * ★새 문장을 짓지 않았다★ 아래 글자는 PC·웹 사본과 한 글자도 다르지 않다
 * (`instance_manager.py:171~178` 의 그 문장에서 `when`·`prev`·건수처럼 전략
 * 하나로는 모르는 부분만 뺐다). 전화번호는 이 파일이 새로 짓지 않고, 이 앱이
 * 이미 쓰는 그 상수(`accountDeleteNotice.SUPPORT_PHONE`)를 그대로 가져온다 —
 * 세 기기가 다른 번호를 적으면 안 된다.
 */
import { SUPPORT_PHONE } from './accountDeleteNotice';

export const SCHEDULED_EXPIRED_DETAIL_NOTE =
  `다시 하시려면 새로 등록해 주셔야 합니다. 라이선스 갱신·계정 정지 해제는 ` +
  `고객센터 ${SUPPORT_PHONE} 로 문의해 주세요.`;

/**
 * 청산 사유가 `expired`(라이선스 만료·계정 정지) 일 때만 적을 한 줄. 그 밖은 `null`
 * (아무 말도 안 한다 — 다른 사유에는 이 할 일이 없다).
 */
export function scheduledExpiredDetailNote(exitReason?: string | null): string | null {
  return (exitReason ?? '').trim() === 'expired' ? SCHEDULED_EXPIRED_DETAIL_NOTE : null;
}
