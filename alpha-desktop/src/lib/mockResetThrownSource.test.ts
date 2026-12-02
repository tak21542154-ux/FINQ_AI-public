// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
/**
 * PC 의 되돌리기 화면이 그 한 벌을 **실제로 지나는지** 소스로 못박는다
 * (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ).
 *
 * ★폰에서 실제로 갈라졌던 결함이다★ 폰은 한 화면만 고치고 다른 화면을 못 세서
 * 같은 끊김에 두 화면이 서로 다른 말을 했다(`f2c7699f1`). PC 는 지금 부르는 곳이
 * 하나뿐이라(`grep resetMockInstance` = `UnifiedDashboard` 한 곳) 그 하나가
 * 한 벌을 지나는지와, 화면이 「초기화 실패」를 **직접 짓지 않는지**를 잰다.
 *
 * ★왜 소스 대조인가★ `UnifiedDashboard` 는 vitest 렌더 대상이 아니다. 문구·가름은
 * `mockResetThrown.test.ts` 가 순수 함수로 이미 재고 있다 — 여기서 재는 것은
 * **배선** 하나뿐이다.
 */
import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, it, expect } from 'vitest'

/** 주석을 벗긴 소스 — 설명 글이 규칙을 통과시키지 못하게. */
function codeOf(...parts: string[]): string {
  return readFileSync(join(__dirname, '..', ...parts), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
}

const DASHBOARD = codeOf('components', 'trading', 'UnifiedDashboard.tsx')

describe('되돌리기를 부르는 PC 화면 (소스 대조)', () => {
  it('★목록이 헛돌지 않는다★ — 이 화면이 정말 `resetMockInstance` 를 부른다', () => {
    expect(DASHBOARD).toContain('resetMockInstance(')
  })

  it('예외 갈래가 `mockResetThrownToast` 한 벌을 지난다', () => {
    expect(DASHBOARD).toContain('mockResetThrownToast(')
  })

  it('화면이 「초기화 실패」를 직접 짓지 않는다', () => {
    // 앞말은 `MOCK_RESET_FAIL_PREFIX` 가 정한다 — 서버가 **사유를 준 회에만** 붙는다.
    // 화면이 직접 적으면 「모르는 회」에도 그 말이 붙는다(그것이 이 결함이었다).
    expect(DASHBOARD).not.toContain('초기화 실패')
  })
})

describe('되돌린 뒤 남는 숫자 (소스 대조 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′)', () => {
  it('두 갈래 모두 `mockResetClearsStale` 한 벌을 지난다', () => {
    // 한쪽만 배선되면 «모르는 회» 나 «되돌린 회» 중 한쪽에 옛 숫자가 그대로 남는다.
    const hits = DASHBOARD.match(/mockResetClearsStale\(/g) || []
    expect(hits.length).toBe(2)
  })

  it('화면이 되돌린 잔고 숫자를 직접 적지 않는다', () => {
    // 10,000,000 은 백엔드가 쥔 값이다 — 화면이 적으면 재지 않은 금액을 짓는 것이다.
    expect(DASHBOARD).not.toContain('10_000_000')
    expect(DASHBOARD).not.toContain('10000000')
  })

  it('★종전 전제가 사라졌다★ — 「폴링이 다시 채운다」로 끝내지 않는다', () => {
    expect(DASHBOARD).toContain('clearResetStale(')
  })
})

/**
 * ★«어디를 보나» 가 계좌 상태로 갈리려면 화면이 그 값을 넘겨야 한다
 * (2026-09-20, 조각 ᵈʳᵛ-a⁵)★
 *
 * 멈춘 계좌의 「평가금액」 칸은 스냅샷 엔진이 안 돌아 영영 안 채워진다
 * (`instance_sync_engine.py:620` — 대상이 `running`·`paused` 뿐). 그 갈래는
 * 순수함수가 이미 재지만, 화면이 `isRunning` 을 **안 넘기면** 전부 «모름» 으로
 * 떨어져 고객은 종전처럼 막다른 안내를 받는다 — 배선을 여기서 못박는다.
 */
describe('계좌 상태를 «모름» 갈래로 넘긴다 (소스 대조 · 조각 ᵈʳᵛ-a⁵)', () => {
  it('두 갈래(답 받음·예외) 모두 `isRunning` 을 실어 보낸다', () => {
    expect(DASHBOARD).toContain('mockResetVerdict(await resetMockInstance(backendId), isRunning)')
    expect(DASHBOARD).toContain('mockResetThrownToast(e, isRunning)')
  })

  it('화면이 「평가금액」 안내 문장을 직접 짓지 않는다', () => {
    // 칸 이름은 `MOCK_RESET_BALANCE_CELL` 한 벌이 쥔다 — 화면이 적으면 갈린다.
    expect(DASHBOARD).not.toContain('칸을 확인해 주세요')
  })
})
