import { describe, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'fs'
import { join, relative, resolve } from 'path'
import {
  ENTRY_EXEMPT,
  entryPattern,
  routesWithoutEntry,
  standaloneRoutes,
  stripComments,
} from './screenEntry'

// ★이 파일의 문턱을 60초로 둔다(2026-09-20 · 조각 ᵍᵃᵗᵉ)★
//   이 시험들은 `app/`·`src/` 트리를 **통째로 읽어** 한 덩이로 잇는다. 화면이 늘어날수록
//   길어져 vitest 기본 문턱 5초에 산발적으로 걸렸고(전수 회마다 2~4건), 그때마다 폰
//   커밋 게이트가 빨개졌다. ★전역을 늘리지 않는다★ 그러면 정말로 «멎은» 시험을 못 잡는다 —
//   소스트리를 훑는 이 파일들에만 준다.
vi.setConfig({ testTimeout: 60000 })

const ROOT = resolve(__dirname, '../..')
const APP = join(ROOT, 'app')

/** `app/` 아래 모든 파일의 상대경로(슬래시 기준). */
function appFiles(): string[] {
  const out: string[] = []
  const walk = (dir: string) => {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e)
      if (statSync(p).isDirectory()) walk(p)
      else out.push(relative(APP, p).split('\\').join('/'))
    }
  }
  walk(APP)
  return out
}

/**
 * 문을 찾을 소스 — `app/` · `src/` 전부, ★주석을 걷어내고★ 잇는다.
 *
 * 테스트 파일은 뺀다: 테스트가 경로를 적어 둔 것은 고객에게 열리는 문이 아니다.
 * (`pushRoute.test.ts` 가 `/support` 를 여러 번 적는다 — 그걸 문으로 세면 안 된다.)
 */
function appSourceWithoutComments(): string {
  const parts: string[] = []
  const walk = (dir: string) => {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e)
      if (statSync(p).isDirectory()) walk(p)
      else if (/\.tsx?$/.test(e) && !/\.test\./.test(e)) parts.push(readFileSync(p, 'utf-8'))
    }
  }
  walk(APP)
  walk(join(ROOT, 'src'))
  return stripComments(parts.join('\n'))
}

// ── 주석 걷어내기 ───────────────────────────────────────────────────────────

describe('stripComments', () => {
  it('한 줄 주석 속 경로는 문으로 세지 않는다', () => {
    const src = `// 카드 탭 → router.push('/marketplace-detail')`
    expect(entryPattern('/marketplace-detail').test(stripComments(src))).toBe(false)
  })

  it('여러 줄 주석 속 경로도 세지 않는다', () => {
    const src = `/* 예전에는 router.push('/venues') 였다 */`
    expect(entryPattern('/venues').test(stripComments(src))).toBe(false)
  })

  it('URL 의 `//` 는 주석으로 오해하지 않는다', () => {
    const src = `const u = 'https://api.krai.co.kr/dl'; router.push('/support')`
    expect(entryPattern('/support').test(stripComments(src))).toBe(true)
  })
})

// ── 라우트 뽑기 ─────────────────────────────────────────────────────────────

describe('standaloneRoutes', () => {
  it('탭 화면과 레이아웃은 빼고 탭 밖 화면만 집는다', () => {
    expect(
      standaloneRoutes([
        'support.tsx',
        '(tabs)/index.tsx',
        '(tabs)/_layout.tsx',
        '_layout.tsx',
        'marketplace-detail.tsx',
        'README.md',
      ]),
    ).toEqual(['/marketplace-detail', '/support'])
  })

  it('실제 app/ 에서 뽑은 라우트가 충분히 있다', () => {
    // 0건이면 아래 「고아 0」이 «아무것도 안 재고» 통과한다.
    expect(standaloneRoutes(appFiles()).length).toBeGreaterThanOrEqual(20)
  })
})

// ── 문 찾는 꼴 ──────────────────────────────────────────────────────────────

describe('entryPattern', () => {
  it.each([
    [`router.push('/support')`, '따옴표'],
    ['router.replace(`/support`)', '백틱'],
    ['router.push(`/support?write=1`)', '★백틱 + 질의문자열★'],
    [`router.push({ pathname: '/support', params: { x: 1 } })`, '객체 pathname'],
    [`<Link href="/support">`, 'Link'],
    [`<Redirect href="/support" />`, 'Redirect'],
    [`router.navigate('/support')`, 'navigate'],
    // ★실제로 이 꼴을 놓쳐 /signup 을 고아로 잘못 짚었다★ (app/login.tsx:183)
    [`router.push(authFlowHref('/support', params) as never)`, '헬퍼로 감싼 꼴'],
  ])('%s — %s 꼴을 문으로 센다', (src) => {
    expect(entryPattern('/support').test(src)).toBe(true)
  })

  it('경로 «글자만» 있는 것은 문이 아니다', () => {
    expect(entryPattern('/support').test(`const label = '오류신고는 /support 에서'`)).toBe(false)
  })

  it('다른 화면의 문을 제 것으로 세지 않는다', () => {
    // `/community` 가 `/community-detail` 의 문으로 세지면 고아를 놓친다.
    expect(entryPattern('/community-detail').test(`router.push('/community')`)).toBe(false)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// ★검사기 자신이 «잡는지» 증명한다★
// ═══════════════════════════════════════════════════════════════════════════
//
// 아래 「실제 앱」 검사는 통과한다(지금 고아가 없다). 그런데 «통과만 하는 검사» 는
// 아무것도 보장하지 않는다 — 특히 이 패턴은 오판 둘을 고치느라 **일부러 느슨하게**
// 만들었다(헬퍼 한 겹 허용). 느슨하게 만든 결과 아무거나 다 문으로 세 버리면,
// 진짜 고아가 생겨도 조용히 초록이다. 그래서 여기서 못박는다.

describe('routesWithoutEntry — 진짜 고아를 잡는가', () => {
  it('아무 데서도 안 미는 화면을 고아로 집는다', () => {
    const src = `router.push('/support')`
    expect(routesWithoutEntry(['/support', '/아무도안부르는화면'], src)).toEqual([
      '/아무도안부르는화면',
    ])
  })

  it('주석에만 적힌 화면은 고아로 집는다', () => {
    // 이 앱이 실제로 당한 꼴이다 — 경로를 «적어 두기만» 한 화면.
    const src = stripComments(`// TODO: router.push('/만들다만화면') 붙이기`)
    expect(routesWithoutEntry(['/만들다만화면'], src)).toEqual(['/만들다만화면'])
  })

  // ★상수로 미는 문 — 이 앱이 실제로 당한 꼴이다(2026-09-23 · ᵈʳᵛ-o¹ᵇ¹³ᵃ ⑶)★
  //   `router.push('/telegram-link')` 가 `router.push(TELEGRAM_LINK_ROUTE)` 로 바뀌자
  //   멀쩡히 열리는 화면이 「고객이 열 수 없습니다」 로 빨갛게 섰다. 면제로 덮으면
  //   그 화면은 영영 안 재진다 — 그래서 검사기가 상수를 따라가게 고쳤고, 여기서 못박는다.
  it('★상수로 미는 문도 문으로 센다★', () => {
    const src = `const TELEGRAM_LINK_ROUTE = '/telegram-link'\nrouter.push(TELEGRAM_LINK_ROUTE as any)`
    expect(routesWithoutEntry(['/telegram-link'], src)).toEqual([])
  })

  it('상수를 «선언만» 하고 아무 데서도 안 밀면 여전히 고아다', () => {
    // 느슨해진 김에 아무거나 통과시키면 이 검사는 죽는다 — 미는 자리가 있어야 문이다.
    const src = `const 안쓰는경로 = '/만들다만화면'`
    expect(routesWithoutEntry(['/만들다만화면'], src)).toEqual(['/만들다만화면'])
  })

  it('이름의 «앞토막» 이 같은 다른 상수를 문으로 세지 않는다', () => {
    // `ORDER_ROUTE` 가 `ORDER_ROUTE_OLD` 에 걸리면 진짜 고아를 놓친다.
    const src = `const ORDER_ROUTE = '/order'\nrouter.push(ORDER_ROUTE_OLD)`
    expect(routesWithoutEntry(['/order'], src)).toEqual(['/order'])
  })

  it('질의문자열을 달고 있는 상수도 같은 화면의 문으로 센다', () => {
    const src = `const P = '/community-detail?id=1'\nrouter.push(P)`
    expect(routesWithoutEntry(['/community-detail'], src)).toEqual([])
  })

  it('주석 안의 상수 선언은 문이 아니다', () => {
    const src = stripComments(`// const X = '/만들다만화면'\n// router.push(X)`)
    expect(routesWithoutEntry(['/만들다만화면'], src)).toEqual(['/만들다만화면'])
  })

  it('면제한 화면은 고아로 집지 않는다', () => {
    expect(
      routesWithoutEntry(['/외부에서만들어오는화면'], '', {
        '/외부에서만들어오는화면': '푸시 알림 탭으로만 들어온다',
      }),
    ).toEqual([])
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// ★실제 앱 — 문이 없는 화면은 0이어야 한다★
// ═══════════════════════════════════════════════════════════════════════════

describe('탭 밖 화면에 들어가는 문', () => {
  it('문이 없는 화면이 하나도 없다', () => {
    const routes = standaloneRoutes(appFiles())
    const orphans = routesWithoutEntry(routes, appSourceWithoutComments(), ENTRY_EXEMPT)
    expect(orphans,
      `\n앱 안에서 «미는 자리» 가 없는 화면입니다 — 고객이 열 수 없습니다:\n  ${orphans.join('\n  ')}\n` +
      `\n문을 달거나, 정말 밀 자리가 없다면 screenEntry.ts 의 ENTRY_EXEMPT 에 «사유와 함께» 넣으세요.`,
    ).toEqual([])
  })

  it('면제 목록에 사유 없는 항목이 없다', () => {
    const noReason = Object.entries(ENTRY_EXEMPT)
      .filter(([, reason]) => !reason || reason.trim().length < 10)
      .map(([route]) => route)
    expect(noReason, '면제는 «왜 문이 없어도 되는지» 를 적어야 합니다').toEqual([])
  })

  it('면제 목록에 이미 사라진 화면이 남아 있지 않다', () => {
    // 낡은 면제를 방치하면 다음 사람이 「이 화면은 원래 문이 없어도 된다」고 오해한다.
    const routes = new Set(standaloneRoutes(appFiles()))
    const stale = Object.keys(ENTRY_EXEMPT).filter((r) => !routes.has(r))
    expect(stale, '없어진 화면의 면제는 지우세요').toEqual([])
  })
})
