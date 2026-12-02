// 푸시 알림을 «눌렀을 때» 어디로 갈지 — 규칙만 담는다(구독도 이동도 하지 않는다).
//
// ★왜 필요한가(실측 2026-09-06)★ 서버는 푸시에 `data.type` 을 실어 보낸다
// (`support_push.py:50` = `support_reply`, `instance_start_push.py:77` =
// `instance_auto_start_failed`). 그런데 폰 앱에서 그 값을 읽는 곳이 **0곳**이었다 —
// `addNotificationResponseReceivedListener` 는 `services/push.ts` 에 있지만
// 부르는 곳이 없었고, 유일한 리스너 등록처였던 `usePushSetup()` 은
// `app/_layout.tsx` 에서 시작 크래시 격리 목적으로 꺼져 있다. 그래서 알림은 뜨지만
// **눌러도 아무 일도 일어나지 않았다.** 고객은 알림을 받고도 그 화면을
// 직접 찾아 들어가야 했다.
//
// ★§178 — 모르는 종류를 아무 화면에나 떨구지 않는다★
// 여기 적힌 네 종류는 «그 내용을 실제로 보여 주는 화면이 있다» 를 소스로 확인한
// 것만이다. 그 밖의 종류(`morning_briefing`·`closing_report`·`anomaly_signal`)는
// 서버가 보내지만, 그 푸시의 내용이 앱 어느 화면에 그대로 남는지 확인하지 못했다
// (스케줄러가 리포트를 만들어 **푸시만** 하고 저장하지 않는다 —
// `ai_scheduler.default_closing_handler`). 확인 못 한 것은 잇지 않는다.
// 잘못 이으면 「눌렀더니 관계없는 화면이 열린다」가 되어 지금보다 나쁘다.
//
// ★서버가 보내는 종류를 2026-09-20 에 전수로 다시 셌다(`git grep 'data={"type"'`)★
// **여덟 종류**다. 종전 머리말은 「열 종류」라 적었는데 그중 `community_notify` 는
// **푸시가 아니다** — `community.py:157` 은 `ws_manager.send_to_user` 로 보내는
// 웹소켓 글이고, 폰은 그것을 이미 전역 배너(`src/ui/CommunityNotifyToast.tsx`)로
// 받아 누르면 그 글 상세(`app/community-detail.tsx`)로 간다. 이 표가 볼 일이 아니다.
// 잇지 **않은** 것과 그 이유는 다음과 같다(추측 0건):
//   · `scheduled_strategy`(`scheduled_strategy_engine.py:3853`) — 한 종류에 체결·
//     시작·중지·오류가 다 실린다. 갈 곳이 하나로 정해지지 않아 사람이 정할 자리다.
//   · `daily_report`(`daily_report.py:157`) — **고객에게 가지 않는다.** 받는 곳이
//     `FCM_ADMIN_TOKENS` 환경변수에 적힌 운영자 토큰뿐이다(`daily_report.py:143`).
//   · `morning_briefing`·`closing_report`·`anomaly_signal` — 위 문단의 이유 그대로.

export interface PushTapTarget {
  /** expo-router 경로. */
  pathname: string;
  /** 어떤 푸시라서 여기로 가는지 — 로그·테스트용. 화면 문구로 쓰지 않는다. */
  type: string;
  /**
   * 그 화면에 넘길 파라미터. 실을 것이 없으면 **키 자체가 없다**(`undefined`).
   *
   * ★확인한 것만 싣는다★ 화면이 실제로 읽는 파라미터만 여기 넣는다. 화면이 받지
   * 않는 값을 실으면 URL 만 길어지고 고객에게는 아무 차이가 없다.
   */
  params?: Record<string, string>;
}

// ★`Object.create(null)` 인 이유★ 보통의 객체 리터럴이면 `ROUTE_BY_TYPE['toString']`
// 이 상속받은 «함수» 를 돌려준다. 서버가 보낸 적 없는 `type: "constructor"` 하나로
// 경로가 함수인 이동 지시가 만들어져 엉뚱한 화면 전환을 시도하게 된다.
/** `data.type` → 화면. 여기 없는 종류는 이동하지 않는다. */
const ROUTE_BY_TYPE: Record<string, string> = Object.assign(Object.create(null), {
  // 운영자가 내 글에 답을 달았다 → 고객 게시판(내 글·답변이 남는 자리, `app/support.tsx`).
  support_reply: '/support',
  // 자동 시작으로 켜지기로 한 인스턴스가 못 떴다 → 인스턴스 목록.
  // 실패 사유(`start_failed_reason`)가 그 카드에 붙는다(`app/(tabs)/instances.tsx`).
  instance_auto_start_failed: '/(tabs)/instances',
  // 라이선스 만료가 다가온다/지났다 → 내 라이선스(`app/my-license.tsx`).
  // ★그 화면이 «바로 이 푸시의 내용» 을 그린다(2026-09-20 · 소스로 셌다)★
  //   보내는 쪽(`license_reminder.py:485~493`)이 싣는 세 값 — 등급·만료일·남은 일수 —
  //   을 그 화면이 그대로 보여 주고(`ASSET_LABELS`·`expiryNoticeText`·`licenseHeadNotice`),
  //   푸시가 시키는 「연장해주세요」의 실제 자리(`licensePurchaseGuide`)도 거기다.
  //   그 화면 머리말도 스스로 진입로를 「알림 D-day 메시지 클릭」이라 적어 두었는데,
  //   **그 길이 여태 없었다** — 눌러도 아무 일도 일어나지 않았다.
  // ★파라미터는 없다★ 서버가 이 푸시에 싣는 것은 `type` 하나뿐이고
  //   (`license_reminder.py:166`), 그 화면은 제 라이선스를 스스로 불러 온다.
  license_reminder: '/my-license',
  // 무료체험·구독의 만료 예고(D-3·D-1)·만료·결제 확인 → 내 라이선스(`app/my-license.tsx`).
  // ★한 종류에 네 글이 실리는데, 그중 «고객에게 닿는 셋»이 전부 이 화면이다★
  //   보내는 함수가 범용이라(`notification_service._fcm_push`) 종류만으로는 무슨
  //   글인지 못 가른다 — 그래서 여태 안 이어 두었다. 2026-09-20 에 그 함수를 부르는
  //   곳을 전수로 셌다(`git grep '_fcm_push('` · 넷이고 전부 같은 파일이다):
  //   · `:539` 만료 예고(D-3·D-1) — `trial_expiry_scheduler` 가 1시간마다 부른다.
  //   · `:579` 만료됨 — 같은 스케줄러(`trial_expiry_scheduler.py:188`).
  //   · `:793` 결제 확인 — 입금이 잡히면(`virtual_account.py:458`).
  //   셋 다 «내 등급·만료일·남은 일수·연장 자리» 를 말하는 글이고, 그 넷을 그리는
  //   화면이 바로 `my-license` 다(`licenseHeadNotice`·`expiryNoticeText`·
  //   `licensePurchaseGuide`). `license_reminder` 를 여기로 보낸 근거와 **같다**.
  //   · 넷째 `:402` 환영(무료체험 시작)만 성격이 다른데, 그 자리는 **구조적으로**
  //     **0통**이다 — `_fcm_push` 는 `DeviceToken` 이 없으면 0을 돌리는데, 이 함수는
  //     계정을 만드는 바로 그 요청 안에서 불려(`trial.py:499`) 토큰이 있을 수 없다
  //     (보내는 쪽 독스트링이 그 이유를 적어 두었다). 그 글의 전문은 알림함에 남는다
  //     (`_save_inbox` → `app/notifications.tsx`).
  // ★파라미터는 없다★ 서버가 싣는 것은 `type` 하나뿐이다(`notification_service.py:296`).
  trial_notification: '/my-license',
  // 코인 봇(WILD_SNIPER)이 시그널·정지를 알렸다 → 그 봇 화면(`app/(tabs)/sniper.tsx`).
  // ★번호가 있을 때만 간다★ 그 화면은 «활성 계좌» 의 봇만 그리므로(`getSniperStatus(
  //   activeInstance.id)`), 번호 없이 보내면 **알림과 다른 봇**이 열릴 수 있다.
  //   아래 `REQUIRES_PARAMS` 가 그것을 막는다. 서버는 늘 싣는다
  //   (`app/engine/wild_sniper.py:1000` — `str(self.instance_id)`).
  sniper_bot: '/(tabs)/sniper',
});

/**
 * **파라미터가 없으면 아예 이동하지 않는** 종류.
 *
 * ★왜 필요한가★ 보통은 파라미터가 없어도 목록까지는 가는 것이 낫다. 그런데 «그
 * 화면이 지금 고른 것 하나만 그리는» 자리는 다르다 — 엉뚱한 대상을 열어 놓고
 * 고객이 그것을 알림의 대상이라고 믿게 되면 지금(아무 데도 안 감)보다 나쁘다.
 */
const REQUIRES_PARAMS = new Set<string>(['sniper_bot']);

// ★파라미터 규칙★ 종류마다 «그 화면이 실제로 읽는» 파라미터만 뽑는다.
//   서버가 싣는 값(`support_push.py:50` 의 `post_id`)이 있어도, 화면이 그것을
//   받지 않으면 여기 넣지 않는다.
//   · `support_reply` → `app/support.tsx` 가 `postId` 를 읽어 그 글을 펴 준다.
//   · `instance_auto_start_failed` → `app/(tabs)/instances.tsx` 가 `instanceId` 를 읽어
//     그 카드를 짚어 주고(2026-09-06), `failedCount` 로 「나머지도 있다」를 적는다.
//     못 뜬 사유는 이미 그 카드에 붙어 있다(백엔드 `start_failure_notice`).
const PARAMS_BY_TYPE: Record<
  string,
  (data: Record<string, unknown>) => Record<string, string> | undefined
> = Object.assign(Object.create(null), {
  support_reply: (data: Record<string, unknown>) => {
    const id = idParam(data.post_id);
    return id ? { postId: id } : undefined;
  },
  // ★번호를 못 읽으면 개수만 싣지 않는다★ 짚어 줄 카드가 없는데 「모두 3개였습니다」만
  //   띄우면 고객은 어차피 목록을 처음부터 훑어야 한다 — 지금(목록까지만)과 같다.
  //   서버는 id 가 없으면 빈 문자열을 싣는다(`instance_start_push.py:77`).
  instance_auto_start_failed: (data: Record<string, unknown>) => {
    const id = idParam(data.instance_id);
    if (!id) return undefined;
    const count = idParam(data.count);
    return count ? { instanceId: id, failedCount: count } : { instanceId: id };
  },
  // ★같은 키를 같은 이름으로 넘긴다★ 받는 쪽(`app/(tabs)/sniper.tsx`)은
  //   `instanceDeepLinkId` 한 벌로 읽는다 — 자동 시작 실패 푸시와 같은 규칙이다.
  sniper_bot: (data: Record<string, unknown>) => {
    const id = idParam(data.instance_id);
    return id ? { instanceId: id } : undefined;
  },
});

/**
 * 양의 정수 식별자만 문자열로 돌려준다. 아니면 `undefined`.
 *
 * ★FCM 은 문자열로 싣지만 로컬 알림은 숫자를 그대로 넣을 수 있다★ 둘 다 받되,
 * 숫자꼴이 아니면 버린다 — 화면에 이상한 값을 넘겨 엉뚱한 글을 찾게 하지 않는다.
 */
function idParam(raw: unknown): string | undefined {
  const text =
    typeof raw === 'string' ? raw.trim()
      : typeof raw === 'number' && Number.isSafeInteger(raw) ? String(raw)
        : '';
  if (!/^[0-9]{1,15}$/.test(text)) return undefined;
  if (Number(text) <= 0) return undefined;
  return String(Number(text)); // 앞자리 0 을 다듬는다("007" → "7")
}

/**
 * 누른 알림의 `data` 로 갈 곳을 정한다. 정할 수 없으면 `null` — **아무 데도 안 간다**.
 *
 * ★FCM 은 data 값을 문자열로만 보낸다★ 그래서 문자열만 읽고, 문자열이 아니면 버린다.
 */
export function pushTapTarget(data: unknown): PushTapTarget | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const raw = (data as Record<string, unknown>).type;
  const type = typeof raw === 'string' ? raw.trim() : '';
  if (!type) return null;
  const pathname = ROUTE_BY_TYPE[type];
  if (typeof pathname !== 'string' || !pathname) return null;
  const extract = PARAMS_BY_TYPE[type];
  const params = typeof extract === 'function' ? extract(data as Record<string, unknown>) : undefined;
  // 번호가 없으면 엉뚱한 대상을 열지 않는다 — 아무 데도 안 간다.
  if (!params && REQUIRES_PARAMS.has(type)) return null;
  return params ? { pathname, type, params } : { pathname, type };
}

/** 이 종류를 앱이 이동으로 처리하는가. (테스트·진단용) */
export function isRoutablePushType(type: string): boolean {
  return typeof ROUTE_BY_TYPE[type] === 'string';
}
