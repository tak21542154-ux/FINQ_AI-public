/**
 * licenseExpiryNoticePc — PC 「내 라이선스」가 ★만료 안내가 «언제» 오는가★ 를 적는다
 * (2026-10-03 · 조각 ᵈʳᵛ-ᵉˣᵖⁿᵒᵖᶜ · BACKLOG `ᵈʳᵛ-ᵉˣᵖᵐᵃⁱˡᵈᵏ` ㊁)
 *
 * ★★§178 — 근거 ⑴~⑷ 는 전부 소스다(추측 0건)★★
 * ⑴ ★PC 는 그 시점을 여태 0글자로 뒀다★ `alpha-desktop/src/` 에서 `안내가 갑니다`
 *   grep ★0건★ 이었다. `D-3`·`만료 당일` 이 나오는 자리는 ★전부 `licenseBadge` 의
 *   주석·시험★ 이고(고객 글자 0건) 그 모듈이 그리는 `D-1 만료`·`오늘 만료` 는
 *   ★남은 날짜 꼬리표★ 이지 «안내가 언제 오는가» 가 아니다. 폰에는 그 한 줄이
 *   2026-09-16 부터 있다(`alpha-mobile/src/lib/licenseExpiryNotice.expiryNoticeText`).
 *   ⇒ 돈을 낸 회원이 PC 앞에 앉아 ★「만료일」 은 보면서 「그 전에 누가 알려 주는가」 는
 *   물을 자리가 0곳★ 이었다 — 그래서 끊길 때까지 기다렸다. ★10월 판매재개를 막는
 *   자리다★ 만료를 미리 들어야 연장한다.
 * ⑵ ★시점 셋은 내가 센 것이다★ `app/services/trial_expiry_scheduler._run_expiry_check`
 *   의 발송 갈래는 셋뿐이다 — `days_left == 3` · `days_left == 1` ·
 *   만료 당일(`send_expiry_notification`). ★D-7 은 발송이 아니고★(`lifecycle_engine`
 *   이 `next_action = "renew_d7_sms"` 를 적는 CRM 할 일) ★D+3 은 아무 데도 없다★.
 *   백엔드 `tests/test_expiry_notice_days.py` 가 그 셋을 이미 못질하고 있다.
 * ⑶ ★그 발송은 체험 회원만이 아니다★ 같은 함수가 `License.status == "active"` 를
 *   ★전수★ 돌고, `if not lic.end_date: continue` 로 만료일 없는 건만 건너뛴다.
 *   그래서 이 줄도 ★`status === 'active'` 이고 `end_date` 가 있는 회만★ 적는다 —
 *   발송기가 쳐다보지도 않는 회원에게 「안내가 갑니다」 라고 하지 않는다.
 * ⑷ ★채널은 PC 가 실제로 보여 줄 수 있는 것만 적는다★ 두 발송 함수
 *   (`notification_service.send_expiry_warning`·`send_expiry_notification`)가 똑같이
 *   셋을 한다 — `_save_expiry_inbox` · `_fcm_push` · 메일. 그중
 *   · 알림함은 `_save_inbox(message_type="SYSTEM")` → `GET /api/notifications` 가
 *     `"system"` 으로 내려(`api/routes/notifications.py`) PC 「🔔 알림함」 에 선다.
 *   · 메일은 그대로 메일이다.
 *   · ★푸시는 0글자★ — PC 는 푸시를 받는 앱이 아니다. 폰 문장을 베껴 적지 않는다
 *     (폰은 `EXPIRY_NOTICE_CHANNELS` 에 「푸시」 를 적고 ★폰의 「시스템 알림」 토글★
 *     까지 짚는데, 그 토글은 PC 화면에 0곳이라 PC 가 짚을 수 없다).
 *
 * ★새 어휘 0글자★ 「🔔 알림함」 은 PC 가 이미 쓰는 그대로다
 * (`components/notifications/NotificationsPanel.tsx:201` 제목).
 *
 * ★메일이 못 닿는 회원에게는 메일을 적지 않는다★ `expiry_mail_reachable === false`
 * 인 회는 채널을 ★한 낱말도★ 적지 않고 시점만 남긴다 — 바로 아래 줄
 * (`licenseMailUnreachable.licenseMailUnreachableNote` · `8345000ec`)이 ★왜 메일이
 * 못 오는지와 고칠 자리★ 를 이어 적기 때문이다. 같은 말을 두 번 하지 않는다.
 */
import type { MyLicenseViewDto } from './myLicenseView'

/**
 * 안내가 ★실제로★ 나가는 시점. ★백엔드 `trial_expiry_scheduler` 와 한 벌★
 * (폰 `licenseExpiryNotice.EXPIRY_NOTICE_POINTS` 와도 같은 목록이어야 한다 —
 *  `licenseExpiryNoticePc.test.ts` 가 폰 파일을 읽어 어긋남을 잡는다.)
 */
export const EXPIRY_NOTICE_POINTS: readonly string[] = ['D-3', 'D-1', '만료 당일']

/**
 * PC 가 ★실제로 보여 줄 수 있는★ 채널. ★푸시는 넣지 않는다★(PC 는 푸시를 안 받는다)
 */
export const EXPIRY_NOTICE_CHANNELS_PC: readonly string[] = ['「🔔 알림함」', '메일']

/**
 * 고객에게 적는 한 줄. ★발송기가 쳐다보는 회만★ 적고 그 밖은 `null` 이다.
 *
 * ★모르면 침묵한다(§178)★ DTO 가 없거나 · `status` 가 `active` 가 아니거나 ·
 * `end_date` 가 없으면 ★0글자★ 다 — 발송기가 그 셋을 전부 거르기 때문이다.
 */
export function licenseExpiryNoticeLine(
  dto: MyLicenseViewDto | null | undefined,
): string | null {
  // 발송기가 보는 조건 그대로 — `status == "active"` 전수 중 `end_date` 있는 건만.
  if (dto?.status !== 'active') return null
  if (!dto.end_date) return null

  const when = `※ 라이선스 만료 ${EXPIRY_NOTICE_POINTS.join(' / ')}에 `

  // ★메일이 못 닿는 회원에게 메일을 약속하지 않는다★ 채널을 적지 않고 시점만 남긴다 —
  //   사유와 고칠 자리는 바로 아래 `licenseMailUnreachableNote` 가 이어 적는다.
  if (dto.expiry_mail_reachable === false) return when + '안내가 갑니다.'

  return when + `${EXPIRY_NOTICE_CHANNELS_PC.join(' 과 ')}로 안내가 갑니다.`
}
