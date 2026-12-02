// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
/**
 * PC 화면이 **투자를 권유하지 않는지** 못질한다 (CLAUDE.md 절대 원칙 — 투자자문 금지).
 *
 * ── 어쩌다 봤나(2026-09-19 · 소스로 셌다 · 추측 0건) ────────────────────────
 * 계좌 연결 2단계에서 [나중에 연동하기] 를 누르면 뜨는 「모의투자 모드 안내」
 * 팝업(`components/login/Step2Broker.tsx`)이 이렇게 적고 있었다:
 *
 *     모의투자는 실계좌 매매와 호가·체결·슬리피지 등에서 차이가 있을 수 있습니다.
 *     실제 투자 환경을 그대로 경험하시려면 **실계좌 매매 진행을 추천드립니다.**
 *
 * 모의투자를 고른 고객에게 **실자금으로 옮기라고 권하는 말**이다. 게다가 그 팝업의
 * 강조 버튼은 [실계좌 연동하기] 다. 둘이 겹치면 권유가 된다 — CLAUDE.md 가 금한다.
 * 고쳐 놓아도 문구는 되돌아오므로(그 자리에 시험이 하나도 없었다) 여기서 못질한다.
 *
 * ★막는 것은 «단정형» 뿐이다★ 면책 문구(「매수추천이 아니며」)는 그대로 있어야
 * 한다 — 그것까지 막으면 잘 지키는 자리를 벌하는 셈이다. 그래서 목록은 「…합니다」
 * 꼴의 **권하는 말**만 담는다.
 *
 * 폰에도 같은 벌이 있다(`alpha-mobile/src/lib/customerWordingSurface.test.ts` 의
 * 「고객 화면이 «투자를 권유» 하지 않는다」). 두 앱이 같은 낱말을 막는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve, join } from 'node:path'

const SRC = resolve(__dirname, '..')

/** 화면 파일(JSX). ★`components/` 만이 아니라 `src` 전부를 본다★ — `screens/`·`App.tsx` 도 고객이 읽는다. */
function tsxFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...tsxFiles(p))
    else if (name.endsWith('.tsx') && !name.includes('.test.')) out.push(p)
  }
  return out
}

/**
 * 고객이 읽는 글이 **JSX 텍스트 노드에만 있는 것이 아니다.** 연결 안내 같은 긴 글은
 * `.ts` 카탈로그의 문자열 배열에 있고(`lib/brokerCatalog.ts` 의 `guideSteps`),
 * 화면은 그것을 `.map()` 으로 찍는다 — 위 뽑개는 그 글을 **한 글자도 못 본다**.
 * 그래서 소스 전체(`.ts`+`.tsx`, 주석 제외)도 같이 훑는다.
 */
function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p))
    else if (/\.tsx?$/.test(name) && !name.includes('.test.')) out.push(p)
  }
  return out
}

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

/**
 * 사람이 읽는 자리의 글자. ★줄바꿈을 허용한다★ — 긴 안내문은 전부 여러 줄로
 * 접혀 있어서, 한 줄짜리만 보는 뽑개로는 **바로 이 문구를 못 잡는다**(폰 쪽에서
 * 재 보고 알았다).
 */
function customerText(src: string): string[] {
  const out: string[] = []
  for (const m of stripComments(src).matchAll(/>([^<>{}]*[가-힣][^<>{}]*)</g)) {
    const t = m[1].replace(/\s+/g, ' ').trim()
    if (t) out.push(t)
  }
  return out
}

const relOf = (f: string) => f.replace(/\\/g, '/').split('/src/').slice(1).join('/src/')

const FILES = tsxFiles(SRC)
const ALL: Array<{ file: string; text: string }> = []
for (const f of FILES) {
  for (const t of customerText(readFileSync(f, 'utf8'))) {
    ALL.push({ file: relOf(f), text: t })
  }
}

/** 소스 전체(주석 제외) — 카탈로그 문자열까지 본다. */
const SOURCES = sourceFiles(SRC).map((f) => ({ file: relOf(f), body: stripComments(readFileSync(f, 'utf8')) }))

/** 권하는 말 — 「…이 아닙니다」 꼴의 면책은 여기 안 걸린다. */
const URGING = ['추천드립니다', '추천합니다', '권장드립니다', '권장합니다', '추천만', '기반 추천']

describe('★시험이 헛돌지 않는다★ — 범위 자체를 잰다', () => {
  it('화면 파일을 여러 개 읽는다', () => {
    expect(FILES.length).toBeGreaterThan(20)
  })

  it('고객이 읽는 글자를 실제로 뽑아낸다', () => {
    expect(ALL.length).toBeGreaterThan(200)
  })

  it('★이 시험이 «놓쳤던» 그 화면을 실제로 읽는다★', () => {
    expect(ALL.some((x) => x.file === 'components/login/Step2Broker.tsx')).toBe(true)
  })

  it('★`components/` 밖도 읽는다★ — `screens/`·`App.tsx` 도 고객 화면이다', () => {
    expect(ALL.some((x) => !x.file.startsWith('components/'))).toBe(true)
  })

  it('★JSX 밖의 «카탈로그 문자열» 도 읽는다★ — 이 시험이 두 번째로 놓쳤던 자리', () => {
    const cat = SOURCES.find((s) => s.file === 'lib/brokerCatalog.ts')
    expect(cat, '`lib/brokerCatalog.ts` 를 못 읽었다 — 시험이 헛돈다').toBeTruthy()
    // 그 카탈로그가 실제로 «고객이 읽는 안내문» 을 들고 있는지까지 잰다.
    expect(cat!.body).toContain('guideSteps')
    expect(cat!.body).toContain('App Key와 App Secret을 발급받습니다')
  })
})

describe('PC 화면이 «투자를 권유» 하지 않는다 (CLAUDE.md 절대 원칙)', () => {
  it('권유하는 말이 없다', () => {
    const bad = ALL.filter((x) => URGING.some((w) => x.text.includes(w)))
    expect(bad.map((b) => `${b.file}: ${b.text}`)).toEqual([])
  })

  it('★되돌아오면 걸리는 자리★ 모의투자 안내는 «차이»만 적는다', () => {
    // ★문단 하나가 텍스트 노드 여럿으로 쪼개져 있다★ `<b>` 와 `{' '}` 가 가른다 —
    //   노드 한 개만 보면 바로 옆 노드의 권유를 놓친다(재 보고 알았다).
    const step2 = ALL.filter((x) => x.file === 'components/login/Step2Broker.tsx').map((x) => x.text)
    expect(step2.length, '「계좌 연결 2단계」 화면을 못 읽었다 — 시험이 헛돈다').toBeGreaterThan(10)
    expect(step2.some((t) => t.includes('호가·체결·슬리피지'))).toBe(true)
    const joined = step2.join(' ')
    expect(joined).toContain('실계좌에서만 그대로 재현됩니다')
    expect(joined).not.toContain('추천')
    expect(joined).not.toContain('권장')
  })

  it('면책 문구는 막지 않는다 — 부정형은 그대로 통과한다', () => {
    const keep = '조건검색 결과는 매수추천이 아니며, 투자 판단과 그 결과의 책임은 투자자 본인에게 있습니다.'
    expect(URGING.some((w) => keep.includes(w))).toBe(false)
    expect(ALL.some((x) => x.text.includes('매수추천이 아니며'))).toBe(true)
  })

  it('종전 문구였다면 걸린다(변이 확인)', () => {
    const before = '실제 투자 환경을 그대로 경험하시려면 실계좌 매매 진행을 추천드립니다.'
    expect(URGING.some((w) => before.includes(w))).toBe(true)
  })

  it('★소스 어디에도 권유하는 말이 없다★ — 카탈로그 문자열 포함', () => {
    const bad: string[] = []
    for (const s of SOURCES) {
      for (const line of s.body.split('\n')) {
        if (URGING.some((w) => line.includes(w))) bad.push(`${s.file}: ${line.trim()}`)
      }
    }
    expect(bad).toEqual([])
  })

  it('종전 연결 안내였다면 걸린다(변이 확인)', () => {
    // `lib/brokerCatalog.ts` 의 `guideSteps` 마지막 줄이었다. JSX 텍스트 노드가 아니라
    // 문자열 배열이라 위 `ALL` 뽑개로는 **한 글자도 안 잡혔다**.
    const before = '처음에는 "모의투자 모드"로 검증 후 실전으로 전환하시길 권장합니다.'
    expect(URGING.some((w) => before.includes(w))).toBe(true)
  })

  it('★되돌아오면 걸리는 자리★ 연결 안내는 «무엇이 일어나는지» 만 적는다', () => {
    const cat = SOURCES.find((s) => s.file === 'lib/brokerCatalog.ts')!
    expect(cat.body).toContain('실전 키로 연결하면 실계좌에 주문이 나갑니다')
    expect(cat.body).toContain('연결 직후부터 그 키로 실제 주문이 나갑니다')
    expect(cat.body).not.toContain('실전으로 전환하시길')
  })
})
