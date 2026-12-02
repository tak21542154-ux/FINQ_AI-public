/**
 * expo 패키지들이 «필요하다고 선언한 것» 이 실제로 깔려 있는가 (2026-09-16)
 *
 * ────────────────────────────────────────────────────────────────────────
 * 왜 필요한가 — 고객 화면이 «깨져 보이던» 진짜 이유
 * ────────────────────────────────────────────────────────────────────────
 * v1.0.4 를 실기기에서 열자 화면마다 이 배너가 떴다:
 *
 *   작업 중 오류가 나서 멈췄습니다 — Call to function
 *   'ExpoAsset.downloadAsync' has been rejected.
 *   → Caused by: Module 'expo.modules.interfaces.filesystem.AppDirectories'
 *     not found. Are you sure all modules are linked correctly?
 *
 * 그리고 아이콘이 있어야 할 자리가 전부 **빈 동그라미**로 남았다(아이콘 폰트를
 * 내려받다 실패한 것이다). 고객 눈에는 「앱이 깨졌다」로 보인다.
 *
 * 원인은 `expo` 패키지가 `dependencies` 에 적어 둔 `expo-file-system` 과
 * `expo-keep-awake` 가 **node_modules 에 없던 것**이었다. 우리 앱 코드는 그 둘을
 * 한 줄도 직접 부르지 않는다 — 라이브러리가 부르기 때문에 소스를 아무리 뒤져도
 * 안 나온다. `expo-doctor` 도 18/18 통과라고 했다(런타임에만 쓰여 검사 대상이 아니다).
 *
 * ★왜 여태 아무도 몰랐나★ v1.0.3 까지는 앱이 **시작하자마자 죽어서** 이 지점에
 * 닿지도 못했다. 크래시를 고치고 나서야 드러난 잠복 결함이다. 앞으로도 같은 일이
 * 생길 수 있다 — node_modules 는 지웠다 깔았다 하는 사이 조용히 이가 빠진다.
 *
 * ★tsc·vitest·build 는 이걸 못 잡는다★ 타입도 맞고 번들도 만들어진다. 깨지는 것은
 * **기기에서 네이티브 모듈을 찾을 때**뿐이라, 테스트로 잡으려면 이렇게 «선언과 실제»
 * 를 대조하는 수밖에 없다.
 */
import { describe, expect, it, vi } from 'vitest'

// ★이 파일의 문턱을 60초로 둔다(2026-09-20 · 조각 ᵍᵃᵗᵉ)★
//   이 시험은 `node_modules` 를 **통째로 훑어** 깔린 패키지를 센다. 의존이 늘어날수록
//   길어져 vitest 기본 문턱 5초에 걸렸다 — 2026-09-20 전수에서 실제로 둘 다 걸렸다.
//   ★전역을 늘리지 않는다★ 그러면 정말로 «멈은» 시험을 못 잡는다.
vi.setConfig({ testTimeout: 60000 })

import { existsSync, readFileSync, readdirSync } from 'fs'
import { join, resolve } from 'path'

const ROOT = resolve(__dirname, '../..')
const NM = join(ROOT, 'node_modules')

/** node_modules 에 실제로 깔린 패키지 이름 전부(@scope/name 포함). */
function installedPackages(): Set<string> {
  const out = new Set<string>()
  for (const entry of readdirSync(NM)) {
    if (entry.startsWith('.')) continue
    const p = join(NM, entry)
    if (entry.startsWith('@')) {
      // @expo/vector-icons 처럼 한 겹 더 들어간다
      let subs: string[] = []
      try { subs = readdirSync(p) } catch { continue }
      for (const s of subs) {
        if (existsSync(join(p, s, 'package.json'))) out.add(`${entry}/${s}`)
      }
    } else if (existsSync(join(p, 'package.json'))) {
      out.add(entry)
    }
  }
  return out
}

/** 깔린 expo 패키지들이 `dependencies` 로 요구하는 expo 패키지 목록. */
function requiredExpoDeps(): Map<string, string[]> {
  const need = new Map<string, string[]>()
  for (const name of installedPackages()) {
    if (!(name.startsWith('expo') || name.startsWith('@expo/'))) continue
    let pkg: { name?: string; dependencies?: Record<string, string> }
    try {
      pkg = JSON.parse(readFileSync(join(NM, name, 'package.json'), 'utf-8'))
    } catch { continue }
    for (const dep of Object.keys(pkg.dependencies ?? {})) {
      if (!dep.startsWith('expo')) continue
      need.set(dep, [...(need.get(dep) ?? []), pkg.name ?? name])
    }
  }
  return need
}

describe('expo 의존성이 «선언한 대로» 깔려 있는가', () => {
  it('node_modules 를 실제로 읽는다', () => {
    // 0건이면 아래 검사가 «아무것도 안 재고» 통과한다.
    expect(installedPackages().size).toBeGreaterThan(50)
  })

  it('expo 패키지가 필수 의존으로 적은 것이 하나도 빠지지 않았다', () => {
    const installed = installedPackages()
    const missing = [...requiredExpoDeps().entries()]
      .filter(([dep]) => !installed.has(dep))
      .map(([dep, whos]) => `${dep} (← ${[...new Set(whos)].slice(0, 3).join(', ')} 가 요구)`)

    expect(missing,
      `\nexpo 패키지가 «필요하다» 고 적어 둔 것이 node_modules 에 없습니다:\n  ${missing.join('\n  ')}\n` +
      `\n앱은 빌드도 되고 테스트도 통과하지만, 기기에서 그 네이티브 모듈을 찾을 때\n` +
      `「Module '…' not found」로 터집니다. 실제로 v1.0.4 에서 아이콘이 전부\n` +
      `빈 동그라미가 되고 화면마다 오류 배너가 떴습니다.\n` +
      `\n고치는 법: npx expo install <위 패키지들>`,
    ).toEqual([])
  })

  it('★과거에 빠졌던 둘은 이름으로도 못박는다★', () => {
    // 일반 검사가 어떤 이유로 무력해져도 이 둘만은 반드시 걸리게 한다.
    // (2026-09-16 실제로 이 둘이 빠져 고객 화면이 깨졌다)
    const installed = installedPackages()
    expect(installed.has('expo-file-system'),
      'expo-file-system 이 없으면 ExpoAsset.downloadAsync 가 거절되고 아이콘이 안 뜬다').toBe(true)
    expect(installed.has('expo-keep-awake'),
      'expo-keep-awake 도 expo 가 필수로 요구한다').toBe(true)
  })
})

describe('검사기 자신이 «잡는지»', () => {
  it('없는 패키지를 요구하면 빠진 것으로 집는다', () => {
    const installed = new Set(['expo', 'expo-asset'])
    const need = new Map<string, string[]>([
      ['expo-asset', ['expo']],
      ['expo-file-system', ['expo']],   // ← 안 깔린 것
    ])
    const missing = [...need.entries()].filter(([d]) => !installed.has(d)).map(([d]) => d)
    expect(missing).toEqual(['expo-file-system'])
  })
})
