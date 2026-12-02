// 폰 알림함의 「읽음」을 서버 기준과 합치는 규칙 (조각 ⓜ-1)
//
// ★왜 이 파일이 생겼나★ 읽음 상태가 이 기기의 AsyncStorage
// (`alpha_notifications_read_v2`)에만 있었다. 앱을 지웠다 깔거나 폰을 바꾸면
// 읽은 브리핑·마감 요약이 전부 다시 안 읽음으로 돌아왔고, PC 알림함에는
// 읽음이라는 개념 자체가 없었다.
//
// 서버는 이제 «이 시각 이전은 읽음» 이라는 기준 하나를 사용자마다 들고 있고
// (`GET /api/notifications` 의 `read_at`), 항목마다 그 기준으로 판정한 `read` 를
// 함께 준다. 항목별 플래그가 아니라 시각 하나인 이유는 알림이 두 갈래이기
// 때문이다 — 감사 로그는 DB 행이 없고(ID 가 문자열), 브리핑·마감 요약은
// `user_id=None` 전체 공지라 그 행의 `is_read` 를 켜면 **모든 고객이** 읽은 것이
// 된다.
//
// ★합집합이다★ 로컬에서 읽은 것 ∪ 서버가 읽음이라 한 것. 서버 기준으로 로컬을
// 덮어쓰면 이 기기에서 방금 한 건씩 읽은 것들이 다시 안 읽음으로 보인다.

import { apiErrorText } from './apiErrorText';

/** 화면이 다루는 알림 한 건 중, 읽음 판정에 필요한 부분만. */
export interface ReadableNotification {
  id: string;
  timestamp: string | null;
  /** 서버가 자기 기준(`read_at`)으로 판정해 준 값. 없으면 모른다. */
  read?: boolean;
}

/**
 * 화면이 실제로 「읽음」으로 칠할 ID 집합.
 *
 * ★서버가 `read` 를 안 주면(구버전 백엔드) 로컬만 쓴다★ 모르는 것을 읽음이라
 * 하지 않는다.
 */
export function effectiveReadIds(
  items: ReadableNotification[],
  localReadIds: Set<string>,
): Set<string> {
  const merged = new Set(localReadIds);
  for (const item of items) {
    if (item && item.read === true) merged.add(item.id);
  }
  return merged;
}

/**
 * 「모두 읽음」이 서버에 보낼 기준 시각 = 지금 목록에서 **가장 새로운** 알림 시각.
 *
 * ★지금 화면에 없는 미래의 알림까지 읽음으로 만들지 않는다★ 목록보다 나중에
 * 도착한 알림은 안 읽음으로 남아야 한다. 시각을 하나도 못 읽으면 `null` 을
 * 돌려주고, 그때는 서버가 «지금» 을 기준으로 잡는다.
 */
export function newestTimestamp(items: ReadableNotification[]): string | null {
  let bestRaw: string | null = null;
  let bestMs = Number.NEGATIVE_INFINITY;
  for (const item of items) {
    const raw = item?.timestamp;
    if (!raw) continue;
    const ms = Date.parse(raw);
    if (!Number.isFinite(ms)) continue;
    if (ms > bestMs) {
      bestMs = ms;
      bestRaw = raw;
    }
  }
  return bestRaw;
}

/** 서버 응답 중 읽음 동기화에 쓰는 부분. */
export interface ReadSyncResponse {
  ok?: boolean;
  reason?: string;
  read_at?: string | null;
}

const REASON_TEXT: Record<string, string> = {
  save_failed: '서버가 읽음 기준을 저장하지 못했습니다.',
};

/** 사유를 못 찾았을 때 할 말. 지어내지 않는다. */
const UNKNOWN_CAUSE = '사유를 알 수 없습니다.';

/**
 * 어느 짝을 눌렀는가 — 「모두 읽음」(`all`) · 「읽음 상태 초기화」(`reset`).
 *
 * ★지어낸 문제가 아니다(2026-09-25 · 소스로 셀다 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹`)★ 이 두
 * 요슭은 실패하면 **남는 것이 서로 반대**다(백엔드
 * `app/api/routes/notifications.py` 를 읽었다) ::
 *   · `/read-all` 이 실패하면 워토마크(`read_at`)가 **안 올라가** 모든
 *     기기에서 계속 **안 읽음**이다.
 *   · `/read-reset` 이 실패하면 워토마크가 **그대로 남아** 모든 기기에서
 *     계속 **읽음**이다.
 * 그런데 아래 문장은 한 벌이라 두 자리(`markAllRead`·`clearReadState`)에 같은
 * 말을 붙여, 「읽음 상태 초기화」가 실패한 고객은 「다시 안 읽음으로
 * 보인다」는 **사심과 반대인** 말을 읽었다. 이 파일 아래
 * `READ_STATE_SAVE_FAIL_NOTE` 가 「방향이 반대다」는 것을 이미 적어 둔 그
 * 자리다 — 이증은 저장소 몸이고, 여기는 서버 기준 몸이다.
 * PC 도 같은 한 벌을 두 자리에 쓰고 있어 같은 모양으로 계추었다.
 */
export type ReadSyncMode = 'all' | 'reset';

/**
 * 읽음 동기화 실패 안내.
 *
 * ★§178★ 이 백엔드는 저장에 실패해도 **HTTP 200** 을 주고 실패는 본문
 * `ok:false` 에만 있다. 예외가 안 났다고 성공이라 말하면 고객은 「모두 읽음」을
 * 봤는데 다음에 열었을 때 그대로 남아 있는 것을 두 번 겪는다.
 * 사유를 모르면 지어내지 않고 그대로 「사유를 알 수 없습니다」라고 적는다.
 *
 * ★예외 메시지를 «날것으로» 싣지 않는다(조각 ㉠-5)★ 이 두 요청은
 * `api/client.ts` 의 `request()` 를 지난다 — 실패를 항상
 * `API Error: {상태} — {사유}` 로 던지고, 서버까지 가지도 못했으면 React Native 가
 * 던진 `Network request failed` 를 **그대로** 올린다. 예전 이 함수는 그 문자열을
 * 그대로 첫 문장으로 썼다. 그래서 알림함에서 「모두 읽음」·「읽음 상태 초기화」가
 * 실패하면 고객이 「Network request failed 이 기기에서만 읽음으로 두면…」
 * 이라는 영어와, 「API Error: 500 …」이라는 개발자용 접두사를 읽었다.
 * 사유를 고객이 읽을 말로 바꾸는 규칙은 `apiErrorText` **한 벌**뿐이다 —
 * 여기에 규칙을 베껴 두면 한쪽만 고쳐진 채 갈라진다.
 */
export function readSyncFailNote(
  res: ReadSyncResponse | null | undefined,
  err?: unknown,
  mode: ReadSyncMode = 'all',
): string {
  let cause: string;
  if (err !== undefined && err !== null) {
    // `apiErrorText` 가 ① 서버가 준 사유만 남기고 ② 상태코드만 온 실패는
    // 「사유를 알 수 없습니다. (500)」로 코드를 살려 두며 ③ 서버에 닿지도 못한
    // 갈래는 한국어로 바꾸고 ④ 그 밖의 말(`인증 만료` 등)은 그대로 전한다.
    cause = apiErrorText(err, UNKNOWN_CAUSE);
  } else {
    const reason = res?.reason;
    cause = (reason && REASON_TEXT[reason]) || (reason ? `사유: ${reason}` : UNKNOWN_CAUSE);
  }
  if (mode === 'reset') {
    // ★지우려는 일이었다★ 서버에 남은 기준이 그대로이니 계속 「읽음」이다.
    return `${cause} 서버에 남은 읽음 기준이 그대로여서 이 기기와 다른 기기 모두 계속 읽음으로 보입니다.`;
  }
  return `${cause} 이 기기에서만 읽음으로 두면 다른 기기에서는 다시 안 읽음으로 보입니다.`;
}

/** 서버 응답이 «성공» 인가. `ok` 를 직접 본다(HTTP 200 만 보고 판단하지 않는다). */
export function isReadSyncOk(res: ReadSyncResponse | null | undefined): boolean {
  return res?.ok === true;
}

/**
 * 이 기기에 저장된 읽음 표시를 **읽어 오지 못한** 회에 화면이 할 말
 * (2026-09-22, 조각 `ᵈʳᵛ-h⁴ᵉ`).
 *
 * ★지어낸 문제가 아니다★ `app/notifications.tsx` 의 `loadReadState()` 는
 * `AsyncStorage.getItem(READ_KEY)` 를 `catch {}` 로 감싸 예외를 **통째로 버렸다.**
 * 그 회에 `readIds` 는 빈 집합 그대로라, 위 `effectiveReadIds` 가 합칠 것이 없어
 * **한 건씩 읽어 둔 알림이 전부 다시 「안 읽음」으로 그려지고**(굵은 제목 · 파란 점),
 * 헤더 배지와 「안 읽음」 칩에도 그 수가 도로 붙는다. 화면은 그 사실을 한 줄도
 * 말하지 않았다 — 같은 병을 폰 「AI 자동화」 스위치에서 먼저 고쳤다(`ᵈʳᵛ-h⁴ᵈ`).
 *
 * ★서버가 준 읽음은 그대로 산다★ 이 실패는 **이 기기에 남긴 몫**만 잃는다
 * (항목의 `read`). 그래서 「읽음을 전부 잃었다」고 말하지 않는다.
 *
 * ★런타임이 던진 말을 싣지 않는다(조각 ㉠-5 와 같은 이유)★ 이 갈래는 서버가
 * 아니라 기기 저장소가 던진 것이라 사유가 영어 그대로다(`Failed to get value
 * for key …`). 게다가 `JSON.parse` 가 깨진 회도 여기 떨어져 사유가 고객에게
 * 아무 할 일도 주지 않는다 — 아는 것(무엇을 잃었는지)만 적는다.
 */
export const READ_STATE_LOAD_FAIL_NOTE =
  '이 기기에 저장된 읽음 표시를 읽어 오지 못했습니다 — 이미 읽은 알림이 다시 「안 읽음」으로 보일 수 있습니다.';

/**
 * 이 기기에 읽음 표시를 **저장하지 못한** 회에 화면이 할 말
 * (2026-09-22, 조각 `ᵈʳᵛ-h⁴ᶠ`).
 *
 * ★지어낸 문제가 아니다★ `app/notifications.tsx` 의 `persistReadState()` 는
 * `AsyncStorage.setItem(READ_KEY)` 를 `catch {}` 로 감싸 실패를 **통째로 버렸다.**
 * 화면의 `readIds` 는 이미 갱신된 뒤라 그 회에는 「읽음」으로 그려지지만 저장소에는
 * 아무것도 안 남아, 알림함을 다시 열면 **도로 안 읽음**이다(위
 * `READ_STATE_LOAD_FAIL_NOTE` 와 잃는 것은 같고 «시점» 만 다르다).
 *
 * ★두 방향을 한 문장으로 말한다★ 이 갈래에 걸리는 자리는 둘이고 잃는 방향이 반대다:
 * · 한 건씩 누른 읽음 → 다음에 열면 **안 읽음**으로 돌아온다.
 * · 「읽음 초기화」 → 저장소에 남은 옛 표시가 그대로라 **읽음**이 도로 붙는다.
 * 그래서 어느 쪽이라 단정하지 않고 「지금 보이는 것과 다를 수 있다」까지만 적는다.
 *
 * ★「모두 읽음」에는 이 말을 붙이지 않는다★ 그쪽은 **서버에 먼저** 기준 시각을
 * 남기고(`markAllNotificationsRead`), 남았을 때만 이 기기에 적는다. 이 기기 저장이
 * 실패해도 다음에 열 때 서버가 준 `read` 가 그대로 읽음으로 칠한다 — 잃는 것이
 * 없는데 경고하면 그것도 거짓말이다(§178).
 *
 * ★런타임이 던진 말을 싣지 않는다(조각 ㉠-5 와 같은 이유)★ 기기 저장소가 던진
 * 사유는 영어 그대로이고(`Failed to set value for key …`), 고객에게 할 일을 주지
 * 않는다 — 아는 것(무엇을 잃었는지)만 적는다.
 */
export const READ_STATE_SAVE_FAIL_NOTE =
  '이 기기에 읽음 표시를 저장하지 못했습니다 — 알림함을 다시 열면 지금 보이는 읽음·안 읽음과 다를 수 있습니다.';

/**
 * 저장소에 담긴 값에서 이 기기의 읽음 ID 집합을 꺼낸다
 * (2026-09-22, 조각 `ᵈʳᵛ-h⁴ᵍ`).
 *
 * ★못 꺼내는 회를 «빈 집합» 으로 돌려준다★ 키가 아직 없거나(처음 쓰는 기기),
 * 담긴 값이 깨졌거나(`JSON.parse` 실패), 배열이 아닌 다른 것이 담긴 회에는
 * **지킬 옛 표시 자체가 없다.** 그런 회에 덮어써도 잃는 것이 없다.
 * ★저장소가 «던진» 회는 여기로 오지 않는다★ 그때는 옛 표시가 있는지조차 모르므로
 * 부르는 쪽이 아예 쓰지 않고 `READ_STATE_SAVE_FAIL_NOTE` 를 띄운다 — 모르는 것을
 * 「없다」로 바꾸지 않는다(§178).
 */
export function parseStoredReadIds(raw: string | null | undefined): Set<string> {
  if (!raw) return new Set();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return new Set();
  }
  if (!Array.isArray(parsed)) return new Set();
  return new Set(parsed.filter((v): v is string => typeof v === 'string'));
}

/**
 * 한 건씩 누른 읽음을 쓰기 직전에 저장소의 옛 표시와 **합친다**
 * (2026-09-22, 조각 `ᵈʳᵛ-h⁴ᵍ`).
 *
 * ★지어낸 문제가 아니다★ `app/notifications.tsx` 의 `markRead` 는 화면이 들고 있는
 * `readIds`(= 이 회에 **읽어 온** 집합)에 하나를 더해 **통째로** 썼다. `loadReadState`
 * 가 실패한 회에 그 집합은 비어 있으므로, 그 뒤 알림 한 건을 누르면 저장소에 남아
 * 있던 옛 읽음 표시가 **그 한 건으로 갈렸다.** 「못 읽었다」(`ᵈʳᵛ-h⁴ᵉ`)·「못 썼다」
 * (`ᵈʳᵛ-h⁴ᶠ`)는 말하게 됐지만, **쓸 수 있는데 옛 것을 지우는** 이 갈래는 둘 다 안 뜬다.
 *
 * ★`markRead` 에만 쓴다★ 「모두 읽음」·「읽음 초기화」는 집합을 **새로 짓는**
 * 일부러 한 덮어쓰기다(게다가 서버에 먼저 남긴다) — 거기서 합치면 「읽음 초기화」가
 * 아무것도 못 지운다.
 */
export function mergeReadIdsForWrite(stored: Set<string>, next: Set<string>): Set<string> {
  const merged = new Set(stored);
  for (const id of next) merged.add(id);
  return merged;
}

/* ── 열어 보지 않고도 «새 알림이 있다» 를 아는 자리 (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁶) ──────
 *
 * ★근거(소스로 셌다 · 추측 0건)★ 폰에서 알림함(`/notifications`)으로 가는 길은
 * 「시스템」 탭의 카드 **한 곳**뿐이고(`app/(tabs)/system.tsx` — `router.push('/notifications')`
 * 를 하는 자리가 폰 전체에 그 하나다), 그 카드에는 안 읽은 건수를 말하는 칸이 없었다.
 * ★폰에는 푸시가 없다★ `expo-notifications` 가 `package.json` 에 **0건**이라
 * (BACKLOG `ᵈʳᵛ-h⁴ᵐ¹ᵉ³` 가 센 그대로) 알림이 도착했다는 사실을 고객에게 알리는 자리가
 * 제품 안에 **하나도 없다.** 즉 체결·라이센스 만료·도달 알림이 쌓여도 고객은 그 카드를
 * 눌러 볼 «생각을 해야만» 알 수 있었다.
 * ★PC 는 이미 말한다★ `alpha-desktop/src/lib/notificationsRead.ts` 의
 * `notificationBadgeText`·`NOTIFICATION_BADGE_MAX` 가 상단줄 배지를 만든다 —
 * 아래 두 함수는 **그 파일과 글자가 같다**(상한 99·`99+`·0 이면 `null`).
 *
 * ★세는 규칙은 PC 를 베끼지 않았다 — 폰의 읽음 모델이 다르다★ PC 는 서버 기준
 * (`read_at` 이 있는가 → `serverKnowsRead`)만 보는데, 폰은 이 기기의 AsyncStorage 와
 * 서버 기준의 **합집합**으로 읽음을 정한다(`effectiveReadIds` — 이 파일 머리말).
 * 그래서 세는 자리도 그 한 벌을 그대로 부른다. 베껴 두면 배지와 목록의 「안 읽음」이
 * 갈리는 날이 온다.
 */

/** 이 기기의 읽음 표시가 담긴 키. ★한 벌이다★ 화면(`app/notifications.tsx`)도 이것을 쓴다. */
export const NOTIFICATION_READ_KEY = 'alpha_notifications_read_v2';

/** 배지에 찍는 최대 수. 넘으면 `99+`. PC 와 같은 값이다. */
export const NOTIFICATION_BADGE_MAX = 99;

/**
 * 안 읽은 알림 건수. 읽음 판정은 `effectiveReadIds` **한 벌**이다.
 *
 * ★목록을 못 받은 회는 부르지 않는다★ 조회 실패에 `0` 을 돌려주면 배지가 사라져
 * 「읽을 것이 없다」로 읽힌다(§178). 그 판단은 부르는 쪽(`useNotificationUnread`)이
 * 하고, 거기서는 직전 값을 그대로 둔다.
 */
export function notificationUnreadCount(
  items: ReadableNotification[],
  localReadIds: Set<string>,
): number {
  const read = effectiveReadIds(items, localReadIds);
  let n = 0;
  for (const item of items) {
    if (item && !read.has(item.id)) n += 1;
  }
  return n;
}

/**
 * 이번 조회로 배지에 앉힐 수 — **반쪽짜리 조회로는 배지를 내리지 않는다**(2026-09-25).
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★ `GET /api/notifications` 는 저장된 알림
 * (장전 브리핑·마감 요약·이상 변동·어드민 푸시)을 못 읽은 회에 **200 으로** 주면서
 * `partial:true` 로 그 사실을 적어 보낸다(`app/api/routes/notifications.py:293`).
 * 목록 화면은 그 칸을 읽어 ⚠ 한 줄을 세우는데(`app/notifications.tsx:334`),
 * 배지를 세는 자리는 그 칸을 **안 읽고** 짧아진 목록을 온전한 목록처럼 셌다.
 * 그래서 서버가 절반을 못 읽은 회에 배지가 **내려가거나 사라졌고**, 폰에는 푸시가
 * 없어(`expo-notifications` 0건) 배지가 유일한 알림 통로라 고객은 체결·라이센스
 * 만료 알림이 와 있는 줄도 모른 채 알림함을 안 열었다(§178 — 「못 읽었다」가
 * 「읽을 것이 없다」로 바뀐다).
 *
 * ★더 세는 쪽으로만 틀린다★ 이 파일 머리말과 `useNotificationUnread` 가 적어 둔
 * 그대로다 — 배지는 「덜 세는」 실수보다 「더 세는」 실수가 안전하다. 반쪽 조회에서
 * 센 수는 **아래한계**일 뿐이므로 직전 값보다 작으면 직전 값을 그대로 둔다.
 * ★온전한 조회는 한 글자도 안 바뀐다★ `partial` 이 아니면 이번에 센 수가 그대로
 * 앉는다 — 고객이 실제로 읽어 0 이 되면 배지는 사라진다(스스로 낫는다).
 */
export function notificationUnreadAfterFetch(
  prev: unknown,
  counted: number,
  partial: unknown,
): number {
  const before = typeof prev === 'number' && Number.isFinite(prev) ? Math.trunc(prev) : 0;
  if (partial !== true) return counted;
  return counted > before ? counted : before;
}

/**
 * 배지에 그릴 글자. 0 건·수가 아닌 값은 `null` — 칸 자체를 만들지 않는다
 * (빈 배지는 뜻이 없고, 「0」은 「읽을 것이 없다」를 단정한다).
 */
export function notificationBadgeText(count: unknown): string | null {
  if (typeof count !== 'number' || !Number.isFinite(count)) return null;
  const n = Math.trunc(count);
  if (n <= 0) return null;
  return n > NOTIFICATION_BADGE_MAX ? `${NOTIFICATION_BADGE_MAX}+` : String(n);
}
