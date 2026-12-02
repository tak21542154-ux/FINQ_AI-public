/**
 * webhookDeadBroker — **이미 만들어져 있는** 웹훅 카드가, 연결 계좌의 증권사가
 * 백엔드에 붙지 않아 «주문이 한 건도 안 나가는» 사실을 말하게 한다 (순수)
 *
 * ★왜 또 하나인가 — 직전 조각(`3fcdfedc6` · ᵈʳᵛ-ʷʰᵏᵈᵈⁱⁿˢᵗ)은 ⟪만드는 자리⟫ 하나만 닫았다★
 *  그 조각은 「🔗 새 웹훅 만들기」의 계좌 칸 아래에 ⛔ 를 펴고 [웹훅 만들기] 를 잠갔다.
 *  그런데 **그 게이트 이전에 만들어진 웹훅 행은 그대로 남아 있고**, 목록 카드는 그것을
 *  여느 웹훅과 똑같이 그렸다 — 형제 `deadInstanceNotice` 머리말이 2026-09-06 에 겪은 것과
 *  ★같은 꼴★ 이다(만드는 것만 막고 이미 있는 것은 초록으로 두는 것).
 *
 * ★2026-10-07 실측 — 카드가 0글자인 것을 세어 확인했다(추측 0건)★
 *  ⑴ 카드가 부르는 고지는 `webhookDeadInstance` **하나**다
 *    (`WebhookPanel.tsx:1310` · `webhookDeadInstanceShort`). 그런데 그것은
 *    ⟪계좌 **행이 지워졌다**⟫(`found === false`)는 ★다른 사실★ 이다 — 행이 **있고**
 *    어댑터가 없는 회에는 `found: true` → `'ok'` → ★`null` 이라 한 줄도 서지 않는다★.
 *  ⑵ `deadInstanceNotice` 를 부르는 자리는 이 파일 전체에서 **만들기 폼 한 곳**
 *    (`WebhookPanel.tsx:202`)뿐이다 — 카드 쪽 grep ★0건★ 이었다.
 *  ⑶ 그래서 카드는 「🏦 유안타증권 (12345678-01) · ⚡ 발화 N회 · 🕒 최근 발화 …」 와
 *    초록 「활성」 뱃지를 그대로 그렸다. ★발화는 성공으로 세어진다★ —
 *    `fire_webhook` 은 `register_scheduled_strategy` 를 부르고 그 함수는 broker 를
 *    **만들지 않으므로** 전략이 생기고 `fire_count` 가 ★오른다★. 주문이 0건인 자리는
 *    그 뒤 엔진이고(`broker is None` → 「증권사/거래소 연결이 없어 점검할 수 없습니다.」),
 *    그 사이를 고객이 읽을 자리가 ★0곳★ 이었다.
 *  ⑷ ★고칠 길은 삭제 후 재등록 하나다★ `PATCH /api/webhooks/{id}` 가 바꿀 수 있는 것은
 *    `is_active`·`passphrase`·`clear_passphrase` 셋뿐이고(`webhooks.py:342~367`)
 *    `instance_id` 를 옮기는 줄은 ★0개★ 다.
 *
 * ★판정을 두 벌로 만들지 않는다★ "붙을 수 있는가" 는 `brokerSupport` → `deadInstanceNotice`
 *  한 벌이고, 이 파일은 그 문장을 **웹훅 카드의 말투로 감싸기만** 한다. 백엔드에 어댑터가
 *  생겨 그 목록에서 빠지면 이 줄도 같이 사라진다. 새 낱말을 짓지 않는다.
 *
 * ★두 줄이 같은 회에 서지 않는다★ 이쪽은 계좌를 **찾은** 회(`inst` 가 있다)만 말하고,
 *  `webhookDeadInstance` 는 **못 찾은** 회만 말한다 — 서로 배타적이다(테스트가 못박는다).
 *
 * ★모르는 broker_type 은 침묵이다(§178)★ `deadInstanceNotice` 가 `null` 이면 이 파일도
 *  `null` 이라 ★종전과 0픽셀 같다★.
 */

import { brokerLabel, deadInstanceNotice, DEAD_INSTANCE_MARK } from './deadInstanceNotice'

export { DEAD_INSTANCE_MARK }

/** 웹훅 카드가 그리는 연결 계좌 — 스토어에서 찾은 것. 못 찾았으면 `null`. */
export interface WebhookDeadBrokerInst {
  brokerType?: string | null
  brokerName?: string | null
}

/**
 * 카드에 세우는 한 줄. 붙는 증권사·모르는 id·계좌를 못 찾은 회에는 `null` 이라
 * 줄 자체가 서지 않는다.
 *
 * ★「발화 횟수만 오릅니다」는 추측이 아니다★ 위 머리말 ⑶ 의 실측 그대로다 —
 * 발화는 성공으로 세어지고 주문만 0건이다.
 */
export function webhookDeadBrokerShort(
  inst: WebhookDeadBrokerInst | null | undefined,
): string | null {
  if (!inst) return null
  if (!deadInstanceNotice(inst)) return null
  const who = brokerLabel(inst)
  const head = who ? `${who} 계좌로는` : '이 계좌의 증권사로는'
  return (
    `${head} 주문이 나가지 않습니다 — 신호가 와도 위 「⚡ 발화」 횟수만 오릅니다. `
    + '이 웹훅을 삭제하고 주문이 나가는 계좌로 다시 만드세요'
  )
}

/**
 * 위 줄의 `title`(hover) — 같은 사실을 조금 더 길게. 앞은 ★다른 화면과 같은 한 벌★
 * (`deadInstanceNotice.text`)이고, 뒤 한 줄만 ★웹훅 카드에 실재하는 손잡이★ 를
 * 가리킨다(조각 ᵈʳᵛ-ⁿ 규약 — 이 카드에 있는 것은 [삭제] 와 활성 토글뿐이다).
 */
export function webhookDeadBrokerNote(
  inst: WebhookDeadBrokerInst | null | undefined,
): string | null {
  if (!inst) return null
  const dead = deadInstanceNotice(inst)
  if (!dead) return null
  return (
    `${dead.text} `
    + '이 웹훅은 그대로 발화하고 발화 횟수도 오르지만, 그 신호로 만들어진 전략은 '
    + '증권사가 붙지 않아 주문을 한 건도 내지 않습니다. '
    + '연결 계좌는 만든 뒤에 바꿀 수 없으니(웹훅에서 고칠 수 있는 것은 활성/비활성과 '
    + 'passphrase 뿐입니다), 이 웹훅을 삭제하고 주문이 나가는 계좌로 다시 만드세요.'
  )
}
