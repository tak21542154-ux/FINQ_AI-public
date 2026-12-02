/**
 * 「이 전략이 **그 시간대로 주문을 낼 수 있는 계좌** 인가」를 그 전략을 그리는 PC 화면
 * 전부가 말하는지 — 배선 시험 (2026-10-03 · 조각 ᵈʳᵛ-ⁿˣᵗˡˢᵗ)
 *
 * ★왜 소스를 읽어 재나★ 형제 `scheduledVenueWiring.test.ts`·`scheduledRowDeadWiring.test.ts`
 * 와 **같은 부류**다 — 「판정·문구는 진작부터 있었고 부르는 곳이 모자랐다」.
 * `scheduledRowNxtNote` 는 2026-09-11 부터 PC 에 있었고 `ScheduledStrategyPanel`
 * (예약매매 패널)의 `NxtRowNote` 하나만 불렀다. 그런데 같은 전략을 그리는 PC 화면은
 * **둘**이다 — 매매화면 '전략' 탭 목록(`StrategyRunList`)은 직전 조각(`cb0500f07`)으로
 * 「거래소 … 08:00~20:00 접수」 한 줄을 얻었지만, **그 시간대가 이 계좌의 증권사로
 * 통하는지**는 0글자였다. 비회원 증권사 + `auto` 면 15:30 이후 거절이 쌓이고
 * 3연속이면 전략이 영구 정지된다(자동 재개 없음). 폰 카드는 적고 있었다 —
 * 같은 전략을 어느 화면으로 보느냐로 갈려 있었다.
 * 순수 함수 시험만으로는 그 한 자리가 다시 빠져도 초록이다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { NXT_MEMBERS_RETRY_MS } from './rereadAfterFail'

/**
 * 예약 전략 하나를 그리는 PC 화면 **셋**. 같은 사실을 같은 글자로 말해야 한다.
 *
 * ★`StrategyPanel` 이 2026-10-03 에 늘었다(조각 ᵈʳᵛ-ⁿˣᵗᵈᵉᵗ)★ 「전략매매」 탭에서
 * 종목 탭을 눌러 보는 **전략 상세**다. 직전 조각(`4b67e8d13`)이 그 상세에
 * 「거래소 … 접수」 한 줄을 세웠지만 그 시간대가 이 계좌의 증권사로 통하는지는
 * `scheduledRowNxtNote` grep **0건** 이었다 — 같은 전략을 바로 옆 「전략」 목록에서
 * 보면 ⚠ 가 서는데 상세로 보면 사라졌다.
 */
const FILES = ['ScheduledStrategyPanel', 'StrategyRunList', 'StrategyPanel'] as const

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

/** 줄바꿈·들여쓰기를 한 칸으로 눌러 «여러 줄에 걸친 한 문» 을 한 줄로 읽는다. */
const flat = (s: string) => s.replace(/\s+/g, ' ')

describe('넥스트레이드 회원 대조 — 그 전략을 그리는 PC 세 화면이 한 벌을 쓴다', () => {
  for (const n of FILES) {
    it(`${n} 은 그 판정을 부른다`, () => {
      const b = body(read(n))
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/scheduledRowNxtNote'")
      expect(b).toContain('scheduledRowNxtNote(')
    })

    it(`${n} 은 회원 표를 **서버에 묻는다** — 화면에 사본을 두지 않는다`, () => {
      const b = body(read(n))
      //: ★이름이 둘이다 — 둘 다 `GET /api/venues` 한 번이다 (2026-10-09 · BACKLOG ᵈʳᵛ-ʰʳˢᵗᵈʸ ㊀ᵇ)★
      //:   `fetchVenuesMeta` 는 같은 응답에서 회원 목록과 `venues[]`(그 날 시간표)를
      //:   함께 꺼내는 쪽이다. 여기서 보는 것은 ⟪서버에 묻는가⟫ 이므로 둘을 같이 센다.
      expect(b).toMatch(/fetch(NxtMemberBrokers|VenuesMeta)\(/)
      //: 백엔드 `app/core/venues.py` 의 `NXT_MEMBER_BROKERS` 가 바뀌어도 한쪽만
      //:   따라가면, 같은 고객의 두 화면이 서로 다른 증권사를 「비회원」이라 적는다.
      expect(b).not.toContain('NXT_MEMBER_BROKERS')
      expect(b).not.toContain('nxt_member_brokers')
      //: 「회원인가」를 화면이 직접 세면 판정이 두 벌이 된다.
      expect(b).not.toContain('nxtMemberVerdict(')
    })

    it(`${n} 은 못 받은 목록을 «없다» 로 바꿔 적지 않는다 (§178)`, () => {
      const b = body(read(n))
      //: `members: []` 를 넘기면 「회원이 한 곳도 없다」 가 되어 **모든 증권사**에
      //:   붉은 경고가 붙는다. 모르면 `null` 이어야 한 글자도 안 그린다.
      expect(b).not.toMatch(/members:\s*\[\]/)
      expect(b).toContain('members: nxtMembers')
      //: 「아직 오는 중」과 「받기 실패」를 같은 `null` 로 겹쳐 쥐면, 한 번 실패한
      //:   고객은 화면을 떠날 때까지 대조가 한 글자도 안 선다.
      expect(b).toContain('setNxtMembersFailed(rows === null)')
      expect(b).toContain('membersFailed:')
    })

    it(`${n} 은 실패한 동안 **다시 묻는다** — 그 간격은 한 벌이다`, () => {
      const b = body(read(n))
      expect(b).toContain('shouldRereadAfterFail(')
      expect(b).toContain('minRetryMs: NXT_MEMBERS_RETRY_MS')
      //: 사본을 두면 같은 고객의 두 화면이 서로 다른 속도로 회복한다.
      expect(b).not.toContain('60_000')
      expect(b).not.toContain('60000')
    })

    it(`${n} 은 경고 문장을 스스로 적지 않는다 — 새 낱말 0글자`, () => {
      const b = body(read(n))
      expect(b).not.toContain('3회 연속')
      expect(b).not.toContain('넥스트레이드 회원')
      expect(b).not.toContain('15:30 이후')
      expect(b).not.toContain('한국거래소(KRX)')
    })
  }

  it('그 재시도 간격은 `lib/rereadAfterFail` 한 벌이 쥔다', () => {
    //: 2026-10-03 까지는 `ScheduledStrategyPanel` 안의 지역 상수였다 — 같은 조회를
    //:   하는 화면이 둘이 되는 순간 사본이 둘이 된다.
    expect(NXT_MEMBERS_RETRY_MS).toBe(60_000)
    const lib = readFileSync(resolve(__dirname, 'rereadAfterFail.ts'), 'utf-8')
    expect(lib).toContain('export const NXT_MEMBERS_RETRY_MS')
    for (const n of FILES) {
      expect(read(n)).toContain('NXT_MEMBERS_RETRY_MS }')
    }
  })

  it('StrategyRunList 는 **붙을 수 없는 계좌(⛔ 줄)** 에는 적지 않는다', () => {
    const b = body(read('StrategyRunList'))
    //: 그 계좌로는 주문이 한 건도 안 나가므로 거절도 3연속 정지도 없다 —
    //:   패널의 `NxtRowNote` 첫 줄과 **같은 한 벌**로 가린다.
    expect(b).toMatch(
      /!scheduledRowDeadNotice\(s\.instance_id, instances\)\s*\n\s*&& \(\(\) => \{\s*\n\s*const note = scheduledRowNxtNote\(/,
    )
  })

  it('StrategyRunList 는 이웃 줄들과 **같은 문** 아래에서만 말한다 — 끝난 전략엔 0픽셀', () => {
    const b = body(read('StrategyRunList'))
    //: 이 목록은 청산·만료된 전략도 실현손익과 함께 계속 보여준다. 지나간 전략이
    //:   «지금부터 거절될 수 있다» 고 적으면 거짓말이 된다(§178).
    expect(b).toMatch(
      /scheduledGroup\(s\.status\) === 'active'\s*\n\s*&& !scheduledRowDeadNotice\(/,
    )
  })

  it('StrategyRunList 는 그릴 데가 없으면 **조회를 한 번도 안 낸다** (저사양 PC)', () => {
    const b = body(read('StrategyRunList'))
    //: 코인만 쓰는 고객·끝난 전략만 남은 화면에서 `GET /api/venues` 를 긁지 않는다.
    //:   그 문은 위 렌더 문과 **같은 다섯**이어야 한다 — 넓으면 안 그리는 줄 때문에
    //:   묻고, 좁으면 그리는 줄이 영원히 침묵한다.
    expect(b).toMatch(
      /const wantNxtMembers = items\.some\(\s*\n\s*\(s\) => s\.asset_class === 'stock' && scheduledGroup\(s\.status\) === 'active',\s*\n\s*\)/,
    )
    expect(b).toContain('need: wantNxtMembers')
  })

  it('StrategyRunList 는 **읽기 한 줄**만 덧붙였다 — 거래소를 바꾸는 길은 0개다', () => {
    const b = body(read('StrategyRunList'))
    //: 비회원 증권사에서 거래소를 바꾸면 전략이 죽을 수 있어 패널에는 묻는 절차가
    //:   딸려 있다. 그 절차 없이 바꾸는 칸이 이 목록에 생기면 안 된다.
    expect(b).not.toContain('retargetScheduledVenue')
    expect(b).not.toContain('scheduledVenueEditChoices')
  })

  it('StrategyRunList 는 이웃 줄을 한 줄도 밀어내지 않았다 — 덧붙였을 뿐이다', () => {
    const b = body(read('StrategyRunList'))
    expect(b).toContain('scheduledVenueLine(')
    expect(b).toContain('scheduledRowDeadNotice(s.instance_id, instances)')
    expect(b).toContain('recursiveCycleNote(')
    expect(b).toContain('<AutoHoldBadge s={s} />')
  })

  it('StrategyPanel(상세) 은 **붙을 수 없는 계좌(⛔ 줄)·끝난 전략** 에는 적지 않는다', () => {
    const b = body(read('StrategyPanel'))
    //: ⛔ 계좌로는 주문이 한 건도 안 나가므로 거절도 3연속 정지도 없다. 청산·만료된
    //:   전략에 «지금부터 거절될 수 있다» 고 적으면 지나간 일을 현재형으로 말하는 것이다.
    //:   그 둘을 **한 문**으로 가린다 — 이웃 ⚠ 줄들과 같은 `TERMINAL_STATUS` 집합이다.
    expect(flat(b)).toContain(
      'const nxtNote = TERMINAL_STATUS.has(selected.status) || deadNote '
      + '? null : scheduledRowNxtNote({',
    )
    //: 지금 고른 계좌(`active`)로 세면 안 된다 — 목록 필터는 `user_id` 라 다른 계좌로
    //:   걸어 둔 전략이 이 상세에 열린다(패널·목록과 같은 규약).
    expect(b).toContain('instanceId: selected.instance_id')
  })

  it('StrategyPanel(상세) 은 그릴 데가 없으면 **조회를 한 번도 안 낸다** (저사양 PC)', () => {
    const b = body(read('StrategyPanel'))
    //: 코인·미국주식·선물옵션 전략을 보고 있거나 끝난 전략을 보고 있으면
    //:   `GET /api/venues` 를 긁지 않는다. 그 문은 위 렌더 문과 **같은 둘**이어야 한다.
    expect(flat(b)).toContain(
      "const wantNxtMembers = selected?.asset_class === 'stock'"
      + ' && !TERMINAL_STATUS.has(selected.status)',
    )
    expect(b).toContain('need: wantNxtMembers')
  })

  it('StrategyPanel(상세) 은 **읽기 한 줄**만 덧붙였다 — 거래소를 바꾸는 길은 0개다', () => {
    const b = body(read('StrategyPanel'))
    //: 비회원 증권사에서 거래소를 바꾸면 전략이 죽을 수 있어 패널에는 묻는 절차가
    //:   딸려 있다. 그 절차 없이 바꾸는 칸이 상세에 생기면 안 된다.
    expect(b).not.toContain('retargetScheduledVenue')
    expect(b).not.toContain('scheduledVenueEditChoices')
  })

  it('StrategyPanel(상세) 은 이웃 줄을 한 줄도 밀어내지 않았다 — 덧붙였을 뿐이다', () => {
    const b = body(read('StrategyPanel'))
    expect(b).toContain('scheduledVenueLine(')
    expect(b).toContain('scheduledRowDeadNotice(selected.instance_id, instances)')
    expect(b).toContain('scheduledRowLiveOrderNote(selected)')
    expect(b).toContain('recursiveCycleNote(')
  })

  it('세 화면 다 주문 경로·실자금 스위치는 0줄이다', () => {
    for (const n of FILES) {
      const b = body(read(n))
      expect(b).not.toContain('_LIVE_ORDER_ENABLED')
      expect(b).not.toContain('placeOrder(')
    }
  })
})
