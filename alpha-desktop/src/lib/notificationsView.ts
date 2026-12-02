/**
 * notificationsView — PC 알림함이 화면에 무엇을 적을지 정하는 규칙 (2026-09-06, 조각 ⓜ-2)
 *
 * ★왜 PC 에 알림함이 필요했나★ 장전 브리핑·마감 요약·이상 변동은 `ai_scheduler` 가
 * 푸시하면서 이제 서버에 남는다(조각 ⓜ). 그런데 그 저장분을 읽는 화면이 **폰에만**
 * 있었다 — 데스크톱에서 `/api/notifications` 를 부르는 곳이 **0곳**이었다(grep 0건).
 * PC 로만 쓰는 고객은 푸시를 놓치면 그날 브리핑을 어디에서도 다시 볼 수 없었다.
 *
 * ★타입은 서버가 5가지로 좁혀서 준다★ `app/api/routes/notifications.py` 의
 * `_MESSAGE_TYPE_MAP` 이 `execution|target|stop_loss|system|signal` 밖으로 나가지
 * 않게 이미 막아 두었다. 그래도 화면은 **모르는 타입이 와도 깨지지 않게** 받는다 —
 * 서버가 종류를 하나 늘리는 날 PC 만 빈 칸을 그리면 안 된다.
 *
 * ★§178 — 없는 것을 말하지 않는다★
 * · 서버가 `partial: true` 로 「일부가 빠졌다」고 말하면 그 사실을 **감추지 않는다.**
 *   목록이 짧은 것을 「알림이 없다」로 읽으면 고객은 오지 않은 브리핑을 기다린다.
 * · 문구의 주인은 서버다 — `missing` 을 주면 그대로 쓴다. 화면이 사유를 지어내지 않는다.
 * · 시각을 못 읽으면 상대시간을 **꾸며내지 않고** 빈 문자열을 준다.
 */

/** 폰 알림 화면(`alpha-mobile/app/notifications.tsx`)이 아는 5가지. */
export type NotificationKind = 'execution' | 'target' | 'stop_loss' | 'system' | 'signal'

export interface NotificationItem {
  id: string
  type: string
  title: string
  message: string
  timestamp: string | null
  symbol?: string
  raw_result?: string
  strategy?: string | null
  /** 서버가 자기 읽음 기준(`read_at`)으로 판정해 준 값. 없으면 **모른다**(조각 ⓜ-1ᵇ). */
  read?: boolean
}

export interface NotificationsResp {
  count: number
  days: number
  items: NotificationItem[]
  /** 저장된 알림(브리핑·마감 요약·이상 변동)을 못 읽었을 때 서버가 켠다. */
  partial?: boolean
  missing?: string
  /**
   * 「이 시각 이전은 읽음」 기준(조각 ⓜ-1). `null` 은 「아직 아무것도 안 읽었다」이고,
   * **키 자체가 없으면** 읽음을 모르는 구버전 서버다 — 둘을 섞지 않는다.
   */
  read_at?: string | null
}

const KINDS: NotificationKind[] = ['execution', 'target', 'stop_loss', 'system', 'signal']

/** 모르는 타입은 지어내지 않고 `system` 으로 받는다(폰과 같은 규칙). */
export function notificationKind(type: unknown): NotificationKind {
  const raw = String(type ?? '').trim().toLowerCase()
  return (KINDS as string[]).includes(raw) ? (raw as NotificationKind) : 'system'
}

export interface NotificationBadge {
  icon: string
  label: string
  /** 아이콘·제목에 쓰는 tailwind 색 클래스. */
  cls: string
}

/**
 * 종류별 아이콘·이름·색. 폰의 ICON/COLOR 테이블과 **같은 뜻**을 쓴다
 * (폰은 Ionicons + Colors, PC 는 이모지 + tailwind 라 표현만 다르다).
 */
const BADGE: Record<NotificationKind, NotificationBadge> = {
  execution: { icon: '🔁', label: '체결', cls: 'text-emerald-400' },
  target: { icon: '📈', label: '목표수익', cls: 'text-rose-400' },
  stop_loss: { icon: '📉', label: '손절·실패', cls: 'text-sky-400' },
  system: { icon: '📰', label: '브리핑·요약', cls: 'text-amber-300' },
  signal: { icon: '🔔', label: '이상 변동', cls: 'text-alpha-300' },
}

export function notificationBadge(type: unknown): NotificationBadge {
  return BADGE[notificationKind(type)]
}

/**
 * 종류 이름 한 낱말(체결·목표수익·손절·실패·브리핑·요약·이상 변동).
 * ★정본은 `BADGE` 하나다★ 화면 칩(`FILTERS`)도 폰(`notificationKindFilter`)도 이
 * 이름을 쓴다 — 사본을 하나 더 두면 한쪽만 고쳐지는 날 두 기기가 다른 말을 한다.
 */
export function notificationKindLabel(kind: NotificationKind): string {
  return BADGE[kind].label
}

/**
 * 상대 시각. `now` 를 받아 순수 함수로 둔다(테스트가 시계를 잡을 수 있어야 한다).
 * ★못 읽으면 빈 문자열★ 「방금 전」은 실제로 방금일 때만 하는 말이다.
 */
export function notificationTime(iso: string | null | undefined, now: number): string {
  if (!iso) return ''
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  const diff = (now - t) / 1000
  // 서버 시각이 미래로 오는 경우(시계 어긋남)에 「-3분 전」이라 적지 않는다.
  if (diff < 0) return new Date(t).toISOString().slice(0, 10)
  if (diff < 60) return '방금 전'
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`
  if (diff < 30 * 86400) return `${Math.floor(diff / 86400)}일 전`
  return new Date(t).toISOString().slice(0, 10)
}

/**
 * 서버가 「일부가 빠졌다」고 한 경우에만 낼 한 줄. 아니면 null.
 * 사유 문구는 서버 것을 그대로 쓰고, 서버가 사유를 안 주면 **빠졌다는 사실만** 적는다.
 */
export function notificationPartialNote(resp: NotificationsResp | null): string | null {
  if (!resp || !resp.partial) return null
  const missing = (resp.missing || '').trim()
  return missing || '일부 알림을 불러오지 못해 목록에서 빠져 있습니다.'
}

export type NotificationListKind = 'need-login' | 'loading' | 'error' | 'empty' | 'list'

export interface NotificationListView {
  kind: NotificationListKind
  note: string | null
}

/**
 * 목록 자리에 무엇을 그릴지. `supportListView` 와 같은 규칙을 쓴다 —
 * 한 번이라도 읽은 뒤의 실패는 목록을 지우지 않고 `notificationStaleNote` 가 따로 낸다
 * (읽어 둔 알림을 오류 화면으로 덮으면 고객이 이미 본 것까지 잃는다).
 *
 * ★단, 그 목록이 «지금 물은 질문» 의 답일 때만이다★ 기간을 바꾼 회에 실패했으면
 * 앞 목록은 다른 기간의 답이다 — `keepPrevious: false` 로 넘기면 여기서 사유를 낸다
 * (`notificationStaleDecision` 이 그 판정을 쥔다).
 */
export function notificationListView(input: {
  loggedIn: boolean
  loadedOnce: boolean
  loading: boolean
  error: string | null
  count: number
  days: number
  /**
   * 실패한 회에 앞 목록을 그대로 둘 수 있는가(`notificationStaleDecision().keep`).
   * 안 주면 `true` — 종전 동작 그대로다(같은 질문을 다시 물었다가 실패한 회).
   */
  keepPrevious?: boolean
  /**
   * 지금 켜 둔 종류 칩(`FILTERS`). `null`·안 줌 = 「전체」.
   * ★§178 — 걸러서 0건인 것을 「알림이 없다」로 말하지 않는다(조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³²)★
   */
  kind?: NotificationKind | null
  /**
   * **거르기 전** 손에 든 건수. 안 주면 `count` 와 같다(종전 호출부 그대로).
   * 이것이 0 이면 칩과 무관하게 정말로 0건이라 종전 문구가 맞다.
   */
  total?: number
  /**
   * 그 손에 든 목록이 **상한에 걸려 잘렸나**(`notificationCountScope().truncated`).
   * ★§178 — 100건만 받아 놓고 「최근 30일 동안 그 종류가 없다」고 말하지 않는다★
   * 안 주면 `false` — 종전 호출부는 종전 문구 그대로다.
   */
  truncated?: boolean
}): NotificationListView {
  if (!input.loggedIn) {
    return { kind: 'need-login', note: '로그인하면 장전 브리핑·마감 요약·이상 변동을 다시 볼 수 있습니다.' }
  }
  if (!input.loadedOnce || input.keepPrevious === false) {
    if (input.loading) return { kind: 'loading', note: '불러오는 중…' }
    if (input.error) return { kind: 'error', note: input.error }
  }
  if (input.count > 0) return { kind: 'list', note: null }
  if (input.loading) return { kind: 'loading', note: '불러오는 중…' }
  // ★없으면 없다고 한다★ 이상이 없던 날은 이상 변동 알림도 없다(신호를 만들지 않는다).
  // ★단, «내가 걸러서» 0건인 회에는 그 사실을 적는다(§178)★ 종류 칩을 켜 둔 것을
  //   잊은 고객이 「최근 30일 동안 온 알림이 없습니다」를 읽으면, 실제로 온 200건의
  //   체결·브리핑을 「안 왔다」로 읽는다 — 폰(`notificationKindEmptyNote`)이 이미
  //   지키는 규칙이고 PC 에만 없었다.
  const total = input.total ?? input.count
  if (input.kind && total > 0) {
    const label = notificationKindLabel(input.kind)
    // ★잘린 목록으로 «기간 전체» 를 말하지 않는다(조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³³)★ 상한에 걸린
    //   회에 화면이 쥔 것은 「최근 N건」이다 — 그 밖에 손절이 있어도 여기서는 못 센다.
    //   「최근 30일 동안 온 손절이 없다」고 적으면 30일을 다 본 것처럼 말하는 것이고,
    //   손절을 찾으러 온 고객은 [더 보기] 를 누르지 않고 화면을 닫는다.
    if (input.truncated) {
      return {
        kind: 'empty',
        // ★할 일은 여기서 새로 적지 않는다★ 바로 위 `notificationTruncatedNote` 가
        //   그 회에 맞는 할 일을 이미 낸다([더 보기] 가 있는 회와 이미 500 인 회가
        //   다르다) — 없는 버튼을 누르라고 말하지 않기 위해 사실만 적는다.
        note: `받아 온 ${total.toLocaleString()}건 안에는 「${label}」 알림이 없습니다`
          + ' — 그보다 더 있을 수 있습니다.',
      }
    }
    return {
      kind: 'empty',
      note: `최근 ${input.days}일 동안 온 「${label}」 알림이 없습니다.`,
    }
  }
  return { kind: 'empty', note: `최근 ${input.days}일 동안 온 알림이 없습니다.` }
}

/**
 * 「지금 값이 아니다」 꼬리. **폰 `auditSummaryState.AUDIT_STALE_TAIL` 과 한 글자도
 * 같다** — 같은 사고를 기기마다 다르게 설명하지 않는다.
 */
export const NOTIFICATION_STALE_TAIL = '아래는 마지막으로 불러온 목록입니다.'

/** 이미 읽어 둔 목록 위에 붙일 「지금 값이 아니다」 표시. 없으면 null. */
export function notificationStaleNote(input: {
  loadedOnce: boolean
  error: string | null
}): string | null {
  if (!input.loadedOnce || !input.error) return null
  return `${input.error} · ${NOTIFICATION_STALE_TAIL}`
}

/* ── 「앞 목록이 지금 물은 질문의 답인가」 (2026-09-26 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ⁿᵛ²⁾) ───
   ★왜 있나 — 폰 감사로그에는 있고 PC 알림함에만 0곳이었다(소스로 셌다 · 추측 0건)★
   `notificationStaleNote` 는 `loadedOnce && error` 만 보고 앞 목록을 남긴다. 그런데
   이 패널에는 **기간 고르개**(`최근 7/30/90일`)가 있고 그것을 바꾸면 `load` 가 다시
   나간다(`deps: [days, limit]`). 그 조회가 실패하면 `resp` 가 그대로 남아 —
   머리글은 **새 기간**(`최근 {days}일`)을, 목록은 **옛 기간의 알림**을 그렸다.
   즉 「최근 1일 · 120건」 아래에 30일치 브리핑이 서고, 꼬리는 「아래는 마지막으로
   불러온 목록입니다」라고만 적었다 — 어느 기간의 것인지는 한 글자도 안 밝혔다.
   폰 `auditSummaryState.auditStaleDecision` 이 이미 「기간·동작 칩을 바꾼 회의 실패는
   앞 목록을 버린다 — 「1일 · SELL」 칩 아래에 30일 BUY 기록을 세워 두면 그건 거짓이다」
   를 규칙으로 적어 두고 그대로 한다. PC 에만 그 문이 없었다.

   ★상한(limit)은 질문이 아니다★ [더 보기] 는 **같은 기간을 더** 달라는 것이라 앞
   목록도 그 기간의 답이다. 그 회의 실패에 목록을 버리면 «더 보려고» 누른 고객이
   보던 것까지 잃는다 — 그래서 질문 열쇠에 `limit` 을 넣지 않는다.
   ★종류 칩(`kind`)도 질문이 아니다★ PC 는 받아 둔 목록을 화면에서 거르므로
   (`filterNotifications`) 서버에 다시 묻지 않는다.                                */

/** 이 목록이 답하는 질문(기간). 이것이 바뀌면 앞 목록은 다른 질문의 답이다. */
export function notificationQueryKey(input: { days: number }): string {
  return `${input.days}`
}

export interface NotificationStaleDecision {
  /** 실패한 회에 앞 목록을 그대로 둘지. */
  keep: boolean
  /** 목록 위에 붙일 한 줄. 남기지 않는 회는 null(빈 상태가 사유를 말한다). */
  note: string | null
}

/** 조회가 실패한 회에 앞 목록을 남길지, 남기면 무슨 말을 붙일지. */
export function notificationStaleDecision(input: {
  /** 한 번이라도 성공해서 읽었는지. */
  loadedOnce: boolean
  /** 이번 조회의 사유. 실패하지 않았으면 null. */
  error: string | null
  /** 마지막으로 **성공한** 조회가 답한 질문. 한 번도 성공한 적이 없으면 null. */
  loadedQuery: string | null
  /** 이번에 실패한 조회가 물은 질문. */
  currentQuery: string
  /** 지금 손에 든 건수. 0 이면 남길 것이 없다. */
  loadedCount: number
}): NotificationStaleDecision {
  // 실패하지 않은 회는 판정할 것이 없다 — 손에 든 것이 곧 지금 값이다.
  if (!input.error) return { keep: true, note: null }
  const keep =
    input.loadedOnce &&
    input.loadedCount > 0 &&
    input.loadedQuery !== null &&
    input.loadedQuery === input.currentQuery
  if (!keep) return { keep: false, note: null }
  return { keep: true, note: notificationStaleNote({ loadedOnce: true, error: input.error }) }
}

/** 서버가 준 것만 센다 — 화면이 종류를 만들지 않는다. */
export function notificationKindCounts(items: NotificationItem[]): Record<NotificationKind, number> {
  const out: Record<NotificationKind, number> = {
    execution: 0, target: 0, stop_loss: 0, system: 0, signal: 0,
  }
  for (const it of items) out[notificationKind(it.type)] += 1
  return out
}

/** 「브리핑·요약만」처럼 한 종류로 좁혀 보기. `null` 이면 전부. */
export function filterNotifications(
  items: NotificationItem[],
  kind: NotificationKind | null,
): NotificationItem[] {
  if (!kind) return items
  return items.filter((it) => notificationKind(it.type) === kind)
}

/* ── 「받은 건수가 전부인가」 (2026-09-26 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹⁵⁾) ───────────────
   ★왜 있나 — 폰에는 있고 PC 에만 0곳이었다(소스로 셌다 · 추측 0건)★
   `GET /api/notifications` 는 `limit` 을 받아 `items = sorted(...)[:limit]` 로 자르고
   `count` 에 **자른 뒤 건수**를 담는다(`app/api/routes/notifications.py:245`·`:277`).
   서버는 「잘랐다」고 말해 주지 않는다 — 받은 건수가 요청 상한과 같으면 더 있을 수 있다.
   폰은 그 사실을 `notificationCounts.notificationCountsState` 로 밝히고 상한을
   100→300→500 으로 올릴 수 있게 해 두었는데, PC 알림함은 `limit: 100` 을 **박아 두고**
   그 판정을 한 줄도 하지 않았다. 그래서 알림이 100건을 넘긴 고객의 PC 화면은
   「최근 30일 · 100건」을 **계좌 사실로** 찍었고, 그보다 오래된 체결 알림은 PC 에서
   볼 방법이 아예 없었다(§178 — 잘린 것을 전부라고 말하지 않는다).

   ★판정도 문구도 새로 짜지 않는다★ 폰 `src/lib/notificationCounts.ts` 의 것을 그대로
   쓴다. `scripts/check_qty_text_parity.py` 가 두 사본을 묶어 갈라짐을 막는다 —
   같은 계정을 두 기기로 보는 고객이 다른 건수를 읽을 이유가 없다.                */

/** 라우트 상한은 500 (`notifications.py:245` `le=500`). 그 위로는 올리지 않는다. */
export const NOTIFICATION_LIMIT_STEPS = [100, 300, 500] as const

/** 지금 상한 다음 단계. 이미 최대(500)면 null. */
export function nextNotificationLimit(limit: number): number | null {
  for (const step of NOTIFICATION_LIMIT_STEPS) {
    if (step > limit) return step
  }
  return null
}

/** 상한에 걸렸을 때 적을 한 줄. 더 올릴 수 있는지에 따라 할 일이 갈린다. */
export function notificationTruncatedNote(limit: number, next: number | null): string {
  return next
    ? `최근 ${limit.toLocaleString()}건까지만 받았습니다 — 그보다 더 있을 수 있어 숫자에 +를 붙였습니다.`
    : `상한인 ${limit.toLocaleString()}건까지 받았습니다 — 그보다 더 있을 수 있으니 기간을 좁혀 보세요.`
}

export interface NotificationCountScope {
  /** 받은 건수가 요청 상한과 같다 — 더 있을 수 있다. */
  truncated: boolean
  /** 다음으로 올릴 수 있는 상한. 이미 최대면 null — 없는 버튼을 내밀지 않는다. */
  nextLimit: number | null
  /** 건수 뒤에 붙일 표식. 셈이 온전하면 빈 문자열. */
  suffix: string
  /** 상한에 걸렸을 때만 낼 한 줄. 아니면 null. */
  note: string | null
}

/**
 * 화면이 쥔 건수가 **전부인가**. 모르면 아무 말도 하지 않는다(§178).
 *
 * ★온전하지 않은 갈래는 둘이다★ 상한에 걸린 것(`truncated`)과 서버가 빠뜨렸다고
 * 고백한 것(`partial` — `notificationPartialNote` 가 문장을 낸다). 어느 쪽이든 이
 * 수가 «전부» 가 아니므로 같은 `+` 를 붙인다. 다만 [더 보기] 는 상한 쪽에만 뜻이
 * 있다 — 저장된 알림 조회가 터진 회는 상한을 올려도 그 알림이 안 채워진다.
 */
export function notificationCountScope(input: {
  /** 한 번이라도 성공해서 읽었는지. 못 읽은 화면에는 한 글자도 붙이지 않는다. */
  loadedOnce: boolean
  /** 서버에서 받아 손에 든 건수. */
  received: number | null | undefined
  /** 그 목록을 받을 때 서버에 요청한 상한. */
  limit: number | null | undefined
  /** 서버가 응답에 `partial: true` 를 실었나. */
  partial: boolean
}): NotificationCountScope {
  const partial = input.partial === true
  const received = typeof input.received === 'number' && Number.isFinite(input.received)
    ? input.received
    : null
  const limit = typeof input.limit === 'number' && Number.isFinite(input.limit) && input.limit > 0
    ? input.limit
    : null
  if (!input.loadedOnce || received === null || limit === null) {
    return { truncated: false, nextLimit: null, suffix: partial ? '+' : '', note: null }
  }
  const truncated = received >= limit
  const nextLimit = truncated ? nextNotificationLimit(limit) : null
  return {
    truncated,
    nextLimit,
    suffix: truncated || partial ? '+' : '',
    note: truncated ? notificationTruncatedNote(limit, nextLimit) : null,
  }
}
