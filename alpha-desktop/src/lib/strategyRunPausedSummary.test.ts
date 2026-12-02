import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { strategyRunPausedSummary, strategyRunSplitSummary, splitTrancheProgressText, splitTrancheRunning, checkNoteWhileWatching, buyHaltedBadgeText, buyHaltedHintText, buyHaltedLineText, buyHaltToggleLabel, buyResumeDoneText, BUY_HALTED_BADGE, BUY_HALTED_HINT, BUY_HALTED_LINE, BUY_HALTED_PAUSED_HINT, BUY_RESUME_BUTTON_LABEL, BUY_RESUME_DONE_TEXT, BUY_RESUME_PAUSED_LABEL, BUY_RESUME_PAUSED_DONE_TEXT, pausedFrom, pausedResumeTo, type PausedSummaryRow,
  scheduledGroup,
} from './strategyRunPausedSummary'

// 앱 공용 `scheduledCurrency` 대신 테스트용 최소 판정(국내=KRW, 그 밖=USD).
const cur = (a?: string) => (a === 'us_stock' || a === 'crypto' ? 'USD' : 'KRW')

const row = (o: Partial<PausedSummaryRow>): PausedSummaryRow => ({
  status: 'paused',
  entry_size_type: 'amount',
  entry_size_value: 0,
  asset_class: 'kr_stock',
  ...o,
})

describe('pausedFrom — 서버 마커에서만 읽는다', () => {
  it('첫 마커를 읽는다(재개 라우트가 보는 자리와 같다)', () => {
    expect(pausedFrom('[paused_from=entered] [instance_stop] 어쩌고')).toBe('entered')
    expect(pausedFrom('메모 [paused_from=pending_entry]')).toBe('pending_entry')
  })
  it('마커가 없으면 null — 감시로도 보유로도 세지 않는다', () => {
    expect(pausedFrom('그냥 메모')).toBeNull()
    expect(pausedFrom('')).toBeNull()
    expect(pausedFrom(null)).toBeNull()
    expect(pausedFrom(undefined)).toBeNull()
  })
  it('모르는 값이면 아는 척하지 않는다', () => {
    expect(pausedFrom('[paused_from=whatever]')).toBeNull()
  })
})

describe('strategyRunPausedSummary', () => {
  it('일시정지가 없으면 아무 말도 하지 않는다', () => {
    const v = strategyRunPausedSummary(
      [row({ status: 'entered' }), row({ status: 'pending_entry' })],
      cur,
    )
    expect(v.count).toBe(0)
    expect(v.headline).toBe('')
    expect(v.heldLine).toBeNull()
    expect(v.heldAmountLine).toBeNull()
  })

  it('빈 목록·null 도 조용하다', () => {
    expect(strategyRunPausedSummary([], cur).count).toBe(0)
    expect(strategyRunPausedSummary(null, cur).count).toBe(0)
    expect(strategyRunPausedSummary(undefined, cur).count).toBe(0)
  })

  it('★보유 중이던 전략은 청산되지 않았다고 말한다★', () => {
    const v = strategyRunPausedSummary(
      [row({ note: '[paused_from=entered] [instance_stop] 인스턴스 정지', entry_size_value: 1_000_000 })],
      cur,
    )
    expect(v.count).toBe(1)
    expect(v.heldCount).toBe(1)
    expect(v.headline).toContain('일시정지 1개')
    expect(v.headline).toContain('집계에 들어 있지 않습니다')
    expect(v.heldLine).toContain('보유 중이던')
    expect(v.heldLine).toContain('청산이 아니라서')
    expect(v.heldAmountLine).toBe('보유 중이던 전략의 등록 금액 100.0만원')
  })

  it('감시 중이던 전략에는 보유·금액을 적지 않는다', () => {
    const v = strategyRunPausedSummary(
      [row({ note: '[paused_from=pending_entry] 사용자 일시정지', entry_size_value: 500_000 })],
      cur,
    )
    expect(v.watchCount).toBe(1)
    expect(v.heldCount).toBe(0)
    expect(v.heldLine).toBeNull()
    expect(v.heldAmountLine).toBeNull()
    expect(v.unknownLine).toBeNull()
  })

  it('★마커가 없으면 모른다고 말한다 — 0건이라고 하지 않는다★', () => {
    const v = strategyRunPausedSummary([row({ note: '메모만 있다', entry_size_value: 300_000 })], cur)
    expect(v.unknownCount).toBe(1)
    expect(v.heldCount).toBe(0)
    expect(v.heldLine).toBeNull()
    expect(v.heldAmountLine).toBeNull()
    expect(v.unknownLine).toContain('보유 여부를 알 수 없습니다')
  })

  it('서킷브레이커 자동정지는 따로 센다', () => {
    const v = strategyRunPausedSummary(
      [
        row({ note: '[paused_from=entered] [circuit_breaker] 3회 실패', exit_reason: 'circuit_breaker', entry_size_value: 100_000 }),
        row({ note: '[paused_from=pending_entry] x' }),
      ],
      cur,
    )
    expect(v.count).toBe(2)
    expect(v.circuitCount).toBe(1)
    expect(v.headline).toContain('연속실패 자동정지 1개 포함')
  })

  it('★통화를 섞어 더하지 않는다★ 원화는 원화끼리, 달러는 달러끼리', () => {
    const v = strategyRunPausedSummary(
      [
        row({ note: '[paused_from=entered]', entry_size_value: 2_000_000 }),
        row({ note: '[paused_from=entered]', entry_size_value: 1_500, asset_class: 'us_stock' }),
      ],
      cur,
    )
    expect(v.heldCount).toBe(2)
    expect(v.heldAmountLine).toBe('보유 중이던 전략의 등록 금액 200.0만원 · $1,500.00')
  })

  it('계약 수·잔고 비율은 금액이 아니라 합계에 넣지 않는다', () => {
    const v = strategyRunPausedSummary(
      [
        row({ note: '[paused_from=entered]', entry_size_type: 'shares', entry_size_value: 10 }),
        row({ note: '[paused_from=entered]', entry_size_type: 'percent_balance', entry_size_value: 30 }),
      ],
      cur,
    )
    expect(v.heldCount).toBe(2)
    expect(v.heldAmountLine).toBe('계약 수·잔고 비율로 등록한 2건은 금액이 아니라서 넣지 않았습니다')
  })

  it('금액과 비금액이 섞이면 둘 다 적는다', () => {
    const v = strategyRunPausedSummary(
      [
        row({ note: '[paused_from=entered]', entry_size_value: 500_000 }),
        row({ note: '[paused_from=entered]', entry_size_type: 'shares', entry_size_value: 10 }),
      ],
      cur,
    )
    expect(v.heldAmountLine).toBe(
      '보유 중이던 전략의 등록 금액 50.0만원 (계약 수·잔고 비율로 등록한 1건은 금액이 아니라서 넣지 않았습니다)',
    )
  })

  it('금액이 0 이면 0원이라고 적지 않는다', () => {
    const v = strategyRunPausedSummary([row({ note: '[paused_from=entered]', entry_size_value: 0 })], cur)
    expect(v.heldCount).toBe(1)
    expect(v.heldLine).toContain('보유 중이던')
    expect(v.heldAmountLine).toBeNull()
  })

  it('종료된 전략(청산·취소)은 세지 않는다', () => {
    const v = strategyRunPausedSummary(
      [row({ status: 'exited', note: '[paused_from=entered]' }), row({ status: 'cancelled' })],
      cur,
    )
    expect(v.count).toBe(0)
  })
})

// ── 분할매수·분할매도 중에 멈춘 전략 (2026-09-26) ────────────────────────────
//
// ★지어낸 문제가 아니다★ 정지 sweep 은 `ACTIVE_STATUSES`(`entering`·`exiting` 포함)를
// 훑어 `[paused_from=entering]` 을 붙인다. `entering` 은 **분할매수 진행 중**이라
// 조각 사이를 며칠씩 머문다. 종전에는 그 마커가 `null` 로 떨어져 「정지 전 상태가
// 기록에 없어 보유 여부를 알 수 없습니다」가 떴다 — 기록은 있었고 포지션도 있었다.
// 서버 `resume_strategy_row` 는 같은 회에 `entry_fill_qty` 로 갈라 되돌린다.
describe('pausedResumeTo — 서버 resume_strategy_row 와 같은 잣대', () => {
  it('마커가 복귀 status 면 그것을 쓴다(체결 수량을 보지 않는다)', () => {
    expect(pausedResumeTo({ note: '[paused_from=entered]', entry_fill_qty: 0 })).toBe('entered')
    expect(pausedResumeTo({ note: '[paused_from=pending_entry]', entry_fill_qty: 5 })).toBe('pending_entry')
  })
  it('★entering(분할매수 중) — 체결이 있으면 보유로 센다★', () => {
    expect(pausedResumeTo({ note: '[paused_from=entering] [instance_stop] 계좌 정지', entry_fill_qty: 3 })).toBe('entered')
  })
  it('exiting(분할매도 중) 도 같은 자리에서 가린다', () => {
    expect(pausedResumeTo({ note: '[paused_from=exiting] [emergency_stop] 다 멈춰', entry_fill_qty: 7 })).toBe('entered')
  })
  it('체결이 0 이면 감시로 센다 — 서버가 되돌리는 곳과 같다', () => {
    expect(pausedResumeTo({ note: '[paused_from=entering]', entry_fill_qty: 0 })).toBe('pending_entry')
  })
  it('체결 칸이 아예 없으면 여전히 null — 없는 것을 아는 척하지 않는다(§178)', () => {
    expect(pausedResumeTo({ note: '[paused_from=entering]' })).toBeNull()
    expect(pausedResumeTo({ note: '[paused_from=entering]', entry_fill_qty: null })).toBeNull()
    expect(pausedResumeTo({ note: '메모만 있다' })).toBeNull()
  })
})

describe('분할매수 중 멈춘 전략이 요약에서 보유로 선다', () => {
  const split = row({
    note: '[paused_from=entering] [instance_stop] 계좌 정지와 함께 자동 일시정지됨',
    entry_fill_qty: 2,
    entry_size_type: 'amount',
    entry_size_value: 300000,
    asset_class: 'kr_stock',
  })

  it('「알 수 없습니다」가 사라지고 보유 줄이 선다', () => {
    const s = strategyRunPausedSummary([split], cur)
    expect(s.heldCount).toBe(1)
    expect(s.unknownCount).toBe(0)
    expect(s.unknownLine).toBeNull()
    expect(s.heldLine).toContain('포지션이 그대로 남아 있습니다')
  })

  it('그 전략의 등록 금액도 합계에 들어간다', () => {
    const s = strategyRunPausedSummary([split], cur)
    expect(s.heldAmountLine).toContain('30.0만원')
  })

  it('체결이 0 이면 보유로 세지 않는다(감시 쪽)', () => {
    const s = strategyRunPausedSummary([{ ...split, entry_fill_qty: 0 }], cur)
    expect(s.heldCount).toBe(0)
    expect(s.watchCount).toBe(1)
    expect(s.unknownCount).toBe(0)
  })

  it('체결 칸이 없는 옛 응답에서는 종전대로 「알 수 없습니다」다', () => {
    const { entry_fill_qty: _drop, ...noFill } = split
    const s = strategyRunPausedSummary([noFill], cur)
    expect(s.unknownCount).toBe(1)
    expect(s.unknownLine).toContain('보유 여부를 알 수 없습니다')
  })
})

describe('strategyRunSplitSummary — 분할이 도는 중인 전략을 밝힌다', () => {
  it('0건이면 줄을 하나도 내지 않는다(없는 것을 말하지 않는다)', () => {
    expect(strategyRunSplitSummary([
      row({ status: 'pending_entry' }),
      row({ status: 'entered' }),
      row({ status: 'exited' }),
    ], cur)).toEqual([])
    expect(strategyRunSplitSummary(null, cur)).toEqual([])
  })
  it('분할매수·분할매도를 갈라 세고 요약 세 칸에서 빠졌다고 적는다', () => {
    const lines = strategyRunSplitSummary([
      row({ status: 'entering', entry_size_value: 500000 }),
      row({ status: 'entering', entry_size_value: 300000 }),
      row({ status: 'exiting', entry_size_value: 200000 }),
    ], cur)
    expect(lines[0]).toBe(
      '⏳ 분할 진행중 3개 (분할매수 중 2개 · 분할매도 중 1개) — 위 감시중·보유중 집계에 들어 있지 않습니다',
    )
    expect(lines[1]).toContain('이미 체결된 앞 조각만큼 포지션이 남아 있습니다')
    expect(lines[2]).toBe('분할 진행중 전략의 등록 금액 100.0만원 — 아직 전부 투입되지는 않았습니다')
  })
  it('한 갈래만 있으면 그 갈래만 적는다', () => {
    const lines = strategyRunSplitSummary([row({ status: 'exiting', entry_size_value: 0 })], cur)
    expect(lines[0]).toBe('⏳ 분할 진행중 1개 (분할매도 중 1개) — 위 감시중·보유중 집계에 들어 있지 않습니다')
    expect(lines.some((l) => l.includes('등록 금액'))).toBe(false)
  })
  it('통화를 섞어 더하지 않는다', () => {
    const lines = strategyRunSplitSummary([
      row({ status: 'entering', entry_size_value: 500000 }),
      row({ status: 'entering', entry_size_value: 1200, asset_class: 'us_stock' }),
    ], cur)
    expect(lines[2]).toBe('분할 진행중 전략의 등록 금액 50.0만원 · $1,200.00 — 아직 전부 투입되지는 않았습니다')
  })
  it('계약 수·잔고 비율은 금액이 아니라서 합계에 안 넣고 건수로 밝힌다', () => {
    const lines = strategyRunSplitSummary([
      row({ status: 'entering', entry_size_value: 500000 }),
      row({ status: 'entering', entry_size_type: 'shares', entry_size_value: 3 }),
    ], cur)
    expect(lines[2]).toBe(
      '분할 진행중 전략의 등록 금액 50.0만원 — 아직 전부 투입되지는 않았습니다 (계약 수·잔고 비율로 등록한 1건은 금액이 아니라서 넣지 않았습니다)',
    )
  })
  it('금액이 하나도 없으면 빠진 건수만 말한다', () => {
    const lines = strategyRunSplitSummary([
      row({ status: 'exiting', entry_size_type: 'percent_balance', entry_size_value: 20 }),
    ], cur)
    expect(lines[2]).toBe('계약 수·잔고 비율로 등록한 1건은 금액이 아니라서 넣지 않았습니다')
  })
})

// ── 분할 진행분 배지(2026-09-27 · 조각 ᵈʳᵛ-ˢᵖˡⁱᵗᵗʳⁿ) ──────────────────────
// 「분할매수 중」만 뜨고 몇 조각이 나갔는지 알 길이 없던 자리다. 서버(`_row`)가
// `split_buy_done`·`split_sell_done` 을 싣기 시작했고 이 한 벌이 그것을 읽는다.
describe('splitTrancheProgressText', () => {
  it('분할매수가 도는 중이면 「체결분/전체」를 적는다', () => {
    expect(splitTrancheProgressText('entering', 2, 3, 0, 1)).toBe('2/3')
  })

  it('분할매도가 도는 중이면 매도 쪽 수를 적는다 — 매수 칸을 섞지 않는다', () => {
    expect(splitTrancheProgressText('exiting', 3, 3, 1, 4)).toBe('1/4')
  })

  it('분할이 아닌 전략에는 아무것도 안 적는다 — 「1/1」은 뜻이 없다', () => {
    expect(splitTrancheProgressText('entering', 1, 1, 0, 1)).toBe('')
  })

  it('★서버가 진행분을 안 보낸 회(구버전)에는 한 글자도 안 적는다(§178)★', () => {
    // 0 으로 가정하면 「아직 한 조각도 안 나갔다」는 거짓을 적게 된다.
    expect(splitTrancheProgressText('entering', undefined, 3, undefined, 1)).toBe('')
    expect(splitTrancheProgressText('exiting', 0, 1, null, 3)).toBe('')
  })

  it('분할과 무관한 상태에는 안 붙는다', () => {
    for (const st of ['pending_entry', 'entered', 'paused', 'exited', 'expired', 'cancelled', '', undefined]) {
      expect(splitTrancheProgressText(st, 2, 3, 2, 3)).toBe('')
    }
  })

  it('서버가 준 수를 손보지 않는다 — 자르거나 채우지 않는다', () => {
    // 조각 수가 줄어든 뒤(설정 변경) done 이 더 클 수 있다. 잰 값을 그대로 적는다.
    expect(splitTrancheProgressText('entering', 5, 3, 0, 1)).toBe('5/3')
  })

  it('망가진 값에는 안 적는다', () => {
    expect(splitTrancheProgressText('entering', Number.NaN, 3, 0, 1)).toBe('')
    expect(splitTrancheProgressText('entering', -1, 3, 0, 1)).toBe('')
  })
})

// ── 분할 조각이 도는 중인가(2026-09-27 · 조각 ᵈʳᵛ-ˢᵖˡⁱᵗʷʰᵉⁿ) ────────────────
// 엔진은 조각이 못 나가는 회마다 「휴장(연휴) — 남은 분할매수 조각은 10/02(목)
// 09:00 부터 이어집니다」 를 `last_check_note` 로 실어 보내는데, PC 는 그 상자를
// `isPaused` 에만 그려 분할이 도는 며칠이 통째로 침묵이었다. 이 판정이 그 문을 연다.
describe('splitTrancheRunning', () => {
  it('분할매수·분할매도가 도는 중이면 참이다', () => {
    expect(splitTrancheRunning('entering')).toBe(true)
    expect(splitTrancheRunning('exiting')).toBe(true)
  })

  it('나머지 상태에는 거짓이다 — 없는 문을 열지 않는다', () => {
    for (const st of ['pending_entry', 'entered', 'paused', 'exited', 'expired', 'cancelled', '', undefined, null]) {
      expect(splitTrancheRunning(st)).toBe(false)
    }
  })

  it('앞뒤 공백이 붙어 와도 같이 읽는다', () => {
    expect(splitTrancheRunning(' entering ')).toBe(true)
  })
})

// ── 엔진이 도는 동안은 늘 그린다(2026-09-27 · 조각 ᵈʳᵛ-ᶜʰᵏʷᵃᵗᶜʰ) ──────────────
// PC 매매화면 '전략' 탭만 감시중(`pending_entry`)·보유중(`entered`) 전략의 점검 진단을
// 숨겼다 — 폰과 PC 예약매매 패널은 그린다. 감시중은 전략이 대부분의 시간을 보내는
// 상태라, 「고장인가 대기인가」가 분할보다 훨씬 자주 걸리는 자리다.
describe('checkNoteWhileWatching', () => {
  it('엔진이 아직 보고 있는 넷에는 참이다', () => {
    expect(checkNoteWhileWatching('pending_entry')).toBe(true)
    expect(checkNoteWhileWatching('entered')).toBe(true)
    expect(checkNoteWhileWatching('entering')).toBe(true)
    expect(checkNoteWhileWatching('exiting')).toBe(true)
  })

  it('끝난 전략에는 거짓이다 — 며칠 전 문장을 지금 상태처럼 적지 않는다(§178)', () => {
    for (const st of ['exited', 'expired', 'cancelled', 'failed', '', undefined, null]) {
      expect(checkNoteWhileWatching(st)).toBe(false)
    }
  })

  it('`paused` 는 이 판정이 맡지 않는다 — 일시정지 상자가 따로 그린다', () => {
    expect(checkNoteWhileWatching('paused')).toBe(false)
  })

  it('분할 판정을 품는다 — 두 판정이 갈리지 않는다', () => {
    for (const st of ['entering', 'exiting']) {
      expect(checkNoteWhileWatching(st)).toBe(splitTrancheRunning(st) || false)
    }
  })

  it('앞뒤 공백이 붙어 와도 같이 읽는다', () => {
    expect(checkNoteWhileWatching(' entered ')).toBe(true)
  })

  it('★예약매매 패널이 「진행 중」으로 가르는 넷과 같다★ — 이 넷이 «엔진이 도는 중» 이다', () => {
    // 같은 제품 안에 이미 같은 판정이 한 벌 더 있다(`RUNNING_STATUSES`). 한쪽만
    // 늘거나 줄면 「도는 중」의 뜻이 화면마다 달라진다 — 그러면 어느 상태에 사유를
    // 그려야 하는가도 화면마다 달라진다.
    const panel = readFileSync(
      resolve(__dirname, '../components/trading/ScheduledStrategyPanel.tsx'),
      'utf-8',
    )
    expect(panel).toContain(
      "const RUNNING_STATUSES = ['pending_entry', 'entered', 'entering', 'exiting']",
    )
    for (const st of ['pending_entry', 'entered', 'entering', 'exiting']) {
      expect(checkNoteWhileWatching(st)).toBe(true)
    }
  })

  it('★폰 시험이 못 박은 답과 같다★ — 두 기기가 다른 문을 열면 안 된다', () => {
    const phone = readFileSync(
      resolve(__dirname, '../../../alpha-mobile/src/lib/scheduledRunSummary.test.ts'),
      'utf-8',
    )
    expect(phone).toContain("checkNoteWhileWatching('pending_entry')).toBe(true)")
    expect(phone).toContain("checkNoteWhileWatching('entered')).toBe(true)")
    expect(phone).toContain("checkNoteWhileWatching('paused')).toBe(false)")
  })
})

it('★PC 화면이 실제로 이 판정으로 점검 진단을 연다★', () => {
  // 조건에서 이 한 벌이 빠지면 감시중·보유중 전략의 사유가 이 화면에서 다시 0곳이 된다.
  const screen = readFileSync(
    resolve(__dirname, '../components/trading/StrategyRunList.tsx'),
    'utf-8',
  )
  expect(screen).toContain('(isPaused || checkNoteWhileWatching(s.status))')
  expect(screen).toContain('s.last_check_note')
  // ★일시정지 글자가 감시중 카드로 새지 않는다★ 이 상자 안의 두 갈래가 `isPaused` 로
  // 잠겨 있다는 사실이 그 근거다 — 잠금이 풀리면 감시중 전략에 일시정지 사유가 섞인다.
  expect(screen).toContain("const pauseReason = isPaused ? cleanPauseNote(s.note) : ''")
  expect(screen).toContain("const isCircuit = isPaused && s.exit_reason === 'circuit_breaker'")
})

it('★예약매매 패널의 「진행 중」 목록도 같은 몸으로 점검 진단을 그린다★', () => {
  // 조각 ᵈʳᵛ-ᶜʰᵏʷᵃᵗᶜʰ⑵ — 종전에는 이 파일 안에서 🔍 줄을 그리는 자리가
  // `paused_items.map` 안 한 곳뿐이라, 감시중·보유중·분할 진행중 전략을 이 패널로
  // 보는 고객에게는 사유가 0곳이었다. 두 목록이 다시 갈리지 못하게 몸을 하나로 뒀다.
  const panel = readFileSync(
    resolve(__dirname, '../components/trading/ScheduledStrategyPanel.tsx'),
    'utf-8',
  )
  // 몸은 한 벌뿐이다 — `last_check_note` 를 읽는 곳이 이 컴포넌트 말고 더 생기면
  // 두 목록의 문장이 또 갈린다.
  expect(panel).toContain('function CheckNoteRow({ s }: { s: ScheduledStrategyDto })')
  expect((panel.match(/s\.last_check_note/g) ?? []).length).toBe(2) // if 가드 + 본문
  // 두 목록 다 그린다 — 진행 중은 판정을 통과시키고, 일시정지 목록은 그대로 그린다.
  expect(panel).toContain('{checkNoteWhileWatching(s.status) && <CheckNoteRow s={s} />}')
  // 일시정지 목록 쪽은 상태로 거르지 않는다(그 목록이 곧 `paused`). 쓰임이 정확히
  // 둘이고 그중 하나가 위의 판정 줄이므로, 나머지 하나가 일시정지 카드다.
  expect((panel.match(/<CheckNoteRow s=\{s\} \/>/g) ?? []).length).toBe(2)
})

describe('buyHaltedBadgeText — 매수정지(신규매수만 차단)', () => {
  it('엔진이 아직 보고 있는 넷에는 적는다', () => {
    for (const st of ['pending_entry', 'entered', 'entering', 'exiting']) {
      expect(buyHaltedBadgeText(st, true)).toBe(BUY_HALTED_BADGE)
    }
  })

  it('★끝난 전략에는 한 글자도 안 적는다★ — 이 화면이 2026-09-27 까지 적고 있었다', () => {
    // `buy_halted` 는 청산 뒤에도 그대로 남는다(`False` 로 되돌리는 곳은 `/resume-buy`
    // 하나뿐이고 엔진·청산 경로에 0곳이다). 그런데 엔진은 종료 상태를 더 보지 않으므로
    // 「매수정지」를 적으면 지금 뭔가 막혀 있다는 거짓이 된다(§178).
    for (const st of ['exited', 'expired', 'cancelled', 'failed', '', undefined, null]) {
      expect(buyHaltedBadgeText(st, true)).toBe('')
    }
  })

  it('★`paused` 에도 적는다 — 재개해도 그 칸은 안 지워진다(조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓚ)★', () => {
    // `/pause`·`/resume` 도, 복귀 규칙 한 벌 `resume_strategy_row` 도 `buy_halted` 를
    // 건드리지 않는다 — `False` 로 되돌리는 곳은 `/resume-buy` 하나뿐이다. 그래서
    // 멈춰 둔 전략을 재개하면 신규매수는 계속 막힌 채로 돌아온다.
    expect(buyHaltedBadgeText('paused', true)).toBe(BUY_HALTED_BADGE)
  })

  it('★그런데 풀이는 갈라 적는다 — 멈춘 줄에 「매도는 계속」은 거짓이다(§178)★', () => {
    // 지금은 매수·매도가 둘 다 멈춘 것이 맞으므로 「신규매수만 차단」이라고 쓰지
    // 않는다. 적는 것은 **재개 뒤의 상태**다.
    expect(buyHaltedHintText('paused', true)).toBe(BUY_HALTED_PAUSED_HINT)
    expect(BUY_HALTED_PAUSED_HINT).not.toBe(BUY_HALTED_HINT)
    expect(BUY_HALTED_PAUSED_HINT).toContain('재개')
    expect(BUY_HALTED_PAUSED_HINT).not.toContain('매도(청산)는 계속됩니다')
    for (const st of ['pending_entry', 'entered', 'entering', 'exiting']) {
      expect(buyHaltedHintText(st, true)).toBe(BUY_HALTED_HINT)
    }
  })

  it('보이는 한 줄은 상태에 맞는 풀이에 배지 글자를 이은 것이다(새 어휘 0글자)', () => {
    expect(buyHaltedLineText('entered', true)).toBe(BUY_HALTED_LINE)
    expect(buyHaltedLineText('paused', true)).toBe(`⏸ ${BUY_HALTED_PAUSED_HINT}`)
    for (const st of ['exited', 'expired', 'cancelled', '']) {
      expect(buyHaltedLineText(st, true)).toBe('')
    }
    for (const v of [undefined, null, false, 1, 'true']) {
      expect(buyHaltedLineText('paused', v as unknown as boolean)).toBe('')
    }
  })

  it('서버가 그 칸을 안 실어 보낸 회에는 아무 말도 안 한다(§178)', () => {
    for (const v of [undefined, null, false]) {
      expect(buyHaltedBadgeText('entered', v as boolean | null | undefined)).toBe('')
    }
  })

  it('참 같은 값을 참으로 읽지 않는다 — `true` 만 참이다', () => {
    for (const v of [1, 'true', {}]) {
      expect(buyHaltedBadgeText('entered', v as unknown as boolean)).toBe('')
    }
  })

  it('점검 진단을 그리는 넷 + 되돌릴 수 있는 `paused` 다 — 판정이 두 벌이 아니다', () => {
    for (const st of ['pending_entry', 'entered', 'entering', 'exiting', 'paused', 'exited', '']) {
      const drawn = buyHaltedBadgeText(st, true) !== ''
      expect(drawn).toBe(checkNoteWhileWatching(st) || st === 'paused')
      // 배지·풀이·한 줄이 **한 판정**에서 갈라진다.
      expect(drawn).toBe(buyHaltedHintText(st, true) !== '')
      expect(drawn).toBe(buyHaltedLineText(st, true) !== '')
    }
  })

  it('보이는 한 줄은 배지 글자 + 툴팁을 그대로 이은 것이다(새 어휘 0글자)', () => {
    expect(BUY_HALTED_LINE).toBe(`⏸ ${BUY_HALTED_HINT}`)
  })

  it('★이 화면이 실제로 이 판정으로 배지를 연다★', () => {
    const screen = readFileSync(
      resolve(__dirname, '../components/trading/StrategyRunList.tsx'),
      'utf-8',
    )
    expect(screen).toContain('!!buyHaltedBadgeText(s.status, s.buy_halted)')
    // 툴팁을 상수로 굳히면 멈춘 줄에 「매도는 계속됩니다」가 붙는다(§178).
    expect(screen).toContain('title={buyHaltedHintText(s.status, s.buy_halted)}')
    expect(screen).not.toContain('title={BUY_HALTED_HINT}')
    // 종전의 부분 판정이 되살아나면 청산완료 줄에 「매수정지」가 다시 붙는다.
    expect(screen).not.toContain("{s.buy_halted && s.status !== 'paused' && (")
  })

  it('★폰도 같은 판정으로 그 줄을 세운다★ — 한쪽만 숨기면 기기마다 답이 달라진다', () => {
    const phoneScreen = readFileSync(
      resolve(__dirname, '../../../alpha-mobile/app/(tabs)/scheduled.tsx'),
      'utf-8',
    )
    expect(phoneScreen).toContain('!!buyHaltedLineText(s.status, s.buy_halted)')
    expect(phoneScreen).toContain('{buyHaltedLineText(s.status, s.buy_halted)}')
    // 상수로 굳어 있으면 멈춘 카드에 「매도는 계속됩니다」가 붙는다.
    expect(phoneScreen).not.toContain('{BUY_HALTED_LINE}')
  })

  it('★예약매매 패널도 같은 판정으로 그 줄을 세운다★ — 같은 PC 안에서 화면마다 답이 달라졌다', () => {
    // 종전에는 이 화면이 `buy_halted` 를 0곳 읽어, 매매화면 '전략' 탭에는 배지가
    // 뜨는데 이 패널에서는 그냥 「감시중」이었다(조각 ᵈʳᵛ-ᵇʰᵃˡᵗ²⑵ 가 이었다).
    const panel = readFileSync(
      resolve(__dirname, '../components/trading/ScheduledStrategyPanel.tsx'),
      'utf-8',
    )
    // 툴팁이 아니라 **보이는 한 줄**이다 — 폰이 세운 그 한 벌을 그대로 쓴다.
    expect(panel).toContain('{buyHaltedLineText(s.status, s.buy_halted)}')
    expect(panel).not.toContain('{BUY_HALTED_LINE}')
    // 세 화면이 판정을 각자 짓지 않는다 — 조건을 손으로 풀어 쓴 자리가 없어야 한다.
    expect(panel).not.toContain("s.buy_halted &&")
  })

  it('★일시정지 카드에도 그 줄이 선다★ — 이 패널의 `paused` 는 **다른 map** 이다', () => {
    // `active_items`(=RUNNING_STATUSES)와 `paused_items` 가 따로 그려지므로, 진행 중
    // 카드만 고치면 멈춘 전략에는 여전히 0픽셀이다. 재개 버튼이 있는 카드가 여기다.
    const panel = readFileSync(
      resolve(__dirname, '../components/trading/ScheduledStrategyPanel.tsx'),
      'utf-8',
    )
    const uses = (panel.match(/!!buyHaltedLineText\(s\.status, s\.buy_halted\)/g) ?? []).length
    expect(uses).toBe(2)
    // 일시정지 카드 안에서도 「🔍 점검 진단」보다 먼저 선다(같은 잣대).
    const pausedMap = panel.indexOf('paused_items.map')
    expect(pausedMap).toBeGreaterThan(-1)
    const haltedInPaused = panel.indexOf('!!buyHaltedLineText(s.status, s.buy_halted)', pausedMap)
    const checkNoteInPaused = panel.indexOf('<CheckNoteRow s={s} />', pausedMap)
    expect(haltedInPaused).toBeGreaterThan(-1)
    expect(checkNoteInPaused).toBeGreaterThan(haltedInPaused)
  })

  it('★그 줄은 ⚠ 줄들 아래·「🔍 점검 진단」 위에 선다★ — 「못 나간다」가 먼저다', () => {
    // 위 ⚠ 줄들은 «아예 못 나간다» 는 하드한 사실이고, 점검 진단은 그 결과로 엔진이
    // 적은 문장이다. 「지금 매수만 막아 뒀다」는 그 사이가 맞다(ᵈʳᵛ-ᶜʰᵏʷᵃᵗᶜʰ⑵ 의 잣대).
    const panel = readFileSync(
      resolve(__dirname, '../components/trading/ScheduledStrategyPanel.tsx'),
      'utf-8',
    )
    const halted = panel.indexOf('!!buyHaltedLineText(s.status, s.buy_halted)')
    const instanceNotice = panel.indexOf('⚠ {s.instance_notice}')
    const checkNote = panel.indexOf('{checkNoteWhileWatching(s.status) && <CheckNoteRow s={s} />}')
    expect(instanceNotice).toBeGreaterThan(-1)
    expect(halted).toBeGreaterThan(instanceNotice)
    expect(checkNote).toBeGreaterThan(halted)
  })
})

describe('buyHaltToggleLabel — 분할매수 중 전략에도 «끄는 손잡이»를 낸다(ᵈʳᵛ-ᵇʰᵃˡᵗ²⑸)', () => {
  it('감시중·보유중·분할매수중 셋에 낸다 — 켜져 있으면 「▶ 매수 재개」', () => {
    for (const st of ['pending_entry', 'entered', 'entering']) {
      expect(buyHaltToggleLabel(st, false)).toBe(BUY_HALTED_BADGE)
      expect(buyHaltToggleLabel(st, undefined)).toBe(BUY_HALTED_BADGE)
      expect(buyHaltToggleLabel(st, true)).toBe(BUY_RESUME_BUTTON_LABEL)
    }
  })

  it('★종전에는 `entering` 이 빠져 있었다★ — 배지만 읽고 끌 수는 없었다', () => {
    // 3회 분할 중 1회만 나간 전략의 남은 조각을 멈추려면 [전략 취소](익절·손절 감시까지
    // 사라진다)나 [일시정지](매도까지 멈춘다)밖에 없었다. 배지는 이미 떠 있었다.
    expect(buyHaltedBadgeText('entering', true)).toBe(BUY_HALTED_BADGE)
    expect(buyHaltToggleLabel('entering', true)).toBe(BUY_RESUME_BUTTON_LABEL)
  })

  it('★청산중(`exiting`)에는 안 낸다 — 눌러도 막히는 것이 0개다(§178)★', () => {
    expect(buyHaltedBadgeText('exiting', true)).toBe(BUY_HALTED_BADGE)
    expect(buyHaltToggleLabel('exiting', true)).toBe('')
    expect(buyHaltToggleLabel('exiting', false)).toBe('')
  })

  it('★그 «안 낸다» 의 근거를 엔진에서 다시 센다★ — 엔진이 보게 되면 이 시험이 먼저 깨진다', () => {
    // `exiting` 을 뺀 이유는 취향이 아니라 «엔진이 그 갈래에서 이 칸을 0곳 본다» 는
    // 사실이다. 누가 엔진에 `buy_halted` 갈래를 더하면 이 시험이 빨개지고, 그때
    // `buyHaltToggleLabel` 의 문을 넷으로 넓혀야 한다 — 시험을 지우지 말고 문을 넓혀라.
    const engine = readFileSync(
      resolve(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py'),
      'utf-8',
    )
    const start = engine.indexOf('if strategy.status == "exiting":')
    expect(start).toBeGreaterThan(-1)
    // 다음 상태 갈래(`entered`)까지가 `exiting` 의 몸통이다.
    const end = engine.indexOf('if strategy.status == "entered":', start)
    expect(end).toBeGreaterThan(start)
    expect(engine.slice(start, end)).not.toContain('buy_halted')
  })

  it('★종료된 전략에는 0픽셀이다★', () => {
    for (const st of ['exited', 'expired', 'cancelled', '', 'nonsense']) {
      expect(buyHaltToggleLabel(st, true)).toBe('')
      expect(buyHaltToggleLabel(st, false)).toBe('')
    }
    expect(buyHaltToggleLabel(null, true)).toBe('')
    expect(buyHaltToggleLabel(undefined, false)).toBe('')
  })

  // ★멈춰 둔 전략에서도 «끄는 쪽» 은 낸다★ (2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓛ)
  // 직전 조각(ⓚ)이 그 카드에 「⏸ 매수정지 — … 재개하면 … 신규매수는 계속 막혀
  // 있습니다」 한 줄을 세웠는데 끄는 버튼이 두 기기 다 0곳이었다 — 전략을 먼저
  // 재개해 도는 상태로 만든 뒤에야 풀 수 있어 그 사이 엔진 한 바퀴는 막힌 채 돌았다.
  it('일시정지 + 매수정지 → 「🔓 매수정지 해제」를 낸다 (종전에는 0픽셀이었다)', () => {
    expect(buyHaltToggleLabel('paused', true)).toBe(BUY_RESUME_PAUSED_LABEL)
    // 「재개」라는 말을 안 쓴다 — 같은 카드의 [▶ 재개] 와 뜻이 갈리면 안 된다.
    expect(BUY_RESUME_PAUSED_LABEL).not.toContain('재개 ')
    expect(BUY_RESUME_PAUSED_LABEL).not.toBe(BUY_RESUME_BUTTON_LABEL)
  })

  it('★거는 쪽은 일부러 안 낸다 — 멈춘 전략에는 지금 막을 것이 0개다(§178)★', () => {
    expect(buyHaltToggleLabel('paused', false)).toBe('')
    expect(buyHaltToggleLabel('paused', undefined)).toBe('')
    expect(buyHaltToggleLabel('paused', null)).toBe('')
  })

  it('★푼 뒤 「매수 재개됨」이라고 안 적는다 — 한 주도 안 사는 전략이다(§178)★', () => {
    expect(buyResumeDoneText('paused')).toBe(BUY_RESUME_PAUSED_DONE_TEXT)
    expect(buyResumeDoneText('paused')).not.toBe(BUY_RESUME_DONE_TEXT)
    for (const st of ['pending_entry', 'entered', 'entering', '', null, undefined]) {
      expect(buyResumeDoneText(st)).toBe(BUY_RESUME_DONE_TEXT)
    }
  })

  it('★PC 화면이 멈춘 전략의 상태를 실제로 넘긴다★ — 안 넘기면 토스트가 거짓말을 한다', () => {
    const screen = readFileSync(
      resolve(__dirname, '../components/trading/StrategyRunList.tsx'),
      'utf-8',
    )
    expect(screen).toContain('handleHaltBuy(s.id, !s.buy_halted, s.status)')
    expect(screen).toContain('buyResumeDoneText(status)')
    // 파란 채움([▶ 재개] 와 같은 색)은 «지금 매수가 열린다» 가 참인 자리에만 남긴다.
    expect(screen).toContain('s.buy_halted && !isPaused')
  })

  it('★두 기기가 같은 전략에서 같은 버튼을 낸다★ — 한쪽만 넓히면 답이 갈라진다', () => {
    const phoneScreen = readFileSync(
      resolve(__dirname, '../../../alpha-mobile/app/(tabs)/scheduled.tsx'),
      'utf-8',
    )
    const screen = readFileSync(
      resolve(__dirname, '../components/trading/StrategyRunList.tsx'),
      'utf-8',
    )
    // 둘 다 손으로 상태를 풀어 쓰지 않고 이 한 벌을 부른다(그래서 문이 같이 넓어졌다).
    expect(screen).toContain('!!buyHaltToggleLabel(s.status, s.buy_halted)')
    expect(phoneScreen).toContain('!!buyHaltToggleLabel(s.status, s.buy_halted)')
  })
})

// ★읽을 수만 있고 손댈 수 없었다★ (2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓜ)
// 2026-09-27〜28 의 두 조각이 이 패널에 「⏸ 매수정지 …」 줄을 두 곳 세웠는데,
// `git grep 'halt-buy|resume-buy|haltBuy'` 로 부르는 자리를 전수로 세면
// **PC `StrategyRunList` 와 폰 `scheduled.tsx` 둘뿐**이었다 — 이 패널만 열어 둔
// 고객은 막혀 있다는 것을 읽고도 매매화면 '전략' 탭으로 옮겨 가야 끌 수 있었다.
describe('예약매매 패널에도 매수정지 손잡이가 선다(ᵈʳᵛ-ʳᶜʸᶜ¹ ⓜ)', () => {
  const panel = readFileSync(
    resolve(__dirname, '../components/trading/ScheduledStrategyPanel.tsx'),
    'utf-8',
  )
  // ★주석에도 `paused_items.map` 이 적혀 있다 — 실제 map 을 집는다★ 앞 이웃 시험이
  //   `indexOf('paused_items.map')` 로 잡다가 파일 머리의 주석(:323)을 집었다.
  const pausedMapAt = panel.indexOf('{paused_items.map((s) => {')

  it('★진행 중 카드와 일시정지 카드 **둘 다** 낸다★ — 이 패널의 `paused` 는 다른 map 이다', () => {
    // 종전에는 두 곳 다 0곳이었다(줄만 있었다). 한쪽만 세우면 [재개] 옆이 그대로 비고,
    // 진행 중 카드만 세우면 도는 전략에서만 끌 수 있다.
    const uses = (panel.match(/!!buyHaltToggleLabel\(s\.status, s\.buy_halted\)/g) ?? []).length
    expect(uses).toBe(2)
    expect(pausedMapAt).toBeGreaterThan(0)
    expect(panel.indexOf('!!buyHaltToggleLabel(s.status, s.buy_halted)', pausedMapAt)).toBeGreaterThan(-1)
  })

  it('★문을 손으로 풀어 쓰지 않는다★ — 세 화면이 같은 한 벌을 부른다', () => {
    // 상태를 이 파일에 나열하면 다시 갈라진다(앞 조각들이 갈라진 방식이 그것이다).
    expect(panel).not.toContain("s.status === 'paused' && s.buy_halted")
    expect(panel).toContain('buyHaltToggleLabel(s.status, s.buy_halted)')
  })

  it('★끄는 길·거는 길을 둘 다 부른다★ — 라우트 한쪽만 이으면 되돌릴 수 없다', () => {
    expect(panel).toContain('haltBuyScheduled')
    expect(panel).toContain('resumeBuyScheduled')
    // 걸린 것을 누르면 풀린다 — 반대로 이으면 읽은 줄이 안 사라진다.
    expect(panel).toContain('const halt = s.buy_halted !== true')
  })

  it('★알리는 글자를 새로 짓지 않았다★ — 같은 전략을 두 화면에서 끈 고객이 같은 말을 읽는다', () => {
    expect(panel).toContain('toastSuccess(BUY_HALT_DONE_TEXT)')
    // 멈춰 둔 전략에 「매수 재개됨」이라고 적으면 거짓이다(§178) — 한 벌이 고른다.
    expect(panel).toContain('toastSuccess(buyResumeDoneText(s.status))')
    expect(panel).not.toContain("toastSuccess('매수 재개됨')")
  })

  it('★[🔓 매수정지 해제] 는 [▶ 재개] «위»에 선다★ — 재개를 누르기 전에 하는 일이다', () => {
    const toggle = panel.indexOf('!!buyHaltToggleLabel(s.status, s.buy_halted)', pausedMapAt)
    const resume = panel.indexOf('onClick={() => onResume(s)}', pausedMapAt)
    expect(toggle).toBeGreaterThan(-1)
    expect(resume).toBeGreaterThan(toggle)
    // 파란 채움([▶ 재개] 와 같은 색)을 멈춘 전략에 쓰지 않는다 — 글자 두 자 차이가 된다.
    expect(panel.slice(toggle, resume)).toContain('text-warn')
    expect(panel.slice(toggle, resume)).not.toContain('bg-alpha-500')
  })

  it('★일시정지 카드 풀이는 멈춘 전략에 맞는 것을 쓴다★ — 「매도는 계속됩니다」는 거짓이다', () => {
    const toggle = panel.indexOf('!!buyHaltToggleLabel(s.status, s.buy_halted)', pausedMapAt)
    expect(panel.slice(toggle, toggle + 500)).toContain('title={BUY_RESUME_PAUSED_HINT}')
  })
})

// ★물타기 차수·회차 점이 «어느 전략에 서는가»★ (2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓘ)
// 이 문이 갈리면 같은 전략을 두 기기로 본 고객이 「내 돈이 몇 차까지 들어갔나」를
// 다른 말로 읽는다 — 실제로 그랬다(PC 는 끝난 전략에도 「2/3」, 폰은 일시정지에 0픽셀).
describe('scheduledGroup — 진행중 묶음 판정 한 벌(폰 사본과 글자까지 같다)', () => {
  it('★되돌릴 수 있는 정지는 진행중이다★ — 다섯 상태', () => {
    for (const st of ['pending_entry', 'entered', 'entering', 'exiting', 'paused']) {
      expect(scheduledGroup(st)).toBe('active')
    }
  })

  it('★끝난 전략은 종료다★ — 그 줄에 「1차가 남았습니다」는 거짓이다(§178)', () => {
    for (const st of ['exited', 'expired', 'cancelled']) {
      expect(scheduledGroup(st)).toBe('closed')
    }
  })

  it('모르는 값에 진행중이라고 답하지 않는다', () => {
    for (const st of ['', '  ', 'nonsense', 'PENDING_ENTRY']) {
      expect(scheduledGroup(st)).toBe('closed')
    }
    expect(scheduledGroup(null)).toBe('closed')
    expect(scheduledGroup(undefined)).toBe('closed')
  })

  it('공백은 다듬어 센다 — 서버 값에 공백이 붙어도 답이 안 뒤집힌다', () => {
    expect(scheduledGroup(' paused ')).toBe('active')
  })

  it('★같은 집합이다★ 이웃 패널의 `TERMINAL_STATUS` 와 여닫는 문이 어긋나지 않는다', () => {
    const panel = readFileSync(
      resolve(__dirname, '../components/trading/StrategyPanel.tsx'),
      'utf-8',
    )
    expect(panel).toContain("const TERMINAL_STATUS = new Set(['exited', 'expired', 'cancelled'])")
    for (const st of ['exited', 'expired', 'cancelled']) {
      expect(scheduledGroup(st)).toBe('closed')
    }
  })
})

// ★판정만 만들고 화면이 안 부르면 고객에게 0글자다★ 회차 점·회차 진행률 두 자리가
// 같은 문을 쓰는지 소스로 못박는다 — 갈라 두면 접었을 때 안 보이는 칸이 펼치면 보인다.
describe('회차(물타기 차수)를 진행중인 전략에만 그린다', () => {
  const screen = readFileSync(
    resolve(__dirname, '../components/trading/StrategyRunList.tsx'),
    'utf-8',
  )

  it('머리 줄의 회차 점에 문이 있다 — 종전에는 상태 문이 0개였다', () => {
    const at = screen.indexOf('tiers <= 5 ? (')
    expect(at).toBeGreaterThan(0)
    expect(screen.slice(Math.max(0, at - 80), at)).toContain("scheduledGroup(s.status) === 'active'")
  })

  it('펼친 상세의 회차 진행률에도 같은 문이 있다', () => {
    const at = screen.indexOf('{/* 회차 진행률 (물타기)')
    expect(at).toBeGreaterThan(0)
    expect(screen.slice(at, at + 400)).toContain("scheduledGroup(s.status) === 'active'")
  })

  it('★두 기기가 같은 전략에서 같은 문을 쓴다★ — 한쪽만 좁히면 답이 갈라진다', () => {
    const phoneScreen = readFileSync(
      resolve(__dirname, '../../../alpha-mobile/app/(tabs)/scheduled.tsx'),
      'utf-8',
    )
    const at = phoneScreen.indexOf('dcaTierProgressNote({')
    expect(at).toBeGreaterThan(0)
    expect(phoneScreen.slice(Math.max(0, at - 120), at)).toContain("scheduledGroup(s.status) === 'active'")
  })
})
