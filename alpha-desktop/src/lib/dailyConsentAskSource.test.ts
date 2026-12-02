// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
/**
 * 「오늘의 매매 동의」로 **막는 자리는 동의를 줄 창도 함께 열어야 한다.**
 *
 * ★왜 이 규칙이 있나 — 고객이 실제로 갇혔던 자리다★
 * `getDailyConsent().consentedToday` 가 `false` 면 등록을 거절하는 자리가 둘이다
 * (`AIRecommendations` · `StrategyForm`). 종전에는 거절 토스트가
 * 「프로그램 시작 시 동의 후 진행하세요」라고만 했는데, 그 말대로 하려면
 * **프로그램을 껐다 켜는 수밖에** 없었다 — 창이 마운트 때 한 번만 떴기 때문이다.
 * `8aa88cbf2` 로 창이 스스로 오게 됐지만 그 타이머는 60초에 한 번이라,
 * 막힌 고객은 여전히 **최대 1분**을 아무 창도 없이 기다린다.
 *
 * ★이 테스트가 필요한 이유★ 「막기만 하고 창을 안 연다」는 tsc 도 vitest 도
 * 잡지 못한다 — 타입도 맞고 화면도 정상으로 그려진다. 드러나는 자리는 동의를
 * 아직 안 한 고객이 등록을 누르는 그 순간뿐이다. 그러니 소스에서 직접 센다.
 *
 * 통과 조건은 하나다 — `consentedToday` 로 거절하는 파일은 전부
 * `askDailyConsent` 를 함께 부른다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'

const SRC = join(__dirname, '..')

/** 판정을 «쓰는» 자리만 센다 — `lib/consent.ts` 의 선언·주석은 제외된다. */
const GATE = /getDailyConsent\(\)\.consentedToday/

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) { walk(p, out); continue }
    if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p)
  }
  return out
}

describe('동의로 막는 자리는 동의창도 연다', () => {
  const files = walk(SRC)
    .map((p) => ({ rel: p.slice(SRC.length + 1), text: readFileSync(p, 'utf-8').replace(/\r\n/g, '\n') }))
  const gates = files.filter((f) => GATE.test(f.text))

  it('소스를 실제로 읽었다(0건을 통과로 읽지 않는다)', () => {
    expect(files.length).toBeGreaterThan(100)
    // 막는 자리는 둘이다. 줄면 게이트가 사라진 것이니 이 테스트도 함께 깨져야 한다.
    expect(gates.length).toBeGreaterThanOrEqual(2)
  })

  it('모든 자리가 askDailyConsent 를 함께 부른다', () => {
    const bad = gates.filter((f) => !/askDailyConsent\(\)/.test(f.text)).map((f) => f.rel)
    expect(bad).toEqual([])
  })

  it('낡은 안내(프로그램을 껐다 켜라)를 다시 쓰지 않는다', () => {
    const bad = gates.filter((f) => /프로그램 시작 시 동의/.test(f.text)).map((f) => f.rel)
    expect(bad).toEqual([])
  })
})
