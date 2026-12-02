import { describe, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'fs'
import { join, resolve } from 'path'
import {
  hiddenTabNames,
  hiddenTabsWithoutEntry,
  hiddenTabsWithoutEntryIn,
  tabEntryPattern,
} from './hiddenTabEntry'

// ★이 파일의 문턱을 60초로 둔다(2026-09-20 · 조각 ᵍᵃᵗᵉ)★
//   이 시험들은 `app/`·`src/` 트리를 **통째로 읽어** 한 덩이로 잇는다. 화면이 늘어날수록
//   길어져 vitest 기본 문턱 5초에 산발적으로 걸렸고(전수 회마다 2~4건), 그때마다 폰
//   커밋 게이트가 빨개졌다. ★전역을 늘리지 않는다★ 그러면 정말로 «멎은» 시험을 못 잡는다 —
//   소스트리를 훑는 이 파일들에만 준다.
vi.setConfig({ testTimeout: 60000 })


const ROOT = resolve(__dirname, '../..')
const LAYOUT = join(ROOT, 'app', '(tabs)', '_layout.tsx')

/**
 * `app/` · `src/` 아래 모든 화면·모듈 소스를 **하나씩** 내놓는다(레이아웃 자신은 뺀다).
 * ★한 덩이로 잇지 않는다(2026-09-27 · 조각 ᵍᵃᵗᵉ-ᵉⁿᵗʳʸ²⑲)★ 756 파일 · 7.3MB 를
 * 이어 붙이던 종전 꼴이 전수와 겹치면 문턱 60초에도 걸렸다. 게으른 생성기라 문을
 * 다 찾으면 그 자리에서 읽기를 멈춘다 — 판정은 한 글자도 안 바뀐다.
 */
function* appSourceFiles(): Generator<string> {
  const walk = function* (dir: string): Generator<string> {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e)
      if (statSync(p).isDirectory()) {
        yield* walk(p)
      } else if (/\.tsx?$/.test(e) && p !== LAYOUT) {
        yield readFileSync(p, 'utf-8')
      }
    }
  }
  yield* walk(join(ROOT, 'app'))
  yield* walk(join(ROOT, 'src'))
}

describe('hiddenTabNames', () => {
  it('`href: null` 인 화면만 집는다 — 탭바에 서는 화면은 안 집는다', () => {
    const src = `
      <Tabs.Screen name="index" options={{ title: '홈' }} />
      <Tabs.Screen name="instances" options={{ href: null }} />
    `
    expect(hiddenTabNames(src)).toEqual(['instances'])
  })

  it('지금 숨겨진 넷을 실제 레이아웃에서 읽어 낸다', () => {
    expect(hiddenTabNames(readFileSync(LAYOUT, 'utf-8'))).toEqual([
      'instances',
      'scheduled',
      'sniper',
      'crypto-home',
    ])
  })
})

describe('tabEntryPattern', () => {
  it('실제로 «보내는» 자리만 문으로 센다', () => {
    expect(tabEntryPattern('crypto-home').test("router.push('/(tabs)/crypto-home' as any)")).toBe(true)
    // 낱말을 못박지 않는다 — `replace` 로 보내도 문이다.
    expect(tabEntryPattern('crypto-home').test("router.replace('/(tabs)/crypto-home')")).toBe(true)
  })

  it('★경로를 적어 둔 주석은 문이 아니다★ 이 파일이 잡으려는 결함이 그 꼴이다', () => {
    expect(tabEntryPattern('crypto-home').test("// '/(tabs)/crypto-home' 로 들어간다")).toBe(false)
    // 이름이 겹쳐 보이는 다른 라우트를 제 문으로 세지 않는다.
    expect(tabEntryPattern('crypto-home').test("router.push('/(tabs)/crypto-home-x')")).toBe(false)
  })
})

describe('hiddenTabsWithoutEntry', () => {
  it('★숨긴 화면에는 들어가는 문이 반드시 있어야 한다★ 폰 전체를 읽어 센다', () => {
    // 2026-09-14 이전에는 이 표에 `crypto-home` 이 들어 있었다 —
    // 다 만들어 놓고 문이 없어 고객이 열 수 없던 화면이다.
    expect(hiddenTabsWithoutEntryIn(readFileSync(LAYOUT, 'utf-8'), appSourceFiles())).toEqual([])
  })

  it('문을 떼면 깨진다 — 이 테스트가 실제로 무언가를 재고 있다는 증거', () => {
    const layout = '<Tabs.Screen name="crypto-home" options={{ href: null }} />'
    expect(hiddenTabsWithoutEntry(layout, '아무 화면도 이 경로를 밀지 않는다')).toEqual(['crypto-home'])
  })
})

describe('hiddenTabsWithoutEntryIn — 파일을 «하나씩» 받는 꼴', () => {
  const layout = [
    '<Tabs.Screen name="crypto-home" options={{ href: null }} />',
    '<Tabs.Screen name="sniper" options={{ href: null }} />',
  ].join('\n')

  it('문이 뒤쪽 파일에 있어도 찾는다 — 이어 붙이던 종전과 같은 답이다', () => {
    const files = [
      '// 여기에는 아무 문도 없다',
      "router.push('/(tabs)/crypto-home' as any)",
      "router.replace('/(tabs)/sniper')",
    ]
    expect(hiddenTabsWithoutEntryIn(layout, files)).toEqual([])
    // 같은 소스를 한 덩이로 이어 줘도 답이 같다(판정은 한 벌이다).
    expect(hiddenTabsWithoutEntry(layout, files.join('\n'))).toEqual([])
  })

  it('★파일 경계를 «넘어» 맞지 않는다 — 이어 붙이던 종전 꼴이 가진 거짓 갈래다★', () => {
    // 앞 파일이 `router.push(` 로 끝나고 뒤 파일이 그 경로로 시작하는 꼴.
    // 이어 붙이면 꼴의 `\s*` 가 줄바꿈을 먹어 **없는 문을 있다고** 말한다(§178).
    const head = 'router.push('
    const tail = "'/(tabs)/crypto-home')"
    expect(hiddenTabsWithoutEntryIn(layout, [head, tail, "router.push('/(tabs)/sniper')"]))
      .toEqual(['crypto-home'])
    // 종전 꼴로 재면 그 거짓이 그대로 드러난다 — 그래서 나눠 받는 쪽이 옳다.
    expect(hiddenTabsWithoutEntry(layout, [head, tail, "router.push('/(tabs)/sniper')"].join('\n')))
      .toEqual([])
  })

  it('문을 다 찾으면 남은 파일을 더 읽지 않는다', () => {
    let read = 0
    const files = (function* () {
      for (const src of ["router.push('/(tabs)/crypto-home')", "router.push('/(tabs)/sniper')", 'x', 'y']) {
        read += 1
        yield src
      }
    })()
    expect(hiddenTabsWithoutEntryIn(layout, files)).toEqual([])
    expect(read).toBe(2)
  })
})
