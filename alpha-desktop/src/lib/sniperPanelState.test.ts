import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  sniperPanelState,
  SNIPER_NO_BACKEND_NOTE,
  SNIPER_LOADING_NOTE,
  SNIPER_UNREACHABLE_NOTE,
  SNIPER_IDLE_NOTE,
  SNIPER_STALE_UNKNOWN_NOTE,
  SNIPER_STALE_HEAD,
  SNIPER_STALE_UNKNOWN_TAIL,
  SNIPER_UNREACHABLE_HEAD,
  SNIPER_UNREACHABLE_TAIL,
  sniperStaleNote,
  sniperUnreachableNote,
  sniperStaleValuesNote,
  sniperStalePositionsNote,
  SNIPER_STALE_VALUES_HEAD,
  SNIPER_STALE_POSITIONS_HEAD,
} from './sniperPanelState'

const base = { hasBackend: true, answered: false, failed: false, hasSnapshot: false }

describe('sniperPanelState', () => {
  it('스냅샷을 읽었으면 통계·목록·가동상태를 모두 낸다', () => {
    const s = sniperPanelState({ ...base, answered: true, hasSnapshot: true })
    expect(s.kind).toBe('ready')
    expect(s.showStats).toBe(true)
    expect(s.showLists).toBe(true)
    expect(s.showRunState).toBe(true)
    expect(s.canControl).toBe(true)
    expect(s.note).toBeNull()
  })

  it('★플래그보다 데이터가 우선★ 실패 플래그가 켜져 있어도 스냅샷이 있으면 ready 다', () => {
    // 폴링이 한 번 실패해도 직전 스냅샷은 손에 남는다. 고객의 진짜 포지션을 숨기지 않는다.
    const s = sniperPanelState({ hasBackend: true, answered: true, failed: true, hasSnapshot: true })
    expect(s.kind).toBe('ready')
    expect(s.showLists).toBe(true)
  })

  it('백엔드에 등록되지 않은 인스턴스는 통계를 그리지 않고 사유를 말한다', () => {
    const s = sniperPanelState({ ...base, hasBackend: false })
    expect(s.kind).toBe('no_backend')
    expect(s.showStats).toBe(false)
    expect(s.showRunState).toBe(false)
    expect(s.canControl).toBe(false)
    expect(s.note).toBe(SNIPER_NO_BACKEND_NOTE)
  })

  it('요청이 실패하면 가동여부를 단정하지 않고 조작도 막는다', () => {
    const s = sniperPanelState({ ...base, failed: true })
    expect(s.kind).toBe('unreachable')
    expect(s.showStats).toBe(false)
    expect(s.showLists).toBe(false)
    // ★핵심★ 못 읽었으면 '정지' 라고 말하지 않는다 — 돌고 있을 수 있다.
    expect(s.showRunState).toBe(false)
    // 상태를 모르는 채 '시작' 을 내주면 이미 도는 봇을 다시 켜라고 권하는 셈이다.
    expect(s.canControl).toBe(false)
    expect(s.note).toBe(SNIPER_UNREACHABLE_NOTE)
  })

  it('첫 응답 전에는 0 을 측정값처럼 찍지 않고 불러오는 중이라고 말한다', () => {
    const s = sniperPanelState(base)
    expect(s.kind).toBe('loading')
    expect(s.showStats).toBe(false)
    expect(s.showRunState).toBe(false)
    expect(s.note).toBe(SNIPER_LOADING_NOTE)
  })

  it('읽었는데 스냅샷이 없으면 = 한 번도 가동하지 않은 것 — 이건 사실이라 시작을 눌러야 한다', () => {
    const s = sniperPanelState({ ...base, answered: true })
    expect(s.kind).toBe('idle')
    expect(s.showStats).toBe(false)
    expect(s.showLists).toBe(false)
    // 확인된 '정지' 라 배지는 단정해도 되고, 시작은 반드시 눌려야 한다.
    expect(s.showRunState).toBe(true)
    expect(s.canControl).toBe(true)
    expect(s.note).toBe(SNIPER_IDLE_NOTE)
  })

  it('못 읽은 세 상태(no_backend·unreachable·loading)는 서로 다른 사유를 말한다', () => {
    const notes = [
      sniperPanelState({ ...base, hasBackend: false }).note,
      sniperPanelState({ ...base, failed: true }).note,
      sniperPanelState(base).note,
    ]
    expect(new Set(notes).size).toBe(3)
  })
})

// ★조각 ㉻★ 폴링이 실패해도 직전 스냅샷은 손에 남아 계속 그려진다.
// 값을 지우지 않는 대신 **언제 것인지** 말해야 한다(§178).
describe('sniperStaleNote', () => {
  const t0 = 1_756_000_000_000

  it('읽고 있는 동안에는 아무 말도 하지 않는다', () => {
    expect(sniperStaleNote({ failed: false, hasSnapshot: true, snapAt: t0, now: t0 + 300_000 })).toBeNull()
  })

  it('보여 줄 값 자체가 없으면 이 줄이 아니라 미확인 사유가 말한다', () => {
    expect(sniperStaleNote({ failed: true, hasSnapshot: false, snapAt: null, now: t0 })).toBeNull()
  })

  it('못 읽는 동안 손에 남은 값에는 몇 분 전 것인지 붙인다', () => {
    const note = sniperStaleNote({ failed: true, hasSnapshot: true, snapAt: t0, now: t0 + 7 * 60_000 })
    expect(note).toContain('7분 전')
    expect(note).toContain('지금 읽지 못하고')
  })

  it('시각을 모르면 지어내지 않고, 지금 값이 아니라는 사실만 말한다', () => {
    expect(sniperStaleNote({ failed: true, hasSnapshot: true, snapAt: null, now: t0 })).toBe(
      SNIPER_STALE_UNKNOWN_NOTE,
    )
  })

  // ★사유를 버리지 않는다(BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★ 이 줄이 서는 회는 값이 눈앞에
  // 그려져 있는 회라, 종전에는 PC 에서 «왜 못 읽는가» 를 말하는 자리가 0곳이었다.
  it('사유를 얻었으면 그 말을 그대로 싣는다 — 다시 로그인해야 푸는 갈래', () => {
    const note = sniperStaleNote({
      failed: true, hasSnapshot: true, snapAt: t0, now: t0 + 3 * 60_000,
      failError: new Error('/api/sniper/12/status → 401: {"detail":"인증이 만료되었습니다."}'),
    })
    expect(note).toContain('인증이 만료되었습니다.')
    // 내부 경로·JSON 껍데기는 고객 화면에 싣지 않는다(`apiErrorText` 한 벌이 걷는다).
    expect(note).not.toContain('/api/sniper')
    expect(note).not.toContain('detail')
    // 언제 것인지와 무엇이 바뀌었을 수 있는지는 그대로 남는다.
    expect(note).toContain('3분 전')
    expect(note).toContain('포지션·PnL')
  })

  it('기다려도 안 풀리는 갈래와 기다리면 풀리는 갈래가 서로 다른 말을 한다', () => {
    const gone = sniperStaleNote({
      failed: true, hasSnapshot: true, snapAt: t0, now: t0 + 60_000,
      failError: new Error('/api/sniper/12/status → 404: {"detail":"인스턴스를 찾을 수 없습니다."}'),
    })
    const slow = sniperStaleNote({
      failed: true, hasSnapshot: true, snapAt: t0, now: t0 + 60_000,
      failError: new Error('서버가 응답하지 않습니다(140초 대기)'),
    })
    expect(gone).toContain('인스턴스를 찾을 수 없습니다.')
    expect(slow).toContain('서버가 응답하지 않습니다(140초 대기)')
    expect(gone).not.toBe(slow)
  })

  it('사유를 못 얻은 회는 종전과 한 글자도 달라지지 않는다', () => {
    const now = t0 + 5 * 60_000
    const without = sniperStaleNote({ failed: true, hasSnapshot: true, snapAt: t0, now })
    expect(sniperStaleNote({ failed: true, hasSnapshot: true, snapAt: t0, now, failError: null }))
      .toBe(without)
    expect(sniperStaleNote({ failed: true, hasSnapshot: true, snapAt: t0, now, failError: '   ' }))
      .toBe(without)
    // 시각조차 모르는 회도 마찬가지다.
    expect(sniperStaleNote({ failed: true, hasSnapshot: true, snapAt: null, now, failError: undefined }))
      .toBe(SNIPER_STALE_UNKNOWN_NOTE)
  })

  it('사유가 있어도 시각을 모르면 시각을 지어내지 않는다', () => {
    const note = sniperStaleNote({
      failed: true, hasSnapshot: true, snapAt: null, now: t0,
      failError: new Error('/api/sniper/12/status → 404: {"detail":"인스턴스를 찾을 수 없습니다."}'),
    })
    expect(note).toContain(SNIPER_STALE_HEAD)
    expect(note).toContain('인스턴스를 찾을 수 없습니다.')
    expect(note).toContain(SNIPER_STALE_UNKNOWN_TAIL)
  })

  it('낡음 안내는 스냅샷을 그대로 그리는 ready 판정과 함께 성립한다', () => {
    // 값은 남긴다 — 막는 쪽으로 틀리면 고객이 자기 봇의 마지막 포지션마저 못 본다.
    const st = sniperPanelState({ ...base, failed: true, hasSnapshot: true })
    expect(st.kind).toBe('ready')
    expect(st.showLists).toBe(true)
    expect(sniperStaleNote({ failed: true, hasSnapshot: true, snapAt: t0, now: t0 + 60_000 })).not.toBeNull()
  })
})


// ★못 읽은 회에 «왜» 를 말하는가 (2026-09-20)★
// 잣대는 «문구» 가 아니라 «주장» 이다 — 서버가 답한 회에 「로그인과 서버 연결을
// 확인해주세요」라고 말하면 거짓이다. 그 추측이 사라지고 서버가 준 사유가 서는지 본다.
describe('sniperUnreachableNote', () => {
  it('사유를 한 마디도 못 얻었으면 종전 한 줄 그대로다', () => {
    expect(sniperUnreachableNote(undefined)).toBe(SNIPER_UNREACHABLE_NOTE)
    expect(sniperUnreachableNote(null)).toBe(SNIPER_UNREACHABLE_NOTE)
    expect(sniperUnreachableNote(new Error(''))).toBe(SNIPER_UNREACHABLE_NOTE)
  })

  it('다른 기기에서 지운 계좌(404)를 「연결을 확인하세요」라고 말하지 않는다', () => {
    // `routes/sniper.py:81` 이 실제로 주는 본문이다. 다시 로그인해도 영영 안 풀린다.
    const note = sniperUnreachableNote(
      new Error('/api/sniper/7/status → 404: {"detail":"인스턴스를 찾을 수 없습니다."}'),
    )
    expect(note).toContain('인스턴스를 찾을 수 없습니다.')
    expect(note).not.toContain('로그인과 서버 연결을 확인해주세요')
    // 관측 사실과 «무엇을 모르는지» 는 갈래를 가리지 않고 그대로 남는다.
    expect(note.startsWith(SNIPER_UNREACHABLE_HEAD)).toBe(true)
    expect(note.endsWith(SNIPER_UNREACHABLE_TAIL)).toBe(true)
    // 내부 경로·상태코드·JSON 껍데기는 고객이 읽을 말이 아니다.
    expect(note).not.toContain('/api/sniper')
    expect(note).not.toContain('detail')
  })

  it('자산군이 어긋난 회(400)도 서버가 준 사유를 그대로 싣는다', () => {
    const note = sniperUnreachableNote(
      new Error('/api/sniper/7/status → 400: {"detail":"WILD_SNIPER 는 코인 자산군 전용입니다 (현재: stock)."}'),
    )
    expect(note).toContain('코인 자산군 전용입니다 (현재: stock).')
    expect(note).not.toContain('로그인과 서버 연결을 확인해주세요')
  })

  it('서버가 답을 안 준 회는 기다리라는 말이 그대로 선다', () => {
    // `backend.ts:232` 가 지은 한국어. 로그인·인터넷 문제가 아니다.
    const note = sniperUnreachableNote(
      new Error('서버가 응답하지 않습니다(140초 대기). 잠시 후 다시 시도해 주세요.'),
    )
    expect(note).toContain('서버가 응답하지 않습니다(140초 대기)')
    expect(note).not.toContain('로그인과 서버 연결을 확인해주세요')
  })

  it('진짜로 닿지 못한 회는 원인을 고르지 않는다 — 영어를 그대로 찍지도 않는다', () => {
    const note = sniperUnreachableNote(new TypeError('Failed to fetch'))
    expect(note).toContain('서버에 연결하지 못했습니다')
    expect(note).not.toContain('Failed to fetch')
  })

  it('사유가 없고 상태코드만 온 회는 그 숫자를 지우지 않는다', () => {
    // 고객이 문의할 때 그 숫자가 유일한 단서다(`apiErrorText` 의 규약).
    const note = sniperUnreachableNote(new Error('/api/sniper/7/status → 500: '))
    expect(note).toContain('(500)')
    expect(note.endsWith(SNIPER_UNREACHABLE_TAIL)).toBe(true)
  })

  it('판정에 배선돼 있다 — 실패한 회의 note 가 사유를 싣는다', () => {
    const s = sniperPanelState({
      ...base,
      failed: true,
      failError: new Error('/api/sniper/7/status → 404: {"detail":"인스턴스를 찾을 수 없습니다."}'),
    })
    expect(s.kind).toBe('unreachable')
    expect(s.note).toContain('인스턴스를 찾을 수 없습니다.')
    // ★그리는 규칙은 한 줄도 안 바뀐다★ 모르는 것은 여전히 모른다고 한다.
    expect(s.showRunState).toBe(false)
    expect(s.canControl).toBe(false)
  })
})

// ── 수치 칸·포지션 칸 위의 낡음 줄 (BACKLOG ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹ᵃ¹ᵃ¹ᵃ²ᵃ¹) ──────────────
//
// 이 줄들이 없으면 고객은 스크롤을 내린 뒤 낡은 KPI·TP·SL 을 지금 값으로 읽는다.

// 2026-09-24 14:32 KST = 2026-09-24T05:32:00Z
const SNAP_AT = Date.UTC(2026, 8, 24, 5, 32, 0)

describe('sniperStaleValuesNote', () => {
  it('잘 읽고 있는 회에는 아무 말도 하지 않는다', () => {
    expect(sniperStaleValuesNote({ failed: false, hasSnapshot: true, snapAt: SNAP_AT })).toBeNull()
  })

  it('그릴 수치가 없으면 말하지 않는다 — 그 회는 위의 사유 줄 몫이다', () => {
    expect(sniperStaleValuesNote({ failed: true, hasSnapshot: false, snapAt: SNAP_AT })).toBeNull()
  })

  it('낡은 회에는 사실을 앞세우고 KST 벽시계로 언제 읽었는지 적는다', () => {
    const note = sniperStaleValuesNote({ failed: true, hasSnapshot: true, snapAt: SNAP_AT })
    expect(note).toBe(`${SNIPER_STALE_VALUES_HEAD} — 14:32 에 읽은 것입니다.`)
  })

  it('시각을 모르면 지어내지 않는다(§178)', () => {
    const note = sniperStaleValuesNote({ failed: true, hasSnapshot: true, snapAt: null })
    expect(note).toBe(`${SNIPER_STALE_VALUES_HEAD} — 마지막으로 읽은 시점의 것입니다.`)
  })

  it('사유를 되풀이하지 않는다 — 그 말은 위의 한 줄이 이미 했다', () => {
    const note = sniperStaleValuesNote({ failed: true, hasSnapshot: true, snapAt: SNAP_AT })
    expect(note).not.toContain('연결')
    expect(note).not.toContain('로그인')
  })
})

describe('sniperStalePositionsNote', () => {
  it('잘 읽고 있는 회에는 아무 말도 하지 않는다', () => {
    expect(
      sniperStalePositionsNote({ failed: false, hasSnapshot: true, snapAt: SNAP_AT, count: 2 }),
    ).toBeNull()
  })

  it('포지션이 있는 회는 TP·SL 이 닿았을 수 있다고 말한다', () => {
    const note = sniperStalePositionsNote({ failed: true, hasSnapshot: true, snapAt: SNAP_AT, count: 2 })
    expect(note).toBe(
      `${SNIPER_STALE_POSITIONS_HEAD} — 14:32 에 읽은 것입니다. 그 뒤 TP·SL 이 닿았을 수 있습니다.`,
    )
  })

  it('빈 회는 「없음」을 단정하지 않는다 — 뒷말만 갈린다(§178)', () => {
    const note = sniperStalePositionsNote({ failed: true, hasSnapshot: true, snapAt: SNAP_AT, count: 0 })
    expect(note).toBe(
      `${SNIPER_STALE_POSITIONS_HEAD} — 14:32 에 읽은 것입니다. 그 뒤 새로 잡힌 포지션이 있을 수 있습니다.`,
    )
    // 없는 포지션의 TP·SL 을 말하지 않는다.
    expect(note).not.toContain('TP')
  })

  it('시각을 모르는 회에도 뒷말은 그대로 선다', () => {
    const note = sniperStalePositionsNote({ failed: true, hasSnapshot: true, snapAt: null, count: 1 })
    expect(note).toBe(
      `${SNIPER_STALE_POSITIONS_HEAD} — 마지막으로 읽은 시점의 것입니다. 그 뒤 TP·SL 이 닿았을 수 있습니다.`,
    )
  })

  it('스냅샷이 없으면 말하지 않는다', () => {
    expect(
      sniperStalePositionsNote({ failed: true, hasSnapshot: false, snapAt: SNAP_AT, count: 0 }),
    ).toBeNull()
  })
})

describe('「언제 읽은 것인지」 는 한 벌이다', () => {
  it('두 줄이 같은 시각 표기를 쓴다 — 한 화면에서 표기가 갈리지 않는다', () => {
    const v = sniperStaleValuesNote({ failed: true, hasSnapshot: true, snapAt: SNAP_AT })!
    const p = sniperStalePositionsNote({ failed: true, hasSnapshot: true, snapAt: SNAP_AT, count: 1 })!
    expect(v).toContain('— 14:32 에 읽은 것입니다.')
    expect(p).toContain('— 14:32 에 읽은 것입니다.')
  })
})

describe('WildSniperPanel 이 이 줄들을 실제로 그린다(소스 — 전제가 낡으면 먼저 깨진다)', () => {
  const src = readFileSync(resolve(__dirname, '../components/trading/WildSniperPanel.tsx'), 'utf-8')

  it('두 판정을 모두 쓴다', () => {
    expect(src).toContain('sniperStaleValuesNote')
    expect(src).toContain('sniperStalePositionsNote')
  })

  it('낡음 줄이 서는 본문은 스크롤된다 — 이 줄들이 필요한 이유 그 자체다', () => {
    // 패널이 `overflow-hidden` + 본문 `flex-1 overflow-auto` 인 한, 위의 한 줄은
    // 내용과 같이 밀려 올라간다. 이 전제가 바뀌면 이 시험이 먼저 알려 준다.
    expect(src).toContain('flex-1 overflow-auto')
  })

  it('수치 줄은 KPI 4박스 «위» 에 선다', () => {
    const at = src.indexOf('staleValuesNote &&')
    const kpi = src.indexOf("<Stat label=\"오늘 거래\"")
    expect(at).toBeGreaterThan(-1)
    expect(kpi).toBeGreaterThan(at)
  })

  it('포지션 줄은 「진행 포지션」 머리글과 첫 카드 «사이» 에 선다', () => {
    const head = src.indexOf("sniperSectionTitle('진행 포지션'")
    const note = src.indexOf('stalePositionsNote &&')
    const card = src.indexOf('snap?.positions && snap.positions.length > 0')
    expect(head).toBeGreaterThan(-1)
    expect(note).toBeGreaterThan(head)
    expect(card).toBeGreaterThan(note)
  })

  it('세는 일을 화면에 두지 않는다 — 그리는 목록에서 센 수를 넘긴다', () => {
    expect(src).toContain('count: snap?.positions.length ?? 0')
  })
})
