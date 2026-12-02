// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  renderedMainTabs,
  tabBarIds,
  mainTabsWithoutTabBarEntry,
  TABBAR_EXEMPT,
} from './mainTabEntry'

const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf-8')

describe('mainTabEntry — 판정', () => {
  it('전체화면을 그리는 id 를 집는다', () => {
    expect(renderedMainTabs(`{mainTab === 'strategy' && (<X/>)}{mainTab === 'theme' && (<Y/>)}`))
      .toEqual(['strategy', 'theme'])
  })

  it('같은 id 가 여러 번 나와도 한 번만 센다', () => {
    expect(renderedMainTabs(`mainTab === 'a'\nmainTab === 'a'`)).toEqual(['a'])
  })

  it('탭줄 정의에서 id 를 집는다 — 여러 줄을 합쳐서 본다', () => {
    expect(tabBarIds(`{ id: 'dashboard', label: '🌐' },`, `{ id: 'theme', label: '🔥' },`))
      .toEqual(['dashboard', 'theme'])
  })

  it('★조건이 붙은 버튼(setMainTab)은 문으로 세지 않는다★', () => {
    // 이번 결함이 정확히 이 꼴이었다 — 온보딩 카드에만 문이 있었고 그 카드는 사라진다.
    const screen = `{mainTab === 'strategy' && (<X/>)}`
    const bar = `{ id: 'trading', label: '📈' },`
    const hasOnlyButton = `onClick={() => setMainTab('strategy')}`
    expect(mainTabsWithoutTabBarEntry(screen, bar, hasOnlyButton)).toEqual(['strategy'])
  })

  it('탭줄에 자리가 있으면 통과한다', () => {
    const screen = `{mainTab === 'strategy' && (<X/>)}`
    expect(mainTabsWithoutTabBarEntry(screen, `{ id: 'strategy', label: '⚙ 전략매매' },`)).toEqual([])
  })

  it('면제 목록은 사유 없이 비어 있지 않다', () => {
    for (const [id, why] of Object.entries(TABBAR_EXEMPT)) {
      expect(why.trim().length, `${id} 에 사유가 없다`).toBeGreaterThan(10)
    }
  })
})

describe('mainTabEntry — 실제 소스 (★여기가 깨지면 고객이 못 들어오는 화면이 생긴 것이다★)', () => {
  const screenSrc = read('screens/TradingScreen.tsx')
  const toolSrc = read('components/trading/ToolTabsBar.tsx')

  it('그려 놓고 탭줄에 자리가 없는 전체화면 탭 = 0', () => {
    expect(mainTabsWithoutTabBarEntry(screenSrc, screenSrc, toolSrc)).toEqual([])
  })

  it('전략매매 탭이 실제로 탭줄에 있다', () => {
    expect(tabBarIds(screenSrc)).toContain('strategy')
  })

  it('MainTab 타입에 있는 값은 전부 그려지거나 탭줄에 있다 — 죽은 값이 남지 않게', () => {
    const store = read('store/useLayoutStore.ts')
    // 정규식으로 줄바꿈을 세지 않는다(CRLF·빈 줄 수에 흔들린다) — 선언 뒤부터
    // 다음 `export` 전까지를 잘라서 그 안의 따옴표 값을 집는다.
    const after = store.split('export type MainTab =')[1] ?? ''
    const union = after.split('export ')[0]
    const declared = [...union.matchAll(/'([^']+)'/g)].map((m) => m[1])
    expect(declared.length).toBeGreaterThan(5)
    const known = new Set([...renderedMainTabs(screenSrc), ...tabBarIds(screenSrc, toolSrc)])
    expect(declared.filter((id) => !known.has(id))).toEqual([])
  })
})

// ★탭줄에 «자리»가 있어도 창 밖으로 밀려나면 못 누른다(조각 ᵗᵃᵇ-b)★
//   실측 `_measure_maintabrow.cjs`(빌드된 실제 CSS · Electron 오프스크린):
//   이 줄이 한 줄에 필요로 하는 폭은 100% 에서 1,688px 인데 창은 1280 까지 줄어든다.
//   넘친 칸은 «잘리는» 게 아니라 창 밖으로 밀려나 **클릭 자체가 안 됐다** —
//   기본 창 1600/100% 에서 [🔗 웹훅 · 📊 투자분석] 둘, 1280/100% 에서 여섯,
//   큰글씨 130%/1280 에서 아홉. 자물쇠는 두 군데 다 걸려야 한다(한쪽만이면 50px 남는다).
describe('탭줄 — 좁은 창에서 칸이 밖으로 밀려나지 않는다', () => {
  const screenSrc = read('screens/TradingScreen.tsx')
  const toolSrc = read('components/trading/ToolTabsBar.tsx')
  const rowClass = (src: string, marker: string) => {
    const i = src.indexOf(marker)
    expect(i).toBeGreaterThan(-1)
    return src.slice(i, src.indexOf('>', i))
  }

  it('메인 탭줄은 접힌다 — flex-wrap', () => {
    // 표식에 «클래스 목록의 첫 낱말»을 넣지 않는다 — 앞에 클래스가 하나 붙으면
    // (조각 ᵗᵃᵇ-b²ᵃ¹ 의 `tabrow-fit`) 이 테스트가 자물쇠와 무관하게 깨진다.
    const cls = rowClass(screenSrc, 'flex flex-wrap items-center gap-px px-1.5 pt-0.5')
    expect(cls).toContain('flex-wrap')
  })

  it('부가서비스 묶음도 접힌다 — flex-wrap 이고 shrink-0 가 아니다', () => {
    // 표식에 `className="` 를 넣지 않는다 — 조각 ᵗᵃᵇ-b²ᵃ¹ᵃ 가 이 자리를 배지 여부에
    // 따라 이름이 붙는 템플릿 문자열로 바꿨다(`className={\`…\`}`). 클래스 목록만 본다.
    const cls = rowClass(toolSrc, 'flex flex-wrap items-center gap-px ml-auto')
    expect(cls).toContain('flex-wrap')
    // shrink-0 가 다시 붙으면 묶음이 통째로 버텨 wrap 이 안 먹는다(실측 variant `wrap2`).
    expect(cls).not.toContain('shrink-0')
  })
})

// ★줄 높이는 그대로 아래 본문에서 빠진다 — 여백은 «잰 값»이다(조각 ᵗᵃᵇ-b²)★
//   실측 `_measure_tabrow_shrink.cjs`(빌드된 실제 CSS · 3폭 × 4배율 × 배지 2 = 24조합):
//   말을 하나도 빼지 않고 «여백»만 줄이는 길(variant `tight`)이 24조합 전부에서
//   현행보다 낮거나 같았고, 창 밖으로 밀려난 칸은 0 이었다. 대표값 —
//     기본 창 1600/100% 65.8 → 31px (두 줄이 한 줄로) · 1280/130% 119.4 → 69.0px
//   말을 빼는 길(`nolabel`)은 여백만 줄이는 길보다 대부분 나빴고 라벨까지 잃었다.
//   ★이 값이 되돌아가면 그만큼 차트·주문 패널이 다시 줄어든다★ 그래서 못박는다.
describe('탭줄 — 잰 여백이 되돌아가지 않는다', () => {
  const screenSrc = read('screens/TradingScreen.tsx')
  const toolSrc = read('components/trading/ToolTabsBar.tsx')

  it('메인 탭 버튼은 px-2 py-1 이다 (px-3 py-1.5 로 되돌아가면 기본 창이 다시 두 줄)', () => {
    expect(screenSrc).toContain('`px-2 py-1 rounded-t-lg text-xs font-medium')
    expect(screenSrc).not.toContain('`px-3 py-1.5 rounded-t-lg')
  })

  it('부가서비스 탭 버튼은 px-1 py-0.5 이다', () => {
    expect(toolSrc).toContain("'px-1 py-0.5 rounded text-xxs whitespace-nowrap transition-colors shrink-0',")
  })

  it('두 줄 모두 gap-px 다 (gap-0.5 로 되돌아가면 줄당 여백이 두 배)', () => {
    expect(screenSrc).toContain('flex flex-wrap items-center gap-px px-1.5 pt-0.5')
    expect(toolSrc).toContain('flex flex-wrap items-center gap-px ml-auto')
  })
})

// ★좁은 창 × 큰글씨에서 탭줄이 다시 두 줄이 되지 않게 못박는다 (조각 ᵗᵃᵇ-b²ᵃ¹ᵃ¹)★
//   실측 `_press_tabrowmain_badged.cjs`(빌드된 dist · 오프스크린 · 16조합 × 배지 2):
//   배지가 켜진 1280×720/145%(컨테이너 54.66rem)만 메인 글자를 접어 75.63 → 44.48px
//   한 줄이 되고, 나머지 열다섯과 **배지 없는 16조합 전부**는 6/6 그대로다.
//   문턱은 `_probe_tabrow_mainlabel_thresh.cjs` 로 2px 씩 훑어 찾았다
//   (배지 켜짐 57.75rem · 꺼짐 53.25rem → 규칙은 그 바로 밑 57.7 / 53.2rem).
//   ★이 값이 되돌아가면 그 고객의 차트·주문 패널이 다시 31px 줄어든다★
describe('탭줄 — 메인 탭 글자는 «자리가 없을 때만» 접힌다', () => {
  const screenSrc = read('screens/TradingScreen.tsx')
  const css = readFileSync(resolve(__dirname, '..', 'index.css'), 'utf-8')

  it('메인 탭은 아이콘과 글자가 나뉘어 있다 — 글자만 접으려면 나뉘어 있어야 한다', () => {
    // 타입 표기(`…string }[] = [`)에 `]` 가 들어 있어 그것으로 자르면 빈 조각이 나온다.
    const block = screenSrc.split('const MAIN_TABS')[1].split('= [')[1].split('\n]')[0]
    const entries = [...block.matchAll(/\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)',\s*icon:\s*'([^']+)'\s*\}/g)]
    expect(entries.length).toBe(6)
    // 글자 쪽에 아이콘이 남아 있으면 접어도 아이콘까지 사라진다(§178).
    for (const [, id, label, icon] of entries) {
      expect(label.trim().length, `${id} 라벨이 비었다`).toBeGreaterThan(0)
      expect(icon.trim().length, `${id} 아이콘이 비었다`).toBeGreaterThan(0)
      expect(label, `${id} 라벨에 아이콘이 섞였다`).not.toContain(icon)
    }
  })

  it('접히는 글자는 span 에 있고, 접혀도 이름은 title 이 말한다', () => {
    expect(screenSrc).toContain('<span className="tabrow-mainlabel">')
    expect(screenSrc).toContain('title={`${t.icon} ${t.label}`}')
  })

  it('지금 보고 있는 탭에는 tabrow-tab-on 이 붙는다 — 그 글자는 접지 않는다', () => {
    expect(screenSrc).toContain("'tabrow-tab-on bg-navy-800")
  })

  it('잰 문턱 둘이 CSS 에 그대로 있다 (배지 켜짐 57.7rem · 꺼짐 53.2rem)', () => {
    expect(css).toContain('@container tabrow (max-width: 53.2rem)')
    expect(css).toContain('@container tabrow (max-width: 57.7rem)')
    expect(css).toContain('.tabrow-fit:has(.tabrow-badged) .tabrow-mainlabel')
  })

  it('두 문턱 모두 활성 탭을 예외로 둔다 — 아니면 «내가 어디 있는지»가 사라진다', () => {
    expect(css).toContain('.tabrow-tab-on .tabrow-mainlabel { display: inline; }')
    expect(css).toContain('.tabrow-fit:has(.tabrow-badged) .tabrow-tab-on .tabrow-mainlabel')
  })
})
