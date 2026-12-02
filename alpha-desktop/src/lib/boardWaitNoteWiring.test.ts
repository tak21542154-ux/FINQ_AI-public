// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다
//   (`supportOpenPostWiring.test.ts` 와 같은 이유).
/**
 * 「게시판 대기 줄」이 **3단계(계좌 설정)에도 걸려 있는가**
 * (2026-09-20, 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵇ)
 *
 * ★왜 소스로 재는가★ 이 저장소에는 `@testing-library/react` 가 없어 화면을 띄울 수
 * 없다(`AppErrorBoundary.test.tsx` 와 같은 벽). 문장 자체는 순수 함수
 * (`crashBoardLoginWaitNote`)가 표로 못박혀 있지만, **화면이 그 값을 안 넘기면**
 * 고객이 보는 것은 종전 그대로다 — 타입도 린트도 빨개지지 않는다.
 * 그래서 그리는 조건과 넘기는 값을 여기서 직접 대조한다.
 *
 * ★2단계를 빼는 것도 함께 잰다★ 그쪽은 카드 칸에 스크롤이 안 걸린 자리라
 * (`screens/LoginScreen.tsx` 의 `loginStep === 2 ? '' : ' max-h-…overflow-y-auto'`)
 * 여기서 높이를 더하면 1280×720 에서 본문이 잘린다. 조건을 `loginStep !== 2` 로
 * 적어 두지 않으면 다음 회차가 무심코 전 단계에 켤 수 있다.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'

const login = readFileSync(resolve(__dirname, '..', 'screens', 'LoginScreen.tsx'), 'utf-8')

describe('LoginScreen 배선 — 게시판 대기 줄이 2단계만 빼고 그려진다', () => {
  it('그리는 조건이 «1단계만» 이 아니다', () => {
    expect(login).toContain('supportBoardPending && loginStep !== 2')
    expect(login).not.toContain('supportBoardPending && loginStep === 1')
  })

  it('2단계는 여전히 빠져 있다 — 그 칸은 스크롤이 안 걸린 자리다', () => {
    expect(login).toContain("loginStep === 2 ? '' : ' max-h-[calc(100%_-_12rem)] overflow-y-auto'")
  })

  it('3단계라는 사실을 순수 함수에 넘긴다 — 화면이 문장을 짓지 않는다', () => {
    expect(login).toContain('atAccountSetup: loginStep === 3')
    // 문장을 화면에서 짓지 않는다(어휘 한 벌).
    expect(login).not.toContain('증권사 연동까지 마치셨습니다')
  })
})
