import { describe, it, expect } from 'vitest'
import { cleanPauseNote } from './pauseNoteText'

/**
 * 실제 백엔드가 심는 글자 그대로 쓴다 — 지어낸 문자열로 시험하지 않는다.
 *   · `scheduled_strategy_engine.py:1790`
 *   · `trade_telegram_notifier.py:728`
 */
const INSTANCE_STOP_NOTE =
  '\n[paused_from=running] [instance_stop] 사용자 요청 (2026-09-24T04:41:22+00:00)' +
  ' — 인스턴스 정지와 함께 자동 일시정지됨. 재개는 수동.'
const EMERGENCY_STOP_NOTE =
  '\n[paused_from=entered] [emergency_stop] 사용자 긴급정지 — 긴급정지로 자동 일시정지됨. 재개는 수동.'

describe('cleanPauseNote — 내부 표식이 고객 화면에 새지 않는다', () => {
  it('계좌 [중지] 로 함께 멈춘 회 — `[instance_stop]` 이 사라진다', () => {
    const out = cleanPauseNote(INSTANCE_STOP_NOTE)
    expect(out).not.toContain('[instance_stop]')
    expect(out).not.toContain('[paused_from=')
    // 괄호 안 UTC 는 KST 로 되돌려 적는다 — 아래 별도 describe 가 그 규칙을 못 박는다.
    expect(out).toBe(
      '사용자 요청 (09/24 13:41 KST) — 인스턴스 정지와 함께 자동 일시정지됨. 재개는 수동.',
    )
  })

  it('긴급정지 회 — `[emergency_stop]` 이 사라진다', () => {
    const out = cleanPauseNote(EMERGENCY_STOP_NOTE)
    expect(out).not.toContain('[emergency_stop]')
    expect(out).toBe('사용자 긴급정지 — 긴급정지로 자동 일시정지됨. 재개는 수동.')
  })

  it('고객이 읽을 사유는 한 글자도 안 지운다', () => {
    expect(cleanPauseNote('[paused_from=entered] [instance_stop] 장 마감')).toBe('장 마감')
  })

  // ── 종전 규칙은 한 글자도 안 바뀐다 ───────────────────────────────────────
  it('서킷브레이커 줄은 종전대로 통째로 사라진다(가공 안 된 UTC 시각이 박혀 있다)', () => {
    expect(
      cleanPauseNote('[paused_from=entered] [circuit_breaker] 3회 실패 (2026-09-11T06:42:11+00:00)'),
    ).toBe('')
  })

  it('서킷브레이커 줄은 표식 줄이어도 남는 말이 없으면 빈 문자열이다', () => {
    expect(cleanPauseNote('앞줄\n[circuit_breaker] 3회 실패 (utc)\n뒷줄')).toBe('')
  })

  it('표식만 있던 note 는 빈 문자열 — 부르는 자리가 아무 줄도 안 그린다', () => {
    expect(cleanPauseNote('[paused_from=pending_entry]')).toBe('')
    expect(cleanPauseNote('[instance_stop]')).toBe('')
  })

  it('없는 값에 말을 지어내지 않는다', () => {
    expect(cleanPauseNote(undefined)).toBe('')
    expect(cleanPauseNote(null)).toBe('')
    expect(cleanPauseNote('')).toBe('')
  })

  it('정지 기록 줄이 하나도 없으면 빈 문자열 — note 를 사유로 삼지 않는다', () => {
    expect(cleanPauseNote('[메모] 내일 다시 본다')).toBe('')
  })
})

/**
 * ★`note` 는 지워지지 않고 쌓이는 칸이다★ (2026-09-25 · 백엔드 소스로 셌다)
 *
 *   · 정지할 때마다 줄이 덧붙는다 — `scheduled_strategy_engine.py:1507`·`:1790` ·
 *     `trade_telegram_notifier.py:728`.
 *   · 재개할 때 걷는 `clear_pause_markers:1824` 는 `[circuit_breaker]`·`[instance_stop]`
 *     줄만 지우고 **`[emergency_stop]` 줄은 안 지운다.**
 *   · 웹훅 전략은 `[webhook#N] 오픈 트리거 발화` 가 영속으로 박혀 있다(`webhooks.py:347`).
 *
 * 그래서 통째로 읽으면 이미 끝난 옛 정지 사유와 내부 표식이 지금 사유인 척 섞였다(§178).
 */
describe('cleanPauseNote — 쌓인 note 에서 «지금» 정지 사유 한 줄만 읽는다', () => {
  it('긴급정지를 겪고 재개한 뒤 계좌 [중지] 로 멈춘 회 — 옛 긴급정지 줄이 안 섞인다', () => {
    const note =
      '사용자 긴급정지 — 긴급정지로 자동 일시정지됨. 재개는 수동.' +
      '\n[paused_from=entered] [instance_stop] 사용자 요청 (2026-09-24T04:41:22+00:00)' +
      ' — 인스턴스 정지와 함께 자동 일시정지됨. 재개는 수동.'
    expect(cleanPauseNote(note)).toBe(
      '사용자 요청 (09/24 13:41 KST) — 인스턴스 정지와 함께 자동 일시정지됨. 재개는 수동.',
    )
  })

  it('웹훅으로 만든 전략 — `[webhook#N]` 표식이 사유 칸에 안 샌다', () => {
    const note =
      '[webhook#12] 오픈 트리거 발화' +
      '\n[paused_from=pending_entry] [emergency_stop] 사용자 긴급정지' +
      ' — 긴급정지로 자동 일시정지됨. 재개는 수동.'
    const out = cleanPauseNote(note)
    expect(out).not.toContain('[webhook#12]')
    expect(out).not.toContain('오픈 트리거 발화')
    expect(out).toBe('사용자 긴급정지 — 긴급정지로 자동 일시정지됨. 재개는 수동.')
  })

  it('웹훅 전략을 고객이 손수 멈춘 회 — 표식도 옛 말도 안 그린다(§178)', () => {
    // `/pause` 라우트는 마커만 기존 note **끝줄에** 덧붙인다(`scheduled_strategy.py:1455`).
    expect(cleanPauseNote('[webhook#12] 오픈 트리거 발화 [paused_from=entered]')).toBe('')
  })

  it('고객이 손수 멈춘 회는 제 메모를 «정지 사유» 라고 부르지 않는다 — 폰과 같은 판정', () => {
    expect(cleanPauseNote('실적발표 대기 [paused_from=entered]')).toBe('')
  })

  it('정지 기록 줄이 여럿이면 «마지막» 것만 읽는다', () => {
    const note =
      '[paused_from=entered] [instance_stop] 첫 번째 정지' +
      '\n[paused_from=entered] [instance_stop] 두 번째 정지'
    expect(cleanPauseNote(note)).toBe('두 번째 정지')
  })
})

/**
 * ★정지 사유에 박힌 «가공 안 된 UTC 시각»★
 *
 * 엔진이 `[instance_stop]` 줄에 `datetime.now(timezone.utc).isoformat()` 을 그대로
 * 넣는다. 표식만 걷고 찍으면 한국 고객은 그 시각을 제 시각으로 읽어 **아홉 시간
 * 어긋난 시각**을 사실로 믿는다(§178). 아래 문자열은 백엔드가 실제로 쓰는 꼴이다.
 */
describe('cleanPauseNote — 괄호 안 UTC 시각을 KST 로 되돌린다', () => {
  const INSTANCE_STOP =
    '\n[paused_from=entered] [instance_stop] 사용자 요청 (2026-09-24T04:41:22+00:00)'
    + ' — 인스턴스 정지와 함께 자동 일시정지됨. 재개는 수동.'

  it('UTC 04:41 은 KST 13:41 로 찍힌다 — 아홉 시간 어긋나지 않는다', () => {
    const out = cleanPauseNote(INSTANCE_STOP)
    expect(out).toContain('(09/24 13:41 KST)')
    expect(out).not.toContain('2026-09-24T04:41:22+00:00')
    expect(out).not.toContain('04:41')
  })

  it('둘레의 말은 한 글자도 안 바뀐다', () => {
    expect(cleanPauseNote(INSTANCE_STOP))
      .toBe('사용자 요청 (09/24 13:41 KST) — 인스턴스 정지와 함께 자동 일시정지됨. 재개는 수동.')
  })

  it('날짜가 바뀌는 회도 맞다 — UTC 16:00 은 이튿날 01:00 KST 다', () => {
    expect(cleanPauseNote('[instance_stop] 사용자 요청 (2026-09-24T16:00:00+00:00)'))
      .toBe('사용자 요청 (09/25 01:00 KST)')
  })

  it('마이크로초가 붙은 꼴도 읽는다(파이썬 isoformat 기본값)', () => {
    expect(cleanPauseNote('[instance_stop] 사용자 요청 (2026-09-24T04:41:22.123456+00:00)'))
      .toBe('사용자 요청 (09/24 13:41 KST)')
  })

  it('고객이 손으로 적은 괄호는 건드리지 않는다', () => {
    // 서버가 자동으로 멈추며 적은 줄이라야 사유 칸에 선다 — 그 줄 안의 손글씨 괄호는 그대로 둔다.
    expect(cleanPauseNote('[paused_from=entered] [instance_stop] 실적발표 대기 (다음 주 월요일)'))
      .toBe('실적발표 대기 (다음 주 월요일)')
    expect(cleanPauseNote('[paused_from=entered] [instance_stop] 메모 (2026-09-24)'))
      .toBe('메모 (2026-09-24)')
  })

  it('시간대가 안 붙은 괄호는 손대지 않는다 — 어느 시각인지 모른다(§178)', () => {
    expect(cleanPauseNote('[instance_stop] 사용자 요청 (2026-09-24T04:41:22)'))
      .toBe('사용자 요청 (2026-09-24T04:41:22)')
  })

  it('서킷브레이커 줄은 종전대로 줄째 사라진다 — 시각도 같이 간다', () => {
    expect(cleanPauseNote(
      '\n[paused_from=entered] [circuit_breaker] 주문 연속 3회 최종실패 (2026-09-24T04:41:22+00:00)',
    )).toBe('')
  })
})
