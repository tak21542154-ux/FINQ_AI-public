/**
 * pauseNoteText — 서버 `note` 에서 **내부 표식**을 걷어내고 고객이 읽을 말만 남긴다 (순수)
 *
 * ★고치는 것(2026-09-25 · 소스로 셌다 · 추측 0건)★ 이 함수는 `note` 를 **통째로**
 * 읽어 「일시정지 사유」 칸에 부어 왔다. 그런데 `note` 는 **지워지지 않고 쌓이는 칸**이다 ::
 *   · 정지할 때마다 백엔드가 줄을 덧붙인다(`scheduled_strategy_engine.py:1507`·`:1790` ·
 *     긴급정지 `trade_telegram_notifier.py:728` — 셋 다 앞에 개행을 붙여 이어 쓴다).
 *   · 재개할 때 걷는 정규식(`scheduled_strategy_engine.clear_pause_markers:1824`)은
 *     `[circuit_breaker]`·`[instance_stop]` 줄만 지우고 **`[emergency_stop]` 줄은
 *     안 지운다**(소스로 셌다) — 한 번 긴급정지를 겪은 전략은 그 줄을 영영 달고 다닌다.
 *   · 웹훅으로 만든 전략은 `[webhook#N] 오픈 트리거 발화` 가 **영속으로** 첫 줄에 박혀
 *     있다(`webhooks.py:54`·`:347` — 동시 활성 상한을 그 글자로 센다).
 * 그래서 계좌를 [중지] 한 고객의 「일시정지 사유」 칸이 이렇게 섰다 ::
 *
 *     [webhook#12] 오픈 트리거 발화
 *     사용자 긴급정지 — 긴급정지로 자동 일시정지됨. 재개는 수동.   ← 이미 재개한 옛 정지
 *     사용자 요청 (09/25 13:41 KST) — 인스턴스 정지와 함께 자동 일시정지됨. 재개는 수동.
 *
 * 즉 ⑴ 내부 표식이 새고 ⑵ **이미 끝난 옛 정지 사유가 지금 사유인 척 섞였다**(§178).
 *
 * ★폰은 이미 옳았다★ `alpha-mobile/src/lib/scheduledPausedView.lastPauseLine` 이
 * **마지막 정지 기록 줄 하나**만 읽고, 자동 표식이 없는 회(= 고객이 손수 [일시정지] 를
 * 누른 회 · `/pause` 라우트는 `[paused_from=X]` 마커만 덧붙인다 —
 * `scheduled_strategy.py:1455`)에는 사유를 **비워 둔다**. 그 줄에 남는 글자는 서버가
 * 적은 사유가 아니라 전략이 원래 달고 있던 note 이기 때문이다.
 * 「한쪽이 이미 고친 자국」 부류라 규칙을 새로 짓지 않고 그대로 옮긴다.
 *
 * ★앞 회차가 고친 것(2026-09-24 · 그대로 둔다)★ PC 는 이 규칙을 화면 파일 안에
 * `cleanPauseNote` 로 **두 벌** 들고 있었고(`ScheduledStrategyPanel.tsx:105` ·
 * `StrategyRunList.tsx:84`), 두 벌 다 **표식 둘을 안 걷었다** —
 * `[instance_stop]` · `[emergency_stop]`. 그래서 고객이 계좌를 [중지] 하면
 * 그 계좌의 전략 카드에 정지 사유가 이렇게 떴다:
 *
 *     [instance_stop] 사용자 요청 (2026-09-24T04:41:22+00:00) — 인스턴스 정지와 함께 …
 *
 * 그 표식을 쓰는 곳은 백엔드 두 자리다(`git grep` 으로 셌다) ::
 *   · `scheduled_strategy_engine.py:1790` — 계좌 [중지]/[일시정지] 로 함께 멈출 때
 *     `"\n[paused_from=" + prev + "] [instance_stop] " + reason + …`
 *   · `trade_telegram_notifier.py:728` — 「다 멈춰」(긴급정지)
 *     `"\n[paused_from=" + prev + "] [emergency_stop] " + reason + …`
 * 즉 **고객이 실제로 누르는 두 갈래가 그대로 화면에 샜다.**
 *
 * ★폰은 이미 걷고 있었다★ `alpha-mobile/src/lib/scheduledPausedView.cleanPauseLine`
 * 이 네 표식을 다 지운다 — 「한쪽이 이미 고친 자국」 부류다. 규칙을 새로 짓지 않고
 * **그 네 줄을 글자 그대로** 옮긴다(두 벌이 어긋나면 PC 와 폰이 다른 말을 한다).
 *
 * ★서킷브레이커 줄은 «통째로» 걷어낸다 — 종전 PC 규칙 그대로다★ 엔진이 남기는 그
 * 줄에는 정지 시각이 가공되지 않은 UTC 로 박혀 있어, 마커만 지우고 찍으면 한국
 * 고객이 아홉 시간 어긋난 시각을 사실로 믿는다(§178). 사유·시각은 서버 필드
 * (`last_fail_reason`·`last_fail_at`)를 읽는 자리가 따로 KST 로 적는다.
 *
 * ★없는 말을 채우지 않는다(§178)★ 표식만 있던 note 는 빈 문자열이 되고, 부르는
 * 자리는 그때 아무 줄도 안 그린다(종전 그대로 — `pauseReason && <div>…`).
 */

import { scheduledFailAtLabel } from './scheduledFailAt'

/**
 * 괄호 안에 **가공되지 않은 UTC 시각**이 박힌 자리 — 엔진이 `[instance_stop]` 줄에
 * 넣는다(`scheduled_strategy_engine.py` `datetime.now(timezone.utc).isoformat()`).
 * 표식을 걷고 나면 고객에게는 이 문장만 남았다 ::
 *
 *     사용자 요청 (2026-09-24T04:41:22+00:00) — 인스턴스 정지와 함께 …
 *
 * 한국 고객은 그 04:41 을 제 시각으로 읽어 **아홉 시간 어긋난 시각**을 사실로
 * 믿는다. 서킷브레이커 줄은 같은 이유로 줄째 지워서 피했는데, 이 줄은 안 지운다.
 *
 * offset 이 붙은 꼴만 고른다 — 그것이 기계가 쓴 자국이다. 고객이 손으로 적은
 * 메모 안의 괄호는 건드리지 않는다.
 */
const UTC_IN_PARENS = /\((\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2}))\)/g

/**
 * 그 괄호를 **KST** 로 되돌려 적는다.
 *
 * ★새 어휘를 짓지 않는다★ 시각 꼴은 `scheduledFailAtLabel`(`09/24 13:41 KST`)
 * 한 벌을 그대로 부른다 — 바로 아래 「📌 마지막 실패 사유」 줄이 이미 쓰는 꼴이라,
 * 한 카드 안에서 두 시각이 다른 모양으로 찍히지 않는다.
 *
 * ★못 읽으면 손대지 않는다(§178)★ 라벨이 빈 문자열이면 원문을 그대로 둔다.
 * 지어낸 시각보다는 가공 안 된 시각이 낫다.
 */
function localizeUtcParens(text: string): string {
  return text.replace(UTC_IN_PARENS, (whole, iso: string) => {
    const label = scheduledFailAtLabel(iso)
    return label ? `(${label})` : whole
  })
}

/** 화면에서 감추는 내부 표식 — 백엔드가 `note` 에 심는 것만 적는다. */
export const PAUSE_NOTE_MARKERS: readonly string[] = [
  '[circuit_breaker]',
  '[paused_from=…]',
  '[instance_stop]',
  '[emergency_stop]',
] as const

/** 서버가 **자동으로** 멈추며 사유를 적는 자리 — 이 셋이 곧 「사유가 있다」의 잣대다. */
const AUTO_PAUSE_MARKERS = ['[instance_stop]', '[emergency_stop]', '[circuit_breaker]'] as const

/**
 * 이 줄이 «정지 기록» 줄인가.
 *
 * ★`paused_from` 하나로 좁히지 않는다★ 지금 백엔드 세 자리는 늘 짝으로 적지만
 * (`:1507`·`:1790`·`notifier:728`), 한쪽만 온 회에 사유를 통째로 잃는 것보다 그 줄을
 * 읽는 쪽이 낫다. 폰(`scheduledPausedView.lastPauseLine`)과 갈리는 유일한 칸이고,
 * 갈려도 고객이 읽는 글자는 같다 — 자동 표식이 붙은 줄은 양쪽 다 고른다.
 */
function isPauseLine(line: string): boolean {
  if (/\[paused_from=\w+\]/.test(line)) return true
  return AUTO_PAUSE_MARKERS.some((m) => line.includes(m))
}

/**
 * `note` 에서 **마지막** 정지 기록 한 줄만 고른다.
 *
 * note 는 정지할 때마다 덧붙고 재개해도 다 안 걷힌다(파일 머리말). 통째로 보여 주면
 * 이미 끝난 지난 정지 사유가 지금 사유인 척 섞인다.
 */
function lastPauseLine(note?: string | null): string {
  const lines = String(note || '').split('\n')
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (isPauseLine(lines[i])) return lines[i]
  }
  return ''
}

/** 고른 줄에서 표식을 걷어낸 사람 말. 표식만 있던 줄이면 빈 문자열. */
function stripMarkers(line: string): string {
  const stripped = line
    .replace(/\[circuit_breaker\][^\n]*/g, '')
    .replace(/\[paused_from=\w+\]/g, '')
    .replace(/\[instance_stop\]/g, '')
    .replace(/\[emergency_stop\]/g, '')
  return localizeUtcParens(stripped).trim()
}

/**
 * 정지 사유 `note` → 고객이 읽을 한 덩어리. 서버가 적은 사유가 없으면 빈 문자열.
 *
 * ★고객이 손수 멈춘 회는 아무 말도 안 한다(§178)★ `/pause` 라우트는
 * `[paused_from=X]` **마커만** 기존 note 끝에 덧붙인다(`scheduled_strategy.py:1455`).
 * 그 줄에 남는 글자는 서버가 적은 사유가 아니라 전략이 원래 달고 있던 note —
 * 고객 메모이거나 `[webhook#12] 오픈 트리거 발화` 같은 내부 표식이다. 그것을
 * 「정지 사유」 자리에 그리면 없는 사실을 만드는 것이다. 폰과 같은 판정이다.
 */
export function cleanPauseNote(note?: string | null): string {
  const line = lastPauseLine(note)
  if (!line) return ''
  if (!AUTO_PAUSE_MARKERS.some((m) => line.includes(m))) return ''
  return stripMarkers(line)
}
