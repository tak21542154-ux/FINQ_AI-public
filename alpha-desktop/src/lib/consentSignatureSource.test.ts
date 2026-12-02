// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
/**
 * 등록 페이로드의 `consent_signature` 는 **고정 문자열이면 안 된다.**
 *
 * ★왜 이 규칙이 있나 — 추측이 아니라 감사기록에 남는 글자 때문이다★
 * 이 값은 백엔드가 「법적 사전 동의」 증적으로 그대로 적는다
 * (`scheduled_strategy.py` 는 길이 2자 이상만 본다 — 내용은 안 본다).
 * 그래서 `consent_signature: '일일동의'` 라고 상수를 실으면 **고객이 오늘
 * 동의를 하지 않았어도 똑같은 글자가 나가** 감사기록에 「서명: 일일동의」로
 * 남는다 — 하지 않은 동의를 한 것처럼 적는 것이다. 실제로 등록 경로 다섯 중
 * 셋(`RegisterConfirmModal` · `ImageProposeModal` · `ScheduledStrategyPanel`)이
 * 그 상수를 싣고 있었다.
 *
 * ★이 테스트가 필요한 이유★ 상수를 다시 써 넣어도 tsc 도 vitest 도 통과한다 —
 * 타입이 같은 `string` 이고, 백엔드도 길이만 보므로 거절하지 않는다. 틀린 것이
 * 드러나는 자리는 분쟁이 났을 때의 감사기록뿐이라 화면 테스트로는 못 잡는다.
 * 그러니 소스에 그 형태가 있는지를 직접 센다.
 *
 * 통과 조건은 하나다 — `consent_signature` 를 싣는 모든 자리가
 * `lib/consent.ts` 의 `consentSignature()` 한 벌을 부른다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'

const SRC = join(__dirname, '..')

/**
 * ★타입 선언이 아니라 «싣는 자리» 만 센다★ `api/backend.ts` 의
 * `consent_signature: string` 은 보내는 값이 아니라 껍데기의 필드 이름이고,
 * `lib/consent.ts` 안의 것은 주석이다. 객체 리터럴의 속성 줄은 뒤에 쉼표가
 * 붙으므로 그것으로 가른다.
 */
const PROP = /^\s*consent_signature:\s*(.+),$/

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) { walk(p, out); continue }
    if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p)
  }
  return out
}

describe('consent_signature 는 고정 문자열이 아니다', () => {
  const files = walk(SRC)
  // 파일마다 CRLF 를 먼저 떼고 센다 — 이 저장소 파일은 `\r\n` 이다.
  const senders = files
    .map((p) => ({ rel: p.slice(SRC.length + 1), lines: readFileSync(p, 'utf-8').replace(/\r\n/g, '\n').split('\n') }))
    .map((f) => ({ ...f, hits: f.lines.map((l, i) => ({ l, i })).filter((x) => PROP.test(x.l)) }))
    .filter((f) => f.hits.length > 0)

  it('소스를 실제로 읽었다(0건을 통과로 읽지 않는다)', () => {
    expect(files.length).toBeGreaterThan(100)
    // 등록 경로는 다섯이다. 줄면 화면이 옮겨 간 것이니 이 테스트도 함께 깨져야 한다.
    expect(senders.reduce((n, f) => n + f.hits.length, 0)).toBeGreaterThanOrEqual(5)
  })

  it('모든 자리가 consentSignature() 를 부른다', () => {
    const bad: string[] = []
    for (const f of senders) {
      for (const { l, i } of f.hits) {
        const value = (l.match(PROP) as RegExpMatchArray)[1].trim()
        if (value !== 'consentSignature()') bad.push(`${f.rel}:${i + 1} — ${l.trim()}`)
      }
    }
    expect(bad).toEqual([])
  })

  it('싣는 파일은 모두 lib/consent 에서 그 함수를 가져온다', () => {
    const missing = senders
      .filter((f) => !f.lines.some((l) => /^import .*\bconsentSignature\b.*lib\/consent'$/.test(l)))
      .map((f) => f.rel)
    expect(missing).toEqual([])
  })
})
