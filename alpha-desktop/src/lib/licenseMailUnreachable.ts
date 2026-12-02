/**
 * licenseMailUnreachable — PC 「내 라이선스」가 ★만료 안내 메일이 영영 닿을 수 없는
 * 회원★ 에게 그 사실과 ★고칠 자리★ 를 적는다 (2026-10-03 · 조각 ᵈʳᵛ-ᵉˣᵖᵐᵃⁱˡᵈᵏ)
 *
 * ★★§178 — 근거 ⑴~⑷ 는 전부 소스다(추측 0건)★★
 * ⑴ ★가입 경로가 빈 메일 칸을 «자동으로» 채운다★ 백엔드
 *   `services/placeholder_email.PLACEHOLDER_EMAIL_DOMAINS` 에 다섯 경로가 적혀 있다 —
 *   무료체험(`@trial.alpha-system.local`·`@trial.alpha.local`) · 카페24 홈페이지 SSO
 *   (`@homepage.local`) · 이관 회원(`@migrated.finq.local`) ·
 *   ★어드민이 만든 유료 회원(`@payment.alpha.local`)★. 전부 `.local`(RFC 6762 예약)이라
 *   SendGrid 가 내보낼 데가 없다 ⇒ ★메일 0통★ 이다.
 * ⑵ ★서버는 진작부터 그 답을 싣고 있었다★ `GET /api/account/license` 가
 *   `expiry_mail_reachable`(불리언 한 칸)을 함께 준다
 *   (`routes/account.py:318` — `not is_placeholder_email(user.email)`). ★주소는 안 싣는다★
 * ⑶ ★그런데 PC 는 그 칸을 읽지 않았다★ `alpha-desktop/` 에서 `expiry_mail_reachable`
 *   grep ★0건★ 이었다. 폰 「내 라이선스」 맨 아래 줄은 2026-10-03 부터 적고 있다
 *   (`alpha-mobile/src/lib/licenseExpiryNotice.MAIL_UNREACHABLE_CLAUSE` · `e77fc5bd4`).
 *   ★그래서 돈을 낸 회원(`@payment.alpha.local`)이 PC 앞에 앉아 갱신 안내 메일을 한 통도
 *   못 받으면서, 그 사실을 들을 자리가 PC 에 0곳이었다 — 만료를 모르면 연장하지 않는다.★
 * ⑷ ★«고칠 자리» 는 폰이 아니라 PC 에만 있다★ `PATCH /api/auth/me/email` 을 부르는
 *   화면은 이 앱의 「👤 마이페이지」 하나뿐이다(`api/backend.ts:843` ·
 *   `components/modals/MyPageModal.tsx` 의 「이메일 변경」 — grep 으로 셌다. 폰에는 0곳이라
 *   폰은 「고객센터로」 라고 적는다). PC 는 ★고객이 지금 누를 수 있는 그 자리★ 를 짚는다.
 *
 * ★새 어휘 0글자★ 세 낱말 다 PC 가 **이미 쓰는** 그대로다 — 「👤 마이페이지」
 * (`TitleBar.tsx:183` 버튼) · 「이메일 변경」(`MyPageModal.tsx:147` 섹션 머리) ·
 * 「🔔 알림함」(`NotificationsPanel.tsx:201` 제목).
 *
 * ★«어디로는 온다» 는 센 것만 적는다(§178)★ 만료 안내는 알림함에 한 줄 남는다 —
 * `notification_service._save_expiry_inbox` → `_save_inbox(message_type="SYSTEM")` →
 * `app_inbox.save_user_inbox_message`, 그리고 `GET /api/notifications` 가 그 행의
 * `SYSTEM` 을 `"system"` 으로 내려(`routes/notifications.py:353`) PC 알림함의 「전체」·
 * 「📰 브리핑·요약」에 선다. ★푸시는 적지 않는다★ — PC 는 푸시를 받는 앱이 아니다.
 */
import type { MyLicenseViewDto } from './myLicenseView'

/**
 * 메일이 닿을 수 없는 회원에게 적는 한 줄. 그 밖의 회는 ★0글자★ 다.
 *
 * ★모르면 침묵한다(§178)★ `true`(실주소)는 물론 `undefined`(낡은 백엔드가 칸을 안 줌)·
 * 불리언 아닌 값·DTO 없음도 전부 `null` 이다 — 「메일이 안 옵니다」는 ★`false` 를 본
 * 회에만★ 적는다. `true` 가 «도착한다» 는 뜻도 아니므로(오타·수신거부·스팸함은 서버가
 * 모른다) 그 회에 아무 약속도 하지 않는다.
 */
export function licenseMailUnreachableNote(
  dto: MyLicenseViewDto | null | undefined,
): string | null {
  if (dto?.expiry_mail_reachable !== false) return null
  return (
    '회원님 계정에는 가입 때 자동으로 만들어진 임시 메일 주소가 들어 있어 ' +
    '만료 안내 메일은 받으실 수 없습니다 — 안내는 「🔔 알림함」 에 남습니다. ' +
    '메일로도 받으시려면 [👤 마이페이지] 의 「이메일 변경」 에서 받는 주소를 넣어 주세요.'
  )
}
