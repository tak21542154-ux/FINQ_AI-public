import { describe, it, expect } from 'vitest'
import {
  deadInstanceNotice,
  isDeadInstance,
  deadInstanceLines,
  DEAD_INSTANCE_MARK,
  START_FAIL_NAME,
} from './deadInstanceNotice'
import { instanceStartVerdict, INSTANCE_START_FAIL_LEAD } from './instanceStartResult'
import {
  UNSUPPORTED_BROKER_IDS,
  US_STOCK_NO_ADAPTER_BROKER_IDS,
  OCX_KIWOOM_ONLY_BROKER_IDS,
} from './brokerSupport'

describe('deadInstanceNotice', () => {
  it('붙을 수 있는 증권사면 아무 말도 하지 않는다', () => {
    for (const id of ['kiwoom', 'korea', 'db', 'ebest', 'upbit', 'binance', 'mock']) {
      expect(deadInstanceNotice({ brokerType: id })).toBeNull()
      expect(isDeadInstance({ brokerType: id })).toBe(false)
    }
  })

  it('모르는 id 는 죽었다고 말하지 않는다(§178)', () => {
    expect(deadInstanceNotice({ brokerType: 'someday_bank' })).toBeNull()
    expect(deadInstanceNotice({ brokerType: '' })).toBeNull()
    expect(deadInstanceNotice(null)).toBeNull()
    expect(deadInstanceNotice(undefined)).toBeNull()
    expect(deadInstanceNotice({})).toBeNull()
  })

  it('브로커 어댑터가 없는 계좌에는 표식과 사유가 붙는다', () => {
    for (const id of UNSUPPORTED_BROKER_IDS) {
      const n = deadInstanceNotice({ brokerType: id })
      expect(n).not.toBeNull()
      expect(n!.mark).toBe(DEAD_INSTANCE_MARK)
      expect(isDeadInstance({ brokerType: id })).toBe(true)
    }
  })

  it('대소문자·공백이 섞여도 같은 판정이다', () => {
    expect(isDeadInstance({ brokerType: ' Yuanta ' })).toBe(true)
    expect(isDeadInstance({ brokerType: 'KB' })).toBe(true)
  })

  it('★[시작] 을 누르면 실제로 나는 일을 적는다 — 실계좌는 「시작하지 못했습니다」다(§178)★', () => {
    // 2026-09-10 실측(BACKLOG 3-a1k): `start_instance` 의
    // `rt.broker is None && !is_mock` 게이트는 자산군을 가리지 않는다. 유안타·KB·nxt 는
    // 폴백 `get_broker(bt)` 가 **대입 전에** ValueError 로 터져 `rt.broker` 가 None 으로
    // 남으므로 DB 가 'stopped' 로 되돌아온다 — 「상태만 실행중으로 바뀔 뿐」은 거짓이다.
    const n = deadInstanceNotice({ brokerType: 'yuanta', brokerName: '유안타증권' })!
    expect(n.text).toContain('유안타증권')
    expect(n.text).toContain(`실계좌는 [시작] 을 눌러도 「${START_FAIL_NAME}」 로 시작하는 빨간 알림으로 되돌아와`)
    expect(n.text).toContain('모의계좌는')
    expect(n.text).not.toContain('상태만 「실행중」으로 바뀔 뿐')
    for (const id of ['kb', 'nxt']) {
      const m = deadInstanceNotice({ brokerType: id })!
      expect(m.text, id).toContain(`실계좌는 [시작] 을 눌러도 「${START_FAIL_NAME}」 로 시작하는 빨간 알림으로 되돌아와`)
      expect(m.text, id).not.toContain('상태만 「실행중」으로 바뀔 뿐')
    }
  })

  it('★OCX 전용 갈래(삼성·미래에셋·대신·NH)만 「실행중으로 바뀔 뿐」 이 아직 참이다★', () => {
    // 여기만 폴백 표에 id 가 **있어서** 어댑터 객체가 먼저 대입되고, connect() 가
    // 실패해도 `rt.broker` 는 None 이 아니라 게이트를 지나간다 → 지금도 「실행중」이
    // 된다. 이 갈래에 「시작 실패」라 적으면 그것이 거짓말이 된다.
    for (const id of OCX_KIWOOM_ONLY_BROKER_IDS) {
      const t = deadInstanceNotice({ brokerType: id })!.text
      expect(t, id).toContain('[시작] 을 눌러도 상태만 「실행중」으로 바뀔 뿐')
      expect(t, id).not.toContain(`「${START_FAIL_NAME}」 로 시작하는 빨간 알림으로 되돌아와`)
    }
  })

  it('이름을 모르면 지어내지 않는다', () => {
    const n = deadInstanceNotice({ brokerType: 'kb' })!
    expect(n.text.startsWith('kb 는 ')).toBe(true)
    const m = deadInstanceNotice({ brokerType: 'kb', brokerName: '   ' })!
    expect(m.text.startsWith('kb 는 ')).toBe(true)
  })

  it('버튼 사유는 왜 못 누르는지를 적는다', () => {
    const n = deadInstanceNotice({ brokerType: 'yuanta' })!
    expect(n.buttonTitle).toContain('연동')
  })
})

describe('deadInstanceLines', () => {
  it('하나도 없으면 빈 배열이다 — 문단이 안 그려진다', () => {
    expect(deadInstanceLines([{ name: 'A', brokerType: 'kiwoom' }])).toEqual([])
    expect(deadInstanceLines([])).toEqual([])
  })

  it('같은 사유끼리 묶고 계좌 이름만 나열한다', () => {
    const lines = deadInstanceLines([
      { name: '키움 실계좌', brokerType: 'kiwoom' },
      { name: '유안타 실계좌', brokerType: 'yuanta', brokerName: '유안타증권' },
      { name: 'KB 실계좌', brokerType: 'kb', brokerName: '유안타증권' },
    ])
    // 같은 brokerName 이면 문장이 같아 한 줄로 묶인다
    expect(lines).toHaveLength(1)
    expect(lines[0].names).toEqual(['유안타 실계좌', 'KB 실계좌'])
  })

  it('사유가 다르면 줄을 나눈다', () => {
    const lines = deadInstanceLines([
      { name: '유안타 실계좌', brokerType: 'yuanta', brokerName: '유안타증권' },
      { name: 'KB 실계좌', brokerType: 'kb', brokerName: 'KB증권' },
    ])
    expect(lines).toHaveLength(2)
  })

  it('이름이 비면 브로커 id 로 대신한다 — 빈 칸을 만들지 않는다', () => {
    const lines = deadInstanceLines([{ name: '  ', brokerType: 'kb' }])
    expect(lines[0].names).toEqual(['kb'])
  })
})

describe('deadInstanceNotice — 거래소로 만들어진 계좌 (nxt)', () => {
  it('폰에서 만든 nxt 계좌를 PC 도 이제 짚는다', () => {
    const n = deadInstanceNotice({ brokerType: 'nxt' })
    expect(n).not.toBeNull()
    expect(n!.mark).toBe(DEAD_INSTANCE_MARK)
    expect(isDeadInstance({ brokerType: 'nxt' })).toBe(true)
    expect(isDeadInstance({ brokerType: ' NXT ' })).toBe(true)
  })

  it('이름을 지어내지 않고 정식 명칭을 적는다 — id 를 그대로 되뇌지 않는다', () => {
    // `useInstanceHydrate` 는 이름을 모르면 brokerName 에 broker_type 을 그대로 넣는다.
    const n = deadInstanceNotice({ brokerType: 'nxt', brokerName: 'nxt' })!
    expect(n.text.startsWith('넥스트레이드 (NXT) 는 ')).toBe(true)
    // 문장 안에서 이름을 되풀이하지 않는다 («NXT 는 NXT 는…»)
    expect(n.text.indexOf('넥스트레이드')).toBe(n.text.lastIndexOf('넥스트레이드'))
  })

  it('서버가 준 표시명이 따로 있으면 그것을 쓴다', () => {
    const n = deadInstanceNotice({ brokerType: 'nxt', brokerName: '내가 붙인 이름' })!
    expect(n.text.startsWith('내가 붙인 이름 는 ')).toBe(true)
  })

  it('★「연동되면 다시 열립니다」라고 하지 않는다★ 거래소는 증권사가 되지 않는다', () => {
    const venue = deadInstanceNotice({ brokerType: 'nxt' })!
    const waiting = deadInstanceNotice({ brokerType: 'kb' })!
    expect(venue.text).not.toContain('연동되면 다시 열립니다')
    expect(waiting.text).toContain('연동되면 다시 열립니다')
    expect(venue.text).toContain('실행중')
    expect(venue.buttonTitle).toContain('거래소')
    expect(venue.buttonTitle).not.toContain('아직 연동되지')
  })

  it('사유가 다르므로 요약 줄도 따로 선다', () => {
    const lines = deadInstanceLines([
      { name: 'NXT 계좌', brokerType: 'nxt' },
      { name: 'KB 계좌', brokerType: 'kb', brokerName: 'KB증권' },
      { name: '키움 계좌', brokerType: 'kiwoom' },
    ])
    expect(lines).toHaveLength(2)
    expect(lines.flatMap((l) => l.names)).toEqual(['NXT 계좌', 'KB 계좌'])
  })

  it('이름이 비면 정식 명칭으로 대신한다 — 빈 칸을 만들지 않는다', () => {
    const lines = deadInstanceLines([{ name: '  ', brokerType: 'nxt' }])
    expect(lines[0].names).toEqual(['넥스트레이드 (NXT)'])
  })
})

describe('deadInstanceNotice — 해외주식 어댑터 0건 (IBKR·Schwab·TD · 2026-09-10)', () => {
  it('세 계좌 전부 ⛔ 로 갈리고 [시작] 이 잠긴다 — 어드민이 「매매 안 됨」이라 세는 그 계좌다', () => {
    for (const id of US_STOCK_NO_ADAPTER_BROKER_IDS) {
      const n = deadInstanceNotice({ brokerType: id })
      expect(n).not.toBeNull()
      expect(n!.mark).toBe(DEAD_INSTANCE_MARK)
      expect(isDeadInstance({ brokerType: id })).toBe(true)
    }
  })

  it('★없는 방식을 두고 「그것도 안 됩니다」라 하지 않는다★ 해외주식에는 OCX 가 없다', () => {
    const us = deadInstanceNotice({ brokerType: 'ibkr' })!
    const kr = deadInstanceNotice({ brokerType: 'kb' })!
    expect(kr.text).toContain('OCX')      // 국내주식은 그 경로가 실재한다
    expect(us.text).not.toContain('OCX')  // 해외주식은 없다 — 적으면 거짓말이다(§178)
    expect(us.text).not.toContain('HTS')
  })

  it('[시작] 을 눌렀을 때 실제로 나는 일을 갈래대로 적는다 (실계좌=시작 실패)', () => {
    const us = deadInstanceNotice({ brokerType: 'schwab' })!
    // ★없는 이름을 가리키지 않는다 (2026-09-20 · 조각 ʷʳᵈ-a⁵ᵃ′)★ 여태 이 갈래만
    //   「증권사 연결 실패」라 적었는데 그 글자는 PC·폰 어느 화면에도 0곳이다.
    //   백엔드가 이 갈래에 내는 답은 국내 갈래와 **같은 한 가지**(`status:'error'`)다.
    expect(us.text).toContain(`「${START_FAIL_NAME}」 로 시작하는 빨간 알림으로 되돌아오고`)
    expect(us.buttonTitle).toContain(`「${START_FAIL_NAME}」 로 시작하는 빨간 알림으로 되돌아옵니다`)
    expect(us.text).not.toContain('증권사 연결 실패')
    expect(us.buttonTitle).not.toContain('증권사 연결 실패')
    // 국내 갈래의 「상태만 실행중으로 바뀐다」를 그대로 가져다 쓰지 않는다
    expect(us.text).not.toContain('상태만 「실행중」으로 바뀔 뿐')
  })

  it('★고지가 가리키는 이름은 PC 가 실제로 띄우는 그 글자다 (조각 ʷʳᵈ-a⁵ᵃ″)★', () => {
    // ★왜 이렇게 되짚나★ 문구만 고치고 화면을 안 고치면 또 갈린다 — 그래서
    //   실제 토스트를 만드는 판정(`instanceStartVerdict`)에서 글자를 읽어 대조한다.
    //   PC 의 그 자리는 토스트라 «제목» 이 없다(`toastError(verdict.text)` 한 줄).
    const shown = instanceStartVerdict({ status: 'error' }).text
    expect(shown.startsWith(START_FAIL_NAME)).toBe(true)
    expect(START_FAIL_NAME).toBe(INSTANCE_START_FAIL_LEAD)

    // 이 이름을 짚는 세 자리 전부가 그 글자여야 한다.
    for (const id of [...US_STOCK_NO_ADAPTER_BROKER_IDS, 'yuanta', 'kb', 'nxt']) {
      const n = deadInstanceNotice({ brokerType: id })!
      expect(n.text, id).toContain(START_FAIL_NAME)
      // ★폰의 Alert 제목을 PC 에 베끼지 않는다★ PC 에서 「시작 실패」가 뜨는 곳은
      //   봇 패널(`WildSniperPanel`)이라 계좌와 상관없는 화면이다 — 고객이 그 글자를
      //   찾아 들어가면 제 계좌가 아닌 봇 화면에 닿는다.
      expect(n.text, id).not.toContain('「시작 실패」')
      expect(n.buttonTitle, id).not.toContain('「시작 실패」')
    }
  })

  it('갈 곳을 지어내지 않는다 — 백엔드가 400 으로 적어 주는 그 둘만 안내한다', () => {
    const t = deadInstanceNotice({ brokerType: 'tdameritrade' })!.text
    expect(t).toContain('Alpaca')
    expect(t).toContain('한국투자 해외주식(KIS)')
  })

  it('이름은 백엔드 표기를 그대로 옮겼다 — 내부 id 가 그대로 나가지 않는다', () => {
    expect(deadInstanceNotice({ brokerType: 'ibkr' })!.text.startsWith('인터랙티브 브로커스 는 ')).toBe(true)
    expect(deadInstanceNotice({ brokerType: 'schwab' })!.text.startsWith('Charles Schwab 는 ')).toBe(true)
    expect(deadInstanceNotice({ brokerType: 'tdameritrade' })!.text.startsWith('TD Ameritrade 는 ')).toBe(true)
  })

  it('대소문자·공백이 섞여도 같은 판정이다', () => {
    expect(isDeadInstance({ brokerType: ' IBKR ' })).toBe(true)
    expect(isDeadInstance({ brokerType: 'TDAmeritrade' })).toBe(true)
  })

  it('되는 해외주식은 한 곳도 막지 않는다 (회귀 방지)', () => {
    for (const id of ['alpaca', 'kis_us']) {
      expect(deadInstanceNotice({ brokerType: id })).toBeNull()
    }
  })

  it('사유가 다르므로 요약 줄도 국내 미연동과 따로 선다', () => {
    const lines = deadInstanceLines([
      { name: 'IBKR 계좌', brokerType: 'ibkr' },
      { name: 'Schwab 계좌', brokerType: 'schwab' },
      { name: 'KB 계좌', brokerType: 'kb', brokerName: 'KB증권' },
    ])
    // IBKR·Schwab 은 문장이 서로 달라(이름이 들어간다) 각각 서고, KB 는 또 따로다
    expect(lines).toHaveLength(3)
    expect(lines.flatMap((l) => l.names)).toEqual(['IBKR 계좌', 'Schwab 계좌', 'KB 계좌'])
  })
})
