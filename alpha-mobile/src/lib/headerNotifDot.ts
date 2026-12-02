import { notificationBadgeText } from './notificationsRead';

/* ── 상단줄 알림 아이콘의 빨간 점 (2026-09-30, 조각 ᵈʳᵛ-ʰᵈʳᵈᵒᵗ) ──────────────────────
 *
 * ★지어낸 문제가 아니다 — 소스가 글자로 적어 두었다★ `src/ui/TopHeader.tsx` 의 빨간
 * 점은 제 옆에 「빨간 알림 점 (읽지 않은 알림 있을 때)」라고 적어 두고도 **아무 조건
 * 없이** 그려졌다 :: `<View style={styles.notifDot} />`. 파일이 생긴 회
 * (`4f4fb57eb`)부터 그랬고, 그 뒤 이 아이콘에 손댄 유일한 회(`285c68de5`)는 접근성
 * 라벨 `"알림"` 만 더했다 — **켜는 조건이 붙은 적이 0회다.**
 *
 * ★그래서 고객이 겪던 일★ 점이 **언제나 빨갛다.** 그러면 그 점은 「안 읽은 알림이
 * 있다」를 말하지 못한다 — 새 체결·라이센스 만료 알림이 와도 화면은 어제와 똑같고,
 * 다 읽고 돌아와도 여전히 빨갛다. 고객은 그 점을 곧 무시하게 되고, 무시하기 시작한
 * 뒤에는 **정말 알림이 왔을 때도 안 열어 본다.**
 *
 * ★이 점이 안 맞을 때 고객이 잃는 것★ 폰에는 푸시가 없다(`expo-notifications` 가
 * `package.json` 에 **0건** — `lib/notificationsRead` 가 이미 센 그대로). 알림함에는
 * 실주문 체결과 라이센스 만료 예고가 쌓이므로, 알림이 와 있다는 것을 알리는 자리가
 * 틀리면 고객은 그 기록을 놓친다.
 *
 * ★세는 규칙을 새로 짓지 않았다 — 한 벌을 그대로 부른다★ 건수는
 * `useNotificationUnread`(→ `notificationUnreadCount`)가 내고, 「점을 켤 만한 수인가」는
 * 시스템 탭 카드 배지가 쓰는 `notificationBadgeText` 의 판정을 **그대로** 쓴다. 배지가
 * 숫자를 찍는 회와 점이 켜지는 회가 **언제나 같은 회**여야 한다 — 둘이 갈리면 어느
 * 쪽을 믿어야 하는지 고객이 알 수 없다.
 *
 * ★모르는 회에는 점을 안 켠다(§178)★ 수가 아니거나 0 이하면 `false` 다. 조회가
 * 실패한 회에 건수를 0 으로 **내리지 않는 것**은 훅이 이미 하는 일이므로
 * (`useNotificationUnread` 머리말 — 직전 값을 그대로 둔다) 여기서 다시 안 짓는다.
 *
 * ★새 어휘 0글자★ 라벨에 쓰는 「안 읽음」은 알림함 화면의 칩
 * (`app/notifications.tsx` — `안 읽음 ${counts.unreadText}`)이 쓰는 그 말이고,
 * 숫자와 `99+` 표식은 `notificationBadgeText` 가 내는 그 값이다.
 */

/**
 * 상단줄 알림 아이콘에 빨간 점을 켤 회인가.
 *
 * 시스템 탭 카드 배지가 숫자를 찍는 회와 **정확히 같은 회**에만 참이다.
 */
export function shouldShowHeaderNotifDot(unread: unknown): boolean {
  return notificationBadgeText(unread) !== null;
}

/**
 * 알림 아이콘의 접근성 라벨 — 점을 못 보는 고객에게도 **몇 건인지** 읽어 준다.
 *
 * ★점만 켜면 화면낭독기 고객은 아무것도 얻지 못한다★ 종전 라벨은 언제나 `"알림"`
 * 이었다. 점이 제 뜻을 갖게 된 회에 그 뜻을 **소리로도** 내야 한다.
 * 켤 수가 아닌 회에는 종전 라벨 그대로다 — 없는 말을 붙이지 않는다.
 */
export function headerNotifAccessibilityLabel(unread: unknown): string {
  const badge = notificationBadgeText(unread);
  return badge === null ? '알림' : `알림 · 안 읽음 ${badge}건`;
}
