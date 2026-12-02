/**
 * notificationsRead — PC 알림함의 「안 읽음」 규칙 (2026-09-06, 조각 ⓜ-1ᵇ + ⓜ-2ᵃ)
 *
 * ★왜 필요했나★ PC 알림함(조각 ⓜ-2)에는 읽음이라는 개념이 아예 없었다. 툴바의
 * 「🔔 알림함」 버튼은 옆의 「🛟 오류신고」와 달리 배지가 없어서, **눌러서 열어
 * 보기 전까지는 새 브리핑이 왔는지 알 수 없었다.** 브리핑·마감 요약을 놓친 고객이
 * PC 에서 다시 볼 수 있게 만들어 놓고는, 왔다는 사실을 알릴 길을 안 만든 셈이다.
 *
 * ★기준은 서버에 있다(조각 ⓜ-1)★ 「이 시각 이전은 읽음」 워터마크 하나를 사용자마다
 * 서버가 들고 있고(`GET /api/notifications` 의 `read_at`), 항목마다 그 기준으로
 * 판정한 `read` 를 함께 준다. PC 는 **로컬 저장소를 새로 만들지 않는다** — 폰
 * (AsyncStorage)·PC 로 저장소가 둘이 되면 기기마다 다른 답을 내놓는다.
 *
 * ★§178 — 모르면 세지 않는다★ 서버가 읽음을 모르는 구버전이면(`read_at` 키 자체가
 * 없다) 배지를 그리지 않는다. 그때 모든 항목을 안 읽음으로 세면 처음 켠 고객에게
 * 「안 읽음 100」이 뜨는데, 그것은 잰 값이 아니라 모른다는 뜻이다.
 */
import { apiErrorText } from './apiErrorText'
import type { NotificationItem, NotificationsResp } from './notificationsView'

/** 배지에 적는 최댓값. 넘으면 `99+`. */
export const NOTIFICATION_BADGE_MAX = 99

/**
 * 서버가 읽음 기준을 다룰 줄 아는가.
 *
 * ★`read_at: null` 과 「키가 없다」는 다르다★ null 은 「아직 아무것도 안 읽었다」는
 * 잰 값이고, 키가 없는 것은 「이 서버는 읽음을 모른다」는 뜻이다.
 */
export function serverKnowsRead(resp: NotificationsResp | null | undefined): boolean {
  return !!resp && resp.read_at !== undefined
}

/**
 * 안 읽은 알림 수. **모르면 `null`** (0 이 아니다 — 0 은 「다 읽었다」는 말이다).
 *
 * ★시각을 모르는 항목은 안 읽음으로 둔다★ 서버가 그렇게 판정한다
 * (`notifications.py`: 시각을 못 읽으면 `read=false`). 화면이 다르게 세면 배지 수와
 * 목록의 표시가 어긋난다.
 */
export function notificationUnreadCount(resp: NotificationsResp | null | undefined): number | null {
  if (!serverKnowsRead(resp)) return null
  let n = 0
  for (const it of resp!.items || []) {
    if (!isNotificationRead(it)) n += 1
  }
  return n
}

/**
 * 배지에 앉힐 값 — **반쪽 조회에서 센 수로는 배지를 안 내린다.**
 *
 * ★왜 필요했나(2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑹¹` · 소스로 셌다)★
 * `GET /api/notifications` 는 `Message` 조회가 터진 회에 감사 로그만 담아 **200** 으로
 * 주면서 `partial:true`·`missing` 으로 그 사실을 적어 보낸다
 * (`app/api/routes/notifications.py`). 그런데 배지를 세는 자리
 * (`ToolTabsBar`)는 그 칸을 **안 읽고** 짧아진 목록을 온전한 목록처럼 셌다 —
 * 저장된 알림이 통째로 빠진 회에는 그 수가 **0** 이 되어 배지가 사라졌다.
 * 실주문 체결·라이센스 만료 알림이 와 있는데도 「읽을 것이 없다」로 보였다.
 * ★이 파일이 이미 금하던 그 일이다★ `ToolTabsBar` 의 `catch` 는 「조회 실패로 배지를
 * 0 으로 내리지 않는다」고 적어 두었는데, **통째로 실패한 회만 막고 «절반 실패» 는
 * 안 막았다.** 폰은 같은 판정(`notificationUnreadAfterFetch`)을 이미 갖고 있다.
 *
 * ★「모른다」와 「반쪽이라 안 내린다」를 가른다★ `counted` 가 `null` 이면(서버가 읽음을
 * 모르는 구버전) 그대로 `null` 이다 — 그 회에 직전 값을 되살리면 **모르는 것을 아는
 * 척하는** 셈이다(§178). 반쪽 판정은 셀 수 있었던 회에만 쓴다.
 *
 * ★온전한 조회는 한 글자도 안 바뀐다★ `partial` 이 `true` 가 아니면 이번에 센 수가
 * 그대로 앉는다 — 고객이 읽어 0 이 되면 배지는 사라진다(스스로 낫는다).
 * ★구버전 서버를 지어내지 않는다★ `partial` 이 `true` 가 **아닌** 값(칸이 없다 ·
 * `null` · 문자열 `'true'`)은 전부 온전한 조회로 본다.
 */
export function notificationUnreadAfterFetch(
  prev: number | null | undefined,
  counted: number | null,
  partial: unknown,
): number | null {
  if (counted === null || !Number.isFinite(counted)) return null
  if (partial !== true) return counted
  // 반쪽 조회에서 센 수는 **아래한계**일 뿐이다 — 직전에 세어 둔 값보다 작으면 안 내린다.
  const before = typeof prev === 'number' && Number.isFinite(prev) ? Math.trunc(prev) : null
  if (before === null) return counted
  return counted > before ? counted : before
}

/** 이 한 건이 읽음인가. 서버가 `read` 를 안 준 항목은 **읽음이라 하지 않는다**. */
export function isNotificationRead(item: NotificationItem | null | undefined): boolean {
  return item?.read === true
}

/** 배지 글자. 없거나 0이면 `null` — 빈 배지는 뜻이 없다(`supportUnread` 와 같은 규칙). */
export function notificationBadgeText(count: number | null | undefined): string | null {
  if (typeof count !== 'number' || !Number.isFinite(count)) return null
  const n = Math.trunc(count)
  if (n <= 0) return null
  return n > NOTIFICATION_BADGE_MAX ? `${NOTIFICATION_BADGE_MAX}+` : String(n)
}

/**
 * 툴바 버튼 설명(title). 배지가 없으면 종전 문구 그대로다.
 *
 * ★넓혀 말하지 않는다★ 「안 읽은 알림이 n개」까지만 말한다. 그 안에 무엇이 들었는지
 * (브리핑인지 체결인지)는 열어 봐야 아는 것이라 여기서 지어내지 않는다.
 */
export function notificationUnreadTitle(count: number | null | undefined, base: string): string {
  const badge = notificationBadgeText(count)
  if (!badge) return base
  return `안 읽은 알림 ${Math.trunc(count as number)}개 — ${base}`
}

/**
 * 「모두 읽음」이 서버에 보낼 기준 시각 = 지금 목록에서 **가장 새로운** 알림 시각.
 * 폰(`alpha-mobile/src/lib/notificationsRead.ts`)과 같은 규칙이다.
 *
 * ★화면에 없는 미래의 알림까지 미리 읽음으로 만들지 않는다★ 목록을 불러온 뒤에
 * 도착한 알림은 안 읽음으로 남아야 한다. 시각을 하나도 못 읽으면 `null` 이고,
 * 그때는 서버가 「지금」을 기준으로 잡는다.
 */
export function newestNotificationTimestamp(items: NotificationItem[]): string | null {
  let bestRaw: string | null = null
  let bestMs = Number.NEGATIVE_INFINITY
  for (const item of items || []) {
    const raw = item?.timestamp
    if (!raw) continue
    const ms = Date.parse(raw)
    if (!Number.isFinite(ms)) continue
    if (ms > bestMs) {
      bestMs = ms
      bestRaw = raw
    }
  }
  return bestRaw
}

/** 읽음 동기화 라우트(`/read-all`·`/read-reset`)의 응답 중 화면이 보는 부분. */
export interface ReadSyncResponse {
  ok?: boolean
  reason?: string
  read_at?: string | null
  changed?: boolean
}

const REASON_TEXT: Record<string, string> = {
  save_failed: '서버가 읽음 기준을 저장하지 못했습니다.',
}

/**
 * 서버 응답이 «성공» 인가.
 *
 * ★§178★ 이 라우트는 저장에 실패해도 **HTTP 200** 을 주고 실패는 본문 `ok:false`
 * 에만 있다. 예외가 안 났다고 성공이라 말하면, 「모두 읽음」이라 보고 닫았다가
 * 다음에 열었을 때 그대로 남아 있는 것을 고객이 두 번 겪는다.
 */
export function isReadSyncOk(res: ReadSyncResponse | null | undefined): boolean {
  return res?.ok === true
}

/**
 * 어느 쪽을 누른 회인가 — 「모두 읽음」(`all`) · 「읽음 초기화」(`reset`).
 *
 * ★왜 칸이 필요한가(2026-09-25 · 소스로 셌다 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹`)★ 이 두 요청은
 * 실패했을 때 **남는 것이 서로 반대**다(백엔드 `routes/notifications.py` 를 읽었다) ::
 *   · `/read-all` 이 실패하면 워터마크(`read_at`)가 **안 올라간다** → 모든 기기에서
 *     계속 **안 읽음**이다.
 *   · `/read-reset` 이 실패하면 워터마크가 **그대로 남는다** → 모든 기기에서
 *     계속 **읽음**이다.
 * 그런데 종전 문장은 한 벌이라 두 자리에 같은 말을 붙였다 — 「읽음 초기화」가
 * 실패한 고객은 「다른 기기에서도 그대로 안 읽음으로 보입니다」라는 **사실과 반대인**
 * 말을 읽고, 다시 읽으려던 브리핑을 「안 읽음」 필터에서 영영 못 찾았다(§178).
 * 폰도 같은 한 벌을 두 자리에 쓰고 있어 같은 모양으로 고쳤다.
 */
export type ReadSyncMode = 'all' | 'reset'

/**
 * 읽음 동기화 실패 안내. 사유를 모르면 지어내지 않는다.
 *
 * ★예외 메시지를 «날것으로» 싣지 않는다★ 이 두 요청
 * (`markAllNotificationsRead`·`resetNotificationsRead`)은 `api/backend.ts` 의
 * `apiFetch` 를 지난다 — 실패를 항상 `` `${path} → ${status}: ${본문}` `` 으로
 * 던지고, 서버까지 가지도 못했으면 Chromium 이 던진 `Failed to fetch` 를 **그대로**
 * 올린다. 예전 이 함수는 그 문자열을 그대로 첫 문장으로 썼다. 그래서 PC 알림함에서
 * 「모두 읽음」·「읽음 초기화」가 실패하면 고객이
 * `/api/notifications/read-all → 500: {"detail":"…"}` 라는 **내부 경로와 JSON**,
 * 또는 「Failed to fetch」라는 영어를 읽었다.
 * 사유를 고객이 읽을 말로 바꾸는 규칙은 `apiErrorText` **한 벌**뿐이다 — 여기에
 * 규칙을 베껴 두면 한쪽만 고쳐진 채 갈라진다(폰은 조각 ㉠-5 에서 같은 자리를 이미
 * 이 한 벌에 붙였다).
 * ★상태코드는 살려 둔다★ 사유 없이 코드만 온 실패는 `apiErrorText` 가
 * 「사유를 알 수 없습니다. (500)」으로 남긴다 — 문의할 때 유일한 단서다.
 */
export function readSyncFailNote(
  res: ReadSyncResponse | null | undefined,
  err?: unknown,
  mode: ReadSyncMode = 'all',
): string {
  let cause: string
  if (err !== undefined && err !== null) {
    cause = apiErrorText(err, '사유를 알 수 없습니다.')
  } else {
    const reason = res?.reason
    cause = (reason && REASON_TEXT[reason]) || (reason ? `사유: ${reason}` : '사유를 알 수 없습니다.')
  }
  if (mode === 'reset') {
    // ★지우려는 일이었다★ 서버에 남은 기준이 그대로이니 계속 「읽음」이다.
    return `읽음 기준이 지워지지 않았습니다 — ${cause} 다른 기기에서도 그대로 읽음으로 보입니다.`
  }
  return `읽음 표시가 저장되지 않았습니다 — ${cause} 다른 기기에서도 그대로 안 읽음으로 보입니다.`
}

/** 알림 읽음이 바뀌었다고 툴바 배지에 알리는 신호. */
export const NOTIFICATION_READ_CHANGED_EVENT = 'alpha:notifications-read-changed'

export function announceNotificationReadChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIFICATION_READ_CHANGED_EVENT))
  }
}
