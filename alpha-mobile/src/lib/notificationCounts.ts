// 폰 '알림' 화면 필터 칩(전체 / 안 읽음)의 상태 판정 (§178)
//
// 왜 있나 — 화면(`app/notifications.tsx`)이 두 칩을 `items` 에서 바로 파생시켰다.
// 조회가 실패하면 `catch` 가 `setItems([]); setLoadError(true)` 라(`:81~84`)
// 칩이 「전체 0 · 안 읽음 0」을 **계좌 사실로** 찍는데, 바로 아래 빈 상태는
// 「알림을 불러오지 못했습니다」라고 말한다. 한 화면이 서로 반대되는 말을 한다.
// 알림은 실주문 체결의 기록이라 '안 읽음 0' 을 믿고 넘기면 체결을 놓친다.
// (같은 병을 감사 로그에서 먼저 고쳤다 — `auditSummaryState.ts`.)
//
// 감사 로그와 세는 대상이 다르다 — 여기서 '안 읽음' 은 **서버가 준 목록**과
// **기기에 저장된 읽음 표시**(AsyncStorage)의 교집합이다. 목록을 못 받으면
// 읽음 표시가 멀쩡히 남아 있어도 셀 대상이 없다. 그래서 판정은 목록 쪽만 본다.
//
// 그리고 성공했을 때도 그 수는 **받아 온 만큼**의 수다. 라우트는
// `limit: int = Query(100, ge=1, le=500)` (`app/api/routes/notifications.py:70`)
// 이고 응답의 `count` 는 `len(notifications)` — 즉 **자른 뒤 건수**라 서버가
// 잘렸다고 말해 주지 않는다. 받은 건수가 요청 상한과 같으면 더 있을 수 있다.

/** 라우트 상한은 500 (`notifications.py:70` `le=500`). 그 위로는 올리지 않는다. */
export const NOTIFICATION_LIMIT_STEPS = [100, 300, 500] as const;

export type NotificationCountsState =
  | {
      kind: 'unknown';
      reason: string;
      /**
       * ★건수를 «모른다» 는 뜻의 null★ (조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³³¹²)
       * 숫자를 찍는 다른 자리(종류 칩)가 이 한 칸만 보고 「모른다」를 알 수 있게
       * 둔다 — `kind` 를 다시 갈라 보지 않는다. PC 의 `notificationCountScope`
       * (`alpha-desktop/src/lib/notificationsView.ts`)가 내는 `.suffix` 와 같은 칸이다.
       */
      suffix: null;
      totalText: string;
      unreadText: string;
      /** 헤더 배지에 찍을 값. 모르면 null — 배지를 아예 내지 않는다. */
      badgeText: string | null;
      /** [모두 읽음] 을 누를 수 있나. 손에 든 목록이 없으면 못 누른다. */
      canMarkAllRead: boolean;
    }
  | {
      kind: 'counts';
      /** 받은 건수가 요청 상한과 같다 — 더 있을 수 있다. */
      truncated: boolean;
      /**
       * 서버가 「저장된 알림을 못 읽어 빠졌다」고 했다(`partial`). 상한과 달리
       * **상한을 올려도 안 채워진다** — 그래서 `nextLimit` 은 여기에 안 걸린다.
       * 숫자에 붙는 `+` 만 같이 쓴다(둘 다 「이게 전부가 아니다」라는 뜻이다).
       */
      partial: boolean;
      /** 다음으로 올릴 수 있는 상한. 이미 최대면 null. */
      nextLimit: number | null;
      /**
       * ★숫자 뒤에 붙는 표식(`+` 또는 빈 글자)★ (조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³³¹²)
       * `totalText`·`unreadText`·`badgeText` 가 여태 **인라인으로** 붙여 온 그 값이다.
       * 같은 목록에서 센 다른 숫자(종류 칩 건수)에도 **같은 표식**이 붙어야 하므로
       * 이름을 줘서 내놓는다 — 화면이 `truncated || partial` 을 다시 세지 않는다.
       */
      suffix: string;
      note: string | null;
      total: number;
      unread: number;
      totalText: string;
      unreadText: string;
      badgeText: string | null;
      canMarkAllRead: boolean;
    };

/** 지금 상한 다음 단계. 이미 최대(500)면 null. */
export function nextNotificationLimit(limit: number): number | null {
  for (const step of NOTIFICATION_LIMIT_STEPS) {
    if (step > limit) return step;
  }
  return null;
}

/**
 * 상한에 걸렸을 때 적을 한 줄. 더 올릴 수 있는지에 따라 할 일이 갈린다.
 *
 * ★왜 함수로 떼어냈나(2026-09-26 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹⁵⁾)★ 여태 이 두 문장은
 * 아래 `notificationCountsState` 안에 인라인으로만 있었다. PC 알림함이 같은 판정을
 * 갖게 되면서(`alpha-desktop/src/lib/notificationsView.ts`) 문장이 두 벌이 되는데,
 * 인라인이면 `scripts/check_qty_text_parity.py` 가 묶을 자리가 없다 — 이름을 주면
 * 두 사본이 갈라지는 순간 그 검사가 먼저 깨진다. 글자는 한 자도 안 바뀐다.
 */
export function notificationTruncatedNote(limit: number, next: number | null): string {
  return next
    ? `최근 ${limit.toLocaleString()}건까지만 받았습니다 — 그보다 더 있을 수 있어 숫자에 +를 붙였습니다.`
    : `상한인 ${limit.toLocaleString()}건까지 받았습니다 — 그보다 더 있을 수 있으니 기간을 좁혀 보세요.`;
}

export function notificationCountsState(input: {
  loadError: boolean;
  items: { id: string }[];
  /** 기기에 저장된 읽음 표시. */
  readIds: Set<string>;
  /** 이 목록을 받을 때 서버에 요청한 상한. */
  limit: number;
  /**
   * 서버가 응답에 `partial: true` 를 실었나(`notificationPartialNote` 가 만든다).
   * 주지 않으면 종전과 똑같이 «빠진 것이 없다» 로 센다.
   */
  partial?: boolean;
}): NotificationCountsState {
  const { loadError, items, readIds, limit } = input;
  const partial = input.partial === true;

  if (loadError) {
    return {
      kind: 'unknown',
      reason: '조회에 실패해 건수를 셀 수 없습니다 — 0 건이라는 뜻이 아닙니다.',
      suffix: null,
      totalText: '—',
      unreadText: '—',
      badgeText: null,
      canMarkAllRead: false,
    };
  }

  const total = items.length;
  const unread = items.filter((i) => !readIds.has(i.id)).length;
  const truncated = total >= limit;
  // ★셈이 온전하지 않은 갈래는 둘이다★ 상한에 걸린 것(`truncated`)과 서버가
  // 빠뜨렸다고 고백한 것(`partial`). 어느 쪽이든 이 수가 «전부» 가 아니므로
  // 같은 `+` 를 붙인다. 다만 [더 보기] 는 상한 쪽에만 뜻이 있다.
  const suffix = truncated || partial ? '+' : '';
  const next = truncated ? nextNotificationLimit(limit) : null;

  return {
    kind: 'counts',
    truncated,
    partial,
    nextLimit: next,
    suffix,
    note: truncated ? notificationTruncatedNote(limit, next) : null,
    total,
    unread,
    totalText: `${total.toLocaleString()}${suffix}`,
    unreadText: `${unread.toLocaleString()}${suffix}`,
    badgeText: unread > 0 ? `${unread.toLocaleString()}${suffix}` : null,
    canMarkAllRead: unread > 0,
  };
}

/**
 * 서버가 「일부가 빠졌다」고 한 경우에만 낼 한 줄. 아니면 null.
 *
 * ★왜 있나(2026-09-23 · BACKLOG ᵈʳᵛ-h⁴ᵐ¹ᵉ³ᶜ)★ 라우트는 저장된 알림(`Message` —
 * 장전 브리핑·마감 요약·이상 변동·어드민 푸시, 그리고 보유종목 ±2/5/10% 도달)
 * 조회가 터지면 **감사 로그만 담아 200 으로** 주면서 `partial`·`missing` 으로
 * 그 사실을 적어 보낸다(`app/api/routes/notifications.py:273~296`). 폰 화면은
 * 그 두 칸을 **읽지도 않아서**(PC 는 읽는다) 짧아진 목록이 온전해 보였고,
 * 남은 것이 하나도 없는 회에는 「알림이 없습니다」까지 띄웠다.
 *
 * ★사유는 서버 것을 그대로 쓴다★ 화면이 사유를 지어내지 않는다. 서버가 사유를
 * 안 준 회에도 **빠졌다는 사실만은** 감추지 않는다(PC 와 같은 폴백 문구다 —
 * 같은 실패를 두 말로 적으면 한쪽이 낡는다).
 */
export function notificationPartialNote(
  resp: { partial?: boolean; missing?: string } | null | undefined,
): string | null {
  if (!resp || resp.partial !== true) return null;
  const missing = (resp.missing || '').trim();
  return missing || '일부 알림을 불러오지 못해 목록에서 빠져 있습니다.';
}
