/**
 * 「이 전략이 언제 끝나는가」를 **돌고 있는 전략을 보여 주는 PC 화면**이 말하는지 —
 * 배선 시험 (2026-10-14 · 조각 ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊀)
 *
 * ★왜 소스를 읽어 재나★ 형제 `scheduledExitReasonWiring.test.ts` 와 같은 부류다 —
 * 「서버는 진작부터 내려주고 있었고 그리는 곳이 모자랐다」. 서버는 조회마다
 * `expires_at` 을 함께 내려주고(`routes/scheduled_strategy.py` `_to_dict` · 컬럼이
 * `nullable=False` 라 등록된 전략에는 언제나 있다) 폰 카드는 「만료 09/30 15:30 KST」
 * 를 적는데, PC 에서 그 값을 쓰는 두 자리는 **멈춘 전략**(`scheduledPausedExpiry`)
 * 에만 열렸다 — 돌고 있는 전략에는 0픽셀이었다.
 * 순수 함수 시험(`scheduledExpiresLabel.test.ts`)만으로는 그 자리가 다시 빠져도
 * 초록불이 뜬다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** `recv` 는 그 화면이 줄을 쥔 이름이다 — 목록·예약매매 카드는 `s`, 전략 상세는 `selected` 다. */
const SCREENS = [
  { name: 'StrategyRunList', path: '../components/trading/StrategyRunList.tsx', recv: 's' },
  { name: 'StrategyPanel', path: '../components/trading/StrategyPanel.tsx', recv: 'selected' },
  //: 예약매매 패널의 **진행 중 카드** — 이 패널이 `expires_at` 을 쥔 자리는 여태
  //:   일시정지 카드 하나(`scheduledPausedExpiry`)뿐이라 돌고 있는 회에 한 줄이 비었다.
  { name: 'ScheduledStrategyPanel', path: '../components/trading/ScheduledStrategyPanel.tsx', recv: 's' },
] as const

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('만료 시각 — 돌고 있는 전략을 그리는 PC 화면들이 같은 한 벌을 쓴다', () => {
  for (const { name, path, recv } of SCREENS) {
    it(`${name} 은 그 꼴 한 벌을 부른다`, () => {
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(path)).toContain("/lib/scheduledFailAt'")
      expect(body(read(path))).toContain(`scheduledExpiresLabel(${recv}.expires_at)`)
    })

    it(`${name} 은 KST 표기를 여기서 다시 짓지 않는다`, () => {
      //: 두 벌로 적으면 같은 전략을 두 기기로 본 고객이 서로 다른 시각을 읽는다.
      const b = body(read(path))
      expect(b).not.toContain("timeZone: 'Asia/Seoul'")
      expect(b).not.toContain('Intl.DateTimeFormat')
    })

    it(`${name} 은 값이 없으면 0픽셀이다 — 폰의 '-' 를 베끼지 않는다`, () => {
      //: 컬럼이 `nullable=False` 라 「만료가 없다」는 사실이 아니다. 말표는 빈
      //:   문자열을 주므로 `!!` 한 글자가 침묵을 결정한다.
      expect(body(read(path))).toContain('!!scheduledExpiresLabel(')
    })

    it(`${name} 은 「만료」 라는 같은 낱말을 쓴다`, () => {
      //: 폰 카드가 쓰는 그 글자다 — 「유효기간」(등록 폼의 입력칸 이름)과 섞지 않는다.
      const b = body(read(path))
      const at = b.indexOf('scheduledExpiresLabel(')
      expect(at).toBeGreaterThan(0)
      expect(b.slice(at, at + 400)).toContain('만료')
    })
  }

  it('StrategyPanel 은 **살아 있는 전략에만** 적는다 — 끝난 전략에 남은 날을 그리지 않는다', () => {
    const b = body(read('../components/trading/StrategyPanel.tsx'))
    //: 잣대는 이 패널의 이웃 여섯 줄이 쓰는 그 한 벌이고, 「전략」 목록의
    //:   `scheduledGroup(...) === 'active'` 와 같은 다섯이다(새 판정 0개).
    expect(b).toContain('!TERMINAL_STATUS.has(selected.status) && !!scheduledExpiresLabel(selected.expires_at)')
  })

  it('StrategyRunList 는 **살아 있는 전략에만** 적는다', () => {
    const b = body(read('../components/trading/StrategyRunList.tsx'))
    expect(b).toContain("scheduledGroup(s.status) === 'active' && !!scheduledExpiresLabel(s.expires_at)")
  })

  it('예약매매 패널은 그 줄을 **「진행 중」 카드 안**에 둔다 — 끝난 전략에 남은 날을 그리지 않는다', () => {
    //: 이 패널은 판정식 대신 **목록으로** 가른다 — `active_items` 는
    //:   `RUNNING_STATUSES` 넷이고(「전략」 목록의 `scheduledGroup(...) === 'active'`
    //:   와 같은 집합), 끝난 전략은 아래 「종료 내역」(`closed_items`)이 따로 그린다.
    //:   그래서 «어느 map 안에 있는가» 가 곧 판정이다. 자리가 아래 두 목록으로
    //:   흘러내리면 청산된 전략에 「만료 …」 가 서서 아직 남은 날이 있는 것처럼 읽힌다.
    const src = read('../components/trading/ScheduledStrategyPanel.tsx')
    const active = src.indexOf('active_items.map((s) => (')
    const paused = src.indexOf('paused_items.map((s) => {')
    const line = src.indexOf('만료 {scheduledExpiresLabel(s.expires_at)}')
    expect(active).toBeGreaterThan(0)
    expect(paused).toBeGreaterThan(active)
    expect(line).toBeGreaterThan(active)
    expect(line).toBeLessThan(paused)
  })

  //: ── 쟀기 때문에 붙은 두 마디 (2026-10-14 · 조각 ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊂ · `_measure_expgrid.cjs`) ──
  //:   꼴이 읽힌 `09/30 15:30 KST` 는 두 자리에 **든다**(가장 좁은 회 — 큰글씨 145% ·
  //:   메인열 496px — 에서 라벨+값 186.7px / 칸 205px). 넘치는 것은 `scheduledExpiresLabel`
  //:   의 ⟪원문 폴백⟫ 이다 — 날짜로 못 읽히면 원문을 그대로 돌려주고(일부러 그렇게
  //:   두었다) `2026-09-30T15:30:00+00:00` 는 115% 부터 넘었다(+16.7 → 145% +86.1px).
  //:   ★그때 쪼개지는 것은 값이 아니라 ⟪라벨⟫ 이었다★ flex 항목은 `min-width:auto` 라
  //:   둘이 함께 줄고, 두 글자 한글이 먼저 「만」/「료」 로 위아래로 섰다(렌더 폭
  //:   30.1 → 15px). 고침은 ⟪라벨은 줄이지 않고 값만 접는다⟫ 두 마디뿐이다.
  for (const { name, path } of [
    { name: 'StrategyRunList', path: '../components/trading/StrategyRunList.tsx' },
    { name: 'StrategyPanel', path: '../components/trading/StrategyPanel.tsx' },
  ]) {
    it(`${name} 의 「만료」 라벨은 줄지 않는다 — 두 글자 한글이 「만」/「료」 로 쪼개지지 않게`, () => {
      const b = body(read(path))
      const at = b.indexOf('>만료<')
      expect(at).toBeGreaterThan(0)
      //: 라벨 span 그 자리에 `shrink-0` 이 함께 있어야 한다(없으면 flex 가 라벨부터 줄인다).
      expect(b.slice(b.lastIndexOf('<span', at), at)).toContain('shrink-0')
    })

    it(`${name} 의 만료 **값**은 접히되 한 글자도 가려지지 않는다`, () => {
      const b = body(read(path))
      //: 자를 ⟪라벨⟫ 에 댄다 — `scheduledExpiresLabel(` 의 첫 등장은 **그릴지 말지**
      //:   가르는 `!!` 게이트이고 span 안이 아니다(여기서 한 번 틀려 그 자리를 옮겼다).
      //:   값 span 은 라벨 바로 뒤에 선다.
      const at = b.indexOf('>만료<')
      expect(at).toBeGreaterThan(0)
      const span = b.slice(at, b.indexOf('scheduledExpiresLabel(', at))
      //: `min-w-0` 가 없으면 값이 min-content 아래로 못 줄어 라벨을 밀고,
      //:   `break-all` 이 없으면 띄어쓰기 0개인 ISO 원문이 접힐 자리를 못 찾는다.
      expect(span).toContain('min-w-0')
      expect(span).toContain('break-all')
    })
  }

  it('전략 상세는 그 줄을 「전략 파라미터」 격자 **위**에 둔다 — 아래 주석들이 가리키는 격자를 가르지 않는다', () => {
    const src = read('../components/trading/StrategyPanel.tsx')
    const header = src.indexOf('>전략 파라미터<')
    const line = src.indexOf('scheduledExpiresLabel(selected.expires_at)')
    const grid = src.indexOf('grid grid-cols-3 gap-x-3 gap-y-1')
    expect(header).toBeGreaterThan(0)
    expect(line).toBeGreaterThan(header)
    expect(grid).toBeGreaterThan(line)
  })
})

describe('진입 체결 시각 — 「전략」 목록이 ⟪언제부터 들고 있는가⟫ 를 말한다 (조각 ᵈʳᵛ-ᵉⁿᵗʳᶠˡᵈᵃᵗ)', () => {
  const LIST = '../components/trading/StrategyRunList.tsx'

  it('그 꼴 한 벌을 부른다 — 화면이 KST 표기를 다시 짓지 않는다', () => {
    expect(read(LIST)).toContain("/lib/scheduledFailAt'")
    const b = body(read(LIST))
    expect(b).toContain('scheduledFilledAtLabel(s.entry_filled_at)')
    //: 화면 안에서 날짜를 손수 빚지 않는다 — 폰·만료 줄과 한 글자라도 갈리면 끝이다.
    const at = b.indexOf('>진입<')
    expect(at).toBeGreaterThan(0)
    const row = b.slice(at, at + 400)
    expect(row).not.toContain('toLocale')
    expect(row).not.toContain('Asia/Seoul')
  })

  it('★모르면 0픽셀★ 값이 없으면 줄째 안 그린다 — 「-」 로 덮지 않는다', () => {
    const b = body(read(LIST))
    expect(b).toContain('{!!scheduledFilledAtLabel(s.entry_filled_at) && (')
  })

  it('같은 낱말 「진입」 을 쓰고, 바로 위 「만료」 와 같은 격자에 선다', () => {
    const b = body(read(LIST))
    const exp = b.indexOf('>만료<')
    const ent = b.indexOf('>진입<')
    expect(exp).toBeGreaterThan(0)
    //: 「만료」 **바로 다음** 이라 기존 다섯 칸이 한 픽셀도 안 밀린다.
    expect(ent).toBeGreaterThan(exp)
    //: 사이에 다른 격자 칸이 끼면 자리가 바뀐 것이다.
    expect(b.slice(exp, ent)).not.toContain('grid grid-cols-2')
  })

  it('라벨은 줄지 않고 값만 접힌다 — 형제 「만료」 줄이 쟀던 그 병을 같이 막는다', () => {
    const b = body(read(LIST))
    const at = b.indexOf('>진입<')
    //: 라벨에 `shrink-0` 이 없으면 긴 원문 폴백에서 「진」/「입」 으로 쪼개진다
    //:   (`_measure_expgrid.cjs` 가 「만」/「료」 에서 실제로 잡은 병이다).
    expect(b.slice(Math.max(0, at - 60), at)).toContain('shrink-0')
    const span = b.slice(at, b.indexOf('scheduledFilledAtLabel(', at))
    expect(span).toContain('min-w-0')
    expect(span).toContain('break-all')
  })
})

describe('진입 체결 시각 — 나머지 두 PC 화면도 같은 줄을 적는다 (조각 ᵈʳᵛ-ᵉⁿᵗʳᶠˡᵈᵃᵗ ㊀)', () => {
  //: 「전략」 목록만 적고 있었다(`149dcd82c`) — 같은 전략을 종목 탭으로 눌러 전략
  //:   **상세**로 보거나 예약매매 패널 「진행 중」 카드로 보면 그 줄이 **사라졌다**.
  //:   형제 「만료」 줄이 세 화면을 같은 순서로 채운 그 자리를 그대로 따른다.
  const REST = [
    { name: 'StrategyPanel', path: '../components/trading/StrategyPanel.tsx', recv: 'selected' },
    { name: 'ScheduledStrategyPanel', path: '../components/trading/ScheduledStrategyPanel.tsx', recv: 's' },
  ] as const

  for (const { name, path, recv } of REST) {
    it(`${name} 은 그 꼴 한 벌을 부른다 — 화면이 KST 표기를 다시 짓지 않는다`, () => {
      expect(read(path)).toContain("/lib/scheduledFailAt'")
      const b = body(read(path))
      expect(b).toContain(`scheduledFilledAtLabel(${recv}.entry_filled_at)`)
      expect(b).not.toContain("timeZone: 'Asia/Seoul'")
      expect(b).not.toContain('Intl.DateTimeFormat')
    })

    it(`${name} 은 값이 없으면 0픽셀이다 — 「-」 로 덮지 않는다`, () => {
      //: 아직 진입 전(`pending_entry`)은 `null` 이다 — 모르는 것과 「없다」는 다르다.
      expect(body(read(path))).toContain(`{!!scheduledFilledAtLabel(${recv}.entry_filled_at) && (`)
    })

    it(`${name} 은 「진입」 이라는 같은 낱말을 쓴다`, () => {
      //: 「전략」 목록·폰이 쓰는 그 글자다 — 「체결시각」 같은 새 낱말을 짓지 않는다.
      const b = body(read(path))
      const at = b.indexOf('scheduledFilledAtLabel(')
      expect(at).toBeGreaterThan(0)
      expect(b.slice(Math.max(0, at - 200), at + 200)).toContain('진입')
    })
  }

  it('전략 상세는 **상태로 거르지 않는다** — 청산된 전략도 ⟪언제 들어갔던 것인가⟫ 는 참이다', () => {
    //: 바로 위 「만료」 는 `TERMINAL_STATUS` 로 가른다(끝난 전략에 남은 날을 적으면
    //:   거짓이다). 이 줄은 반대다 — 그 잣대가 붙으면 청산된 전략의 실현손익·
    //:   「청산 사유」 옆에서 보유 기간이 사라져 한 매매가 설명되지 않는다.
    //:   「전략」 목록이 둔 그 잣대(= 잣대 0개)와 같은 한 벌이다.
    const b = body(read('../components/trading/StrategyPanel.tsx'))
    const at = b.indexOf('{!!scheduledFilledAtLabel(selected.entry_filled_at) && (')
    expect(at).toBeGreaterThan(0)
    expect(b.slice(Math.max(0, at - 120), at)).not.toContain('TERMINAL_STATUS')
  })

  it('전략 상세는 그 줄을 「만료」 **바로 아래**·「전략 파라미터」 격자 **위**에 둔다', () => {
    //: 격자 아래 아홉 칸에 붙은 주석 여섯이 전부 「바로 위 '…' 칸」 으로 그 격자를
    //:   가리킨다 — 사이에 끼우면 그 말이 틀린다. 그리고 `09/30 15:30 KST` 는
    //:   `grid-cols-3`(고정 300px 열에서 한 칸 ≈80px)에 못 든다.
    const src = read('../components/trading/StrategyPanel.tsx')
    const exp = src.indexOf('scheduledExpiresLabel(selected.expires_at)')
    const ent = src.indexOf('scheduledFilledAtLabel(selected.entry_filled_at)')
    const grid = src.indexOf('grid grid-cols-3 gap-x-3 gap-y-1')
    expect(exp).toBeGreaterThan(0)
    expect(ent).toBeGreaterThan(exp)
    expect(grid).toBeGreaterThan(ent)
  })

  it('전략 상세의 「진입」 라벨은 줄지 않고 값만 접힌다 — 형제 「만료」 줄이 쟀던 그 병', () => {
    const b = body(read('../components/trading/StrategyPanel.tsx'))
    const at = b.indexOf('>진입<')
    expect(at).toBeGreaterThan(0)
    expect(b.slice(b.lastIndexOf('<span', at), at)).toContain('shrink-0')
    const span = b.slice(at, b.indexOf('scheduledFilledAtLabel(selected.entry_filled_at)}</span>', at))
    expect(span).toContain('min-w-0')
    expect(span).toContain('break-all')
  })

  it('예약매매 패널은 그 줄을 **「진행 중」 카드 안**에 둔다 — 자리가 곧 판정이다', () => {
    //: 이 패널은 판정식이 아니라 **목록으로** 가른다. 아래 일시정지·종료 목록으로
    //:   흘러내리면 안 된다(「만료」 줄이 선 그 자리와 같은 한 벌의 근거다).
    const src = read('../components/trading/ScheduledStrategyPanel.tsx')
    const active = src.indexOf('active_items.map((s) => (')
    const paused = src.indexOf('paused_items.map((s) => {')
    const line = src.indexOf('진입 {scheduledFilledAtLabel(s.entry_filled_at)}')
    expect(active).toBeGreaterThan(0)
    expect(line).toBeGreaterThan(active)
    expect(line).toBeLessThan(paused)
  })
})
