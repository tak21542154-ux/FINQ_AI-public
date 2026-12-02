/**
 * notificationKindFilter — 폰 알림함을 «종류로» 걸러 보는 규칙 (조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³)
 *
 * ★왜 필요했나★ 두 조각(`4f4cff66c` 예약매매 · `45475c0bd` 코인 봇)이 서버가 적는
 * 알림함 종류를 사건마다 갈라 두었고, 폰 목록은 그 다섯을 **아이콘으로는 이미**
 * 가른다(`app/notifications.tsx` 의 `ICON`·`COLOR`). 그런데 폰의 필터는
 * `'all' | 'unread'` **둘뿐**이라, 브리핑이 매일 쌓이는 알림함에서 「내 손절이
 * 언제였나」를 찾으려면 수백 줄을 손으로 훑어야 했다.
 * PC 알림함은 같은 다섯을 **칩으로 이미 걸러 준다**(`alpha-desktop/src/components/
 * notifications/NotificationsPanel.tsx` 의 `FILTERS` 여섯). 폰에만 그 한 벌이 없었다.
 *
 * ★새 어휘 0글자★ 종류 이름은 PC `lib/notificationsView.ts` 의 `BADGE[*].label` 을
 * **글자 그대로** 쓴다(체결·목표수익·손절·실패·브리핑·요약·이상 변동). 칩 순서도
 * PC `FILTERS` 그대로다 — 두 기기에서 같은 자리에 같은 이름이 서야 한다.
 *
 * ★§178 — 걸러서 0건인 것을 「알림이 없다」로 말하지 않는다★ 종류를 골라 0건이면
 * 그것은 「알림이 없다」가 아니라 «그 종류가» 없는 것이다. 고객이 칩을 켜 둔 것을
 * 잊고 「알림이 안 온다」고 읽으면 실제로 온 체결을 못 본다.
 *
 * 이 파일은 순수 함수만 둔다 — 화면·아이콘·색을 모른다(아이콘 표는 화면 것이 정본이라
 * 사본을 두지 않는다).
 */

/** 서버(`app/api/routes/notifications._MESSAGE_TYPE_MAP`)가 좁혀서 주는 다섯. */
export type NotificationKind = 'execution' | 'target' | 'stop_loss' | 'system' | 'signal';

/** 칩 순서 = PC `FILTERS` 순서. `null`(전체)은 화면이 앞에 붙인다. */
export const NOTIFICATION_KINDS: readonly NotificationKind[] = [
  'system',
  'signal',
  'execution',
  'target',
  'stop_loss',
] as const;

/** 종류 이름. PC `BADGE[*].label` 과 **글자까지 같다**. */
export const NOTIFICATION_KIND_LABEL: Record<NotificationKind, string> = {
  execution: '체결',
  target: '목표수익',
  stop_loss: '손절·실패',
  system: '브리핑·요약',
  signal: '이상 변동',
};

/**
 * 모르는 종류는 **지어내지 않고** `system` 으로 받는다(PC `notificationKind` 와 같은 규칙).
 * ★서버가 여섯째를 늘리는 날 폰이 빈 아이콘을 그리거나 그 줄을 잃지 않게 하는 자리다★
 * 종전 화면은 `ICON[n.type]` 를 바로 찾아 써서, 표에 없는 종류가 오면 아이콘 이름이
 * `undefined` 였다.
 */
export function notificationKind(type: unknown): NotificationKind {
  const raw = String(type ?? '').trim().toLowerCase();
  return (NOTIFICATION_KINDS as readonly string[]).includes(raw)
    ? (raw as NotificationKind)
    : 'system';
}

/** `kind` 가 `null`(전체)이면 **손대지 않고 그대로** 돌려준다. */
export function filterByNotificationKind<T extends { type?: unknown }>(
  items: readonly T[],
  kind: NotificationKind | null,
): T[] {
  if (kind === null) return items.slice();
  return items.filter((it) => notificationKind(it.type) === kind);
}

/**
 * 이 화면이 실제로 손에 쥔 창. ★상한에 걸린 회에 쥔 것은 «전부» 가 아니다★
 * `notificationCountsState({ … }).truncated`·`.total` 을 그대로 넘긴다 — 화면이
 * 다시 재지 않는다. ★조회가 실패한 회(`kind: 'unknown'`)에는 이것을 주지 않는다★ —
 * 그 회는 숫자를 한 글자도 모르고, 조회 실패 문구가 이미 서 있다.
 */
export type NotificationKindWindow = { truncated: boolean; total: number };

/**
 * ★상한에 걸려 «잘린» 목록이었다는 사실을 대는 꼬리★ (조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³³¹)
 * PC 알림함(`alpha-desktop/src/lib/notificationsView.ts` · `notificationTruncatedNote`)이
 * 이미 쓰는 낱말을 **글자 그대로** 다시 쓴다 — 같은 사실을 기기마다 다른 말로
 * 적지 않는다(`notificationKindEmptyTruncated.test.ts` 가 두 사본을 맞대 본다).
 * ★할 일은 여기에 적지 않는다★ 상한 고지문(`counts.note`)과 [더 보기] 단추가
 * 목록 위에 이미 서 있다 — 없는 단추를 누르라고 말하지 않기 위해 사실만 적는다.
 */
export const NOTIFICATION_KIND_TRUNCATED_TAIL = '그보다 더 있을 수 있습니다.';

/**
 * 걸러서 0건인 회에 낼 한 줄. ★고른 것을 되읽어 준다★
 * 종류를 안 골랐으면 `null` — 그 회의 문구는 화면이 종전에 쓰던 것(`알림이 없습니다` ·
 * `안 읽은 알림이 없습니다`)이 그대로 맞다.
 *
 * ★잘린 창을 «기간 전부» 로 말하지 않는다(§178)★ `window.truncated` 가 참이면 이
 * 화면이 본 것은 「받아 온 N건」 이다 — 그 밖에 손절이 있어도 여기서는 못 센다.
 * 넘기지 않으면 종전 그대로다(종전 호출부가 깨지지 않는다).
 */
export function notificationKindEmptyNote(
  kind: NotificationKind | null,
  unreadOnly: boolean,
  window?: NotificationKindWindow | null,
): string | null {
  if (kind === null) return null;
  const label = NOTIFICATION_KIND_LABEL[kind];
  const picked = unreadOnly ? `안 읽은 「${label}」` : `「${label}」`;
  // 정말로 한 건도 못 받은 회(`total <= 0`)는 잘린 것이 아니다 — 종전 문구가 맞다.
  if (window?.truncated === true && window.total > 0) {
    return `받아 온 ${window.total.toLocaleString()}건 안에는 ${picked} 알림이 없습니다`;
  }
  return `${picked} 알림이 없습니다`;
}

/* ── 칩에 건수를 적는다 (조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³³¹² · 2026-09-30) ───────────────────
   ★왜 있나 — PC 에는 있고 폰에만 0곳이었다(소스로 셌다 · 추측 0건)★
   PC 알림함은 칩 여섯을 `{f.label} {n}{scope.suffix}` 로 그려, 「📉 손절·실패 0+」
   처럼 **누르기 전에** 그 종류가 몇 건인지 말해 준다
   (`alpha-desktop/src/components/notifications/NotificationsPanel.tsx` · `FILTERS` 자리).
   폰 칩은 `{NOTIFICATION_KIND_LABEL[k]}` **이름만** 그렸다. 그래서 폰 고객은
   「내 손절이 있나」를 알려면 칩 다섯을 **하나씩 눌러 보고** 매번 목록이 비는지
   확인하는 길밖에 없었다 — 다섯 번 눌러야 답이 나오는 질문이었다.

   ★세는 대상은 «읽음 칩을 물린 뒤» 다★ 폰에는 PC 에 없는 [안 읽음] 칩이 있다.
   여기서 세는 수가 「누르면 보일 줄 수」와 달라지면, 「손절·실패 3」인데 목록이
   0줄인 회가 생긴다(§178). 그래서 화면은 읽음으로 이미 거른 목록을 넘긴다 —
   빈 자리 문구(`notificationKindEmptyNote`)가 「안 읽은 「손절·실패」」라고 두 축을
   겹쳐 말하는 것과 같은 규칙이다.

   ★표식(`+`)은 다시 세지 않는다★ `notificationCountsState(...).suffix` 를 그대로
   받는다. 머리말 숫자와 칩 숫자에 `+` 가 **같이** 붙고 같이 사라져야 한다.       */

/** 종류별 건수. 모르는 종류는 `notificationKind` 규칙대로 `system` 으로 센다. */
export function notificationKindCounts<T extends { type?: unknown }>(
  items: readonly T[],
): Record<NotificationKind, number> {
  const out: Record<NotificationKind, number> = {
    execution: 0, target: 0, stop_loss: 0, system: 0, signal: 0,
  };
  for (const it of items) out[notificationKind(it.type)] += 1;
  return out;
}

/**
 * 칩 한 개에 적을 글자. `전체` 칩도 같은 함수로 적는다(사본을 두지 않는다).
 *
 * ★조회가 실패한 회는 숫자를 «지어내지 않는다»(§178)★ `suffix` 가 `null` 이면
 * 건수를 모르는 회다 — 읽음 칩이 그 회에 쓰는 글자(`—` · `notificationCountsState`
 * 의 `totalText`)를 **그대로** 쓴다. 「손절·실패 0」으로 적으면 「손절이 없었다」로
 * 읽히고, 알림은 실주문 체결의 기록이다.
 */
export function notificationKindChipText(
  label: string,
  count: number,
  suffix: string | null,
): string {
  if (suffix === null) return `${label} —`;
  return `${label} ${count.toLocaleString()}${suffix}`;
}
