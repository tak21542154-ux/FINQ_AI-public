// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
/**
 * `window.prompt` 는 이 앱에서 «항상 던진다» — 소스에 남아 있으면 안 된다.
 *
 * ★왜 있나 — 2026-09-07 실측(추측 0건)★ Electron 31 이 렌더러에 심는
 * `./lib/renderer/window-setup.ts` 가
 *   window.prompt = function () { throw new Error("prompt() is and will not be supported.") }
 * 를 **무조건** 넣고, contextIsolation 이 켜져 있으면
 *   overrideGlobalValueFromIsolatedWorld(["prompt"], window.prompt)
 * 로 우리 React 가 도는 격리 월드에도 같은 것을 덮어쓴다
 * (`node_modules/electron/dist/electron.exe` 안의 번들에서 그대로 읽었다.
 *  이 앱은 `electron/main.ts:332` 가 `contextIsolation: true`).
 *
 * ★이 테스트가 필요한 이유★ vitest 는 happy-dom 에서 돈다 — 거기에는 prompt 가
 * 있다. 그래서 `window.prompt` 를 쓴 코드는 **테스트를 통과한 채 배포되고**,
 * 고객 화면에서만 조용히 죽는다(onClick 이 async 면 예외가 삼켜져 토스트조차
 * 안 뜬다). 실제로 [정정] 버튼이 그렇게 나갔다. 환경이 다른 것을 테스트가 못
 * 잡으니, 소스에 그 호출이 있는지를 직접 센다.
 *
 * ★alert·confirm 은 대상이 아니다★ Electron 이 지원한다(미체결 표의 [취소] 가
 * 쓰는 그 경로다). 여기서 막는 것은 prompt 하나다.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'

const SRC = join(__dirname, '..')

function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) { out.push(...sourceFiles(full)); continue }
    if (!/\.tsx?$/.test(name)) continue
    if (/\.test\.tsx?$/.test(name)) continue // 테스트 자신은 센 대상이 아니다
    out.push(full)
  }
  return out
}

describe('Electron 에서 던지는 window.prompt 가 소스에 없다', () => {
  const files = sourceFiles(SRC)

  it('셀 파일이 실제로 있다(빈 목록을 통과로 읽지 않는다)', () => {
    expect(files.length).toBeGreaterThan(50)
  })

  it('window.prompt / globalThis.prompt 호출이 0건이다', () => {
    const hits: string[] = []
    for (const f of files) {
      const text = readFileSync(f, 'utf-8')
      text.split('\n').forEach((line, i) => {
        // 주석에 적어 둔 설명까지 잡으면 이 결함을 기록해 둘 수가 없다.
        const code = line.replace(/^\s*(\/\/|\*).*$/, '')
        if (/\b(?:window|globalThis|self)\s*\.\s*prompt\s*\(/.test(code)) {
          hits.push(`${f}:${i + 1}`)
        }
      })
    }
    expect(hits).toEqual([])
  })
})
