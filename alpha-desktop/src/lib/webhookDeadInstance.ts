/**
 * 웹훅 카드의 **🏦 칸**이 «연결해 둔 계좌가 사라진 웹훅» 을 어떻게 말할지 정한다
 * (조각 ᵈʳᵛ-ʷʰᵏᵈᵉᵃᵈⁱⁿˢᵗ).
 *
 * ★고치기 전에 있던 것★ `WebhookPanel.instanceLabel` 은 스토어에서 그 계좌를 못 찾으면
 *  ``인스턴스 #${backendInstanceId}`` 를 돌려줬다 — 즉 ⑴ **DB 행 번호**가 고객 화면에 그대로
 *  찍히고, ⑵ 그 숫자가 «이 웹훅은 영영 발화하지 못한다» 는 뜻이라는 말은 0글자였다.
 *
 * ★왜 영영 못 하는가 — 전부 소스다(추측 0건 · 2026-10-02)★
 *  ⑴ 계좌 삭제는 웹훅을 **보지 않는다** — `instances.py:delete_instance` 는 `db.delete(inst)`
 *    뒤 `forget_instance` 까지 가는 동안 `WebhookTrigger` 가 ★0건★ 이다. 그래서 웹훅 행은
 *    없어진 `instance_id` 를 그대로 들고 남는다(FK 제약·cascade 0건).
 *  ⑵ 그 웹훅의 발화는 **매번** 거절된다 — `webhooks.py:fire_webhook` 은 저장 설정으로
 *    `register_scheduled_strategy` 를 부르고, 그 함수는 `TradingInstance.id == body.instance_id`
 *    + `user_id == user.id` 로 찾아 없으면 404 를 던진다
 *    (`scheduled_strategy.py:1085~1090`). 404 는 발화 경로의 `except HTTPException` 이
 *    받아 409 「저장된 설정으로 전략을 생성할 수 없습니다 — 웹훅을 확인하세요.」 로 바뀐다.
 *  ⑶ ★그런데 카드는 멀쩡해 보인다★ `fire_count`·`last_fired_at` 은 **성공 발화에서만**
 *    갱신된다(`w.fire_count = (w.fire_count or 0) + 1` 은 생성 성공 뒤에 있다). 그래서
 *    「⚡ 발화 0회 · 🕒 최근 발화 -」 로 **얼어** 있고 뱃지는 초록 「활성」 이다 —
 *    트레이딩뷰 얼럿이 전부 버려지는 중인데 읽을 자리가 ★0곳★ 이었다.
 *  ⑷ 고칠 길은 **삭제 후 재등록** 하나다 — 이 패널의 카드에는 ‹수정›이 0개이고,
 *    백엔드도 `PATCH /api/webhooks/{id}` 가 `is_active` 한 줄뿐이라 `instance_id` 를
 *    옮길 길이 없다.
 *
 * ★겁주지 않는다 — 못 찾은 것과 사라진 것은 다르다(§178)★
 *  스토어의 `instances` 는 앱을 켤 때마다 `[]` 에서 시작하고 `backendId` 를 채우는 곳은
 *  `useInstanceHydrate`(`/api/instances`) **하나뿐**이다(`webhookInstancePicker.ts` 머리주석과
 *  같은 사실). 그러니 «목록에 없다» 만으로 «삭제됐다» 고 말하면 조회가 도착하기 전·조회가
 *  실패한 회에 멀쩡한 웹훅 전부에 빨간 줄이 선다. 그래서 ★목록을 믿을 수 있는 회에만★
 *  말한다 ::
 *   · `loaded` 가 아니다            → `unknown` (0글자 · 종전 글자 그대로)
 *   · `backendId` 를 가진 계좌가 0개 → `unknown` (하이드레이트 전인지 정말 0개인지 가를 수
 *     없다 — 가르지 못하면 말하지 않는다)
 *   · 위 둘을 지나 **못 찾았다**      → `gone`
 *  찾았으면 `ok` 이고 ★0픽셀도 안 바뀐다★.
 */

export type WebhookDeadInstanceKind =
  /** 연결 계좌를 찾았다 — 종전 그대로. */
  | 'ok'
  /** 목록을 믿을 수 없다(미조회·하이드레이트 전) — 아무 말도 하지 않는다. */
  | 'unknown'
  /** 목록을 믿을 수 있는데 없다 — 이 웹훅은 발화해도 전략이 만들어지지 않는다. */
  | 'gone'

export interface WebhookDeadInstanceInput {
  /** 스토어에서 `backendId === w.instance_id` 인 계좌를 찾았는가. */
  found: boolean
  /** 인스턴스 목록을 한 번이라도 받아 봤는가(`useAppStore.instancesLoaded`). */
  loaded?: boolean
  /** 스토어에 들어 있는 계좌 중 `backendId` 가 채워진 수. */
  linkedCount?: number
}

function toCount(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0
  return v > 0 ? Math.floor(v) : 0
}

export function webhookDeadInstanceKind(input: WebhookDeadInstanceInput): WebhookDeadInstanceKind {
  if (input?.found) return 'ok'
  if (!input?.loaded) return 'unknown'
  if (toCount(input?.linkedCount) === 0) return 'unknown'
  return 'gone'
}

/**
 * 🏦 칸에 찍을 글자. `gone` 이 아니면 `null` — 부르는 쪽이 종전 글자를 그대로 쓴다.
 * ★DB 행 번호(`인스턴스 #12`)를 고객에게 보여주지 않는다★
 */
export function webhookDeadInstanceLabel(input: WebhookDeadInstanceInput): string | null {
  if (webhookDeadInstanceKind(input) !== 'gone') return null
  return '연결 계좌 없음 (삭제됨)'
}

/** 카드에 세우는 한 줄. `gone` 이 아니면 `null` 이라 줄 자체가 서지 않는다. */
export function webhookDeadInstanceShort(input: WebhookDeadInstanceInput): string | null {
  if (webhookDeadInstanceKind(input) !== 'gone') return null
  return '연결해 둔 계좌가 삭제돼 신호가 와도 전략이 만들어지지 않습니다 — 이 웹훅을 삭제하고 다시 만드세요'
}

/** 위 줄의 `title`(hover) — 같은 사실을 조금 더 길게. `gone` 이 아니면 `null`. */
export function webhookDeadInstanceNote(input: WebhookDeadInstanceInput): string | null {
  if (webhookDeadInstanceKind(input) !== 'gone') return null
  return (
    '이 웹훅에 연결해 둔 계좌가 목록에 없습니다(삭제된 계좌입니다). '
    + '계좌를 지워도 웹훅은 남지만, 발화하면 전략을 만들 계좌가 없어 매번 거절됩니다. '
    + '거절된 회에는 발화 횟수도 최근 발화 시각도 늘지 않아 목록만 보면 멀쩡해 보입니다. '
    + '연결 계좌는 만든 뒤에 바꿀 수 없으니, 이 웹훅을 삭제하고 쓰려는 계좌로 다시 만드세요.'
  )
}
