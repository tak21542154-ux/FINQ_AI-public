// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
/**
 * 상단 탭줄의 라벨이 «자리가 있을 때만» 접힌다는 것을 소스로 못박는다 (조각 ᵗᵃᵇ-b²ᵃ¹).
 *
 * ★왜 생겼나(실측 2026-09-14 — 추측 0건, 빌드된 실앱을 띄워 쟀다)★
 *   `_press_tabfold_measured.json`: 창 최소폭 1280 × 큰글씨 130% 에서 「부가서비스」를
 *   접어도 탭줄 높이가 **69.98 → 69.98px**, 되찾는 높이가 **0** 이었다. 도구 탭 여덟을
 *   접어도 📷·🔔·🛟·💬 넷의 «글자» 때문에 줄이 그대로 두 줄이었기 때문이다.
 *   그 넷에는 `hidden md:inline` 이 붙어 있었지만 — `md` 는 뷰포트 768px 이고
 *   창 최소폭은 1280px(`electron/main.ts` minWidth)이라 **한 번도 작동한 적이 없다.**
 *   미디어쿼리의 px 는 큰글씨(html 인라인 font-size)를 아예 못 본다.
 *
 *   고친 방법은 `@container` + `rem` 이다(컨테이너쿼리의 rem 은 루트 font-size 를
 *   따라간다). 문턱 67.3rem 은 `_probe_tabrow_thresh.cjs` 로 창폭을 2px 씩 훑어
 *   「라벨을 켠 채로 한 줄에 들어가는 최소폭 = 1090px(68.125rem 뷰포트)」를 찾고,
 *   `px-1.5`(0.75rem)를 뺀 값이다.
 *
 *   결과(`_press_tabrowlabel_measured.json` · 4폭 × 4배율 = 16조합):
 *     · 접힌 탭줄이 **16조합 전부 한 줄**(31·35.48·39.97·44.48px)
 *     · 라벨이 숨는 조합은 **넷뿐**(1280·1366 × 130·145%)이고, 그 넷은 라벨을
 *       강제로 켜면 실제로 **두 줄**이 된다 — 즉 «자리가 없을 때만» 접혔다
 *     · 남은 12조합은 라벨 4/4 그대로(1600/145% 68.97rem 포함)
 *     · 16조합 전부 아이콘 4/4 · 밀려난 칸 0 · 잘린 칸 0
 *
 * 이 테스트는 그 배선이 되돌아가지 않게 **소스를 읽어** 지킨다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')
/** 주석은 빼고 «실제로 렌더되는» 것만 본다 — 위 설명 글이 판정을 통과시키면 안 된다. */
const strip = (s: string) => s.replace(/\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '')

const TOOLBAR = strip(read('../components/trading/ToolTabsBar.tsx'))
const SCREEN = strip(read('../screens/TradingScreen.tsx'))
const CSS_RAW = read('../index.css')
const CSS = strip(CSS_RAW)

/** 접어도 «사라지면 안 되는» 넷 — 배지가 붙는 자리다. */
const KEEP_LABELS = ['이미지 전략등록', '알림함', '오류신고·건의', '커뮤니티']

describe('탭줄 라벨 — 자리가 없을 때만 접힌다', () => {
  it('★한 번도 작동하지 않던 뷰포트 breakpoint 로 되돌아가지 않는다★', () => {
    // 창 최소폭 1280 > md(768)·lg(1024) 이므로 이 조건은 영원히 거짓이 될 수 없다.
    expect(TOOLBAR).not.toMatch(/hidden\s+(md|lg):inline/)
  })

  it('접어도 남는 넷의 라벨은 모두 `tabrow-label` 로 접는다', () => {
    for (const label of KEEP_LABELS) {
      const re = new RegExp(`<span className="tabrow-label">${label}</span>`)
      expect(TOOLBAR, `${label} 라벨이 tabrow-label 이 아니다`).toMatch(re)
    }
  })

  it('★배지는 절대 접지 않는다 — 접히면 «온 소식»을 못 본다(§178)★', () => {
    // 안 읽은 알림/답변 배지 span(rounded-full)에 tabrow-label 이 붙으면 안 된다.
    const badges = Array.from(TOOLBAR.matchAll(/className="([^"]*rounded-full[^"]*)"/g)).map((m) => m[1])
    expect(badges.length).toBeGreaterThanOrEqual(2) // 🔔 알림 · 🛟 답변
    for (const c of badges) expect(c).not.toMatch(/tabrow-label/)
  })

  it('탭줄 자신이 컨테이너다 — `tabrow-fit` 이 없으면 규칙이 한 번도 안 걸린다', () => {
    expect(SCREEN).toMatch(/className="tabrow-fit flex flex-wrap/)
  })

  it('`.tabrow-fit` 은 inline-size 컨테이너를 이름과 함께 선언한다', () => {
    expect(CSS).toMatch(/\.tabrow-fit\s*\{[^}]*container-type:\s*inline-size/)
    expect(CSS).toMatch(/\.tabrow-fit\s*\{[^}]*container-name:\s*tabrow/)
  })

  it('★문턱은 rem 이다 — px 로 박으면 큰글씨 고객에게 다시 두 줄이 된다★', () => {
    const m = CSS.match(/@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-label\s*\{\s*display:\s*none/)
    expect(m, '@container tabrow ... .tabrow-label{display:none} 규칙이 없다').not.toBeNull()
    // 실측 문턱 67.375rem 바로 아래여야 한다: 더 높으면 자리가 있는데도 접히고,
    // 훨씬 낮으면 1280/130%(60.79rem)·1366/130%(64.92rem)에서 안 접혀 두 줄이 된다.
    const rem = Number(m![1])
    expect(rem).toBeGreaterThan(64.92)
    expect(rem).toBeLessThan(67.375)
  })
})

describe('탭줄 라벨 — 배지가 켜지면 문턱이 올라간다 (조각 ᵗᵃᵇ-b²ᵃ¹ᵃ)', () => {
  /*
   * ★왜 생겼나(실측 2026-09-14 — 배지를 실제로 켜고 쟀다)★
   *   종전 문턱 67.3rem 은 **배지가 꺼진** 폭으로 잰 값이다(하네스가 망을 막아
   *   🔔·🛟 가 언제나 0 이었다). `_probe_tabrow_badged_thresh.cjs` 로
   *   `99+` 배지 둘(각 31.28px)을 켜고 100% 배율에서 창폭을 2px 씩 훑으니
   *   **1090~1164px 이 두 줄(54.8px)** 이었다 — 같은 폭에서 배지만 끄면 한 줄(31px).
   *   즉 안 읽은 알림이 있는 고객에게는 그 구간에서 탭줄이 다시 두 줄이 됐다.
   *   한 줄로 돌아오는 최소 뷰포트폭 1166px(72.875rem) − `px-1.5`(0.75rem)
   *   = 문턱 **72.125rem**.
   */
  it('배지가 켜진 동안만 붙는 이름이 있다 — 꺼져 있으면 종전 문턱 그대로다', () => {
    // 배지가 하나라도 있을 때만 `tabrow-badged` 가 붙어야 한다.
    expect(TOOLBAR).toMatch(/const\s+badgeOn\s*=\s*!!notifBadge\s*\|\|\s*!!unreadBadge/)
    expect(TOOLBAR).toMatch(/badgeOn\s*\?\s*' tabrow-badged'\s*:\s*''/)
  })

  it('★배지 문턱은 실측 72.125rem 바로 아래여야 한다★', () => {
    const m = CSS.match(/@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-badged\s+\.tabrow-label\s*\{\s*display:\s*none/)
    expect(m, '.tabrow-badged 용 @container 규칙이 없다').not.toBeNull()
    const rem = Number(m![1])
    // 잰 칸 72.0rem(1164px)은 두 줄이므로 그보다 커야 하고, 자리가 있는
    // 72.125rem(1166px)에서는 접히면 안 되므로 그보다 작아야 한다.
    expect(rem).toBeGreaterThanOrEqual(72.0)
    expect(rem).toBeLessThan(72.125)
  })

  it('배지 문턱이 배지 없는 문턱보다 높다 — 낮으면 고친 뜻이 없다', () => {
    const base = Number(CSS.match(/@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-label/)![1])
    const badged = Number(CSS.match(/@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-badged/)![1])
    expect(badged).toBeGreaterThan(base)
  })

  it('★배지 자체는 여전히 접히지 않는다★', () => {
    // 문턱을 올리는 것으로 끝나야 한다 — 배지를 감춰 폭을 버는 일은 없어야 한다.
    expect(CSS).not.toMatch(/\.tabrow-badged\s*\{[^}]*display:\s*none/)
    const badges = Array.from(TOOLBAR.matchAll(/className="([^"]*rounded-full[^"]*)"/g)).map((m) => m[1])
    for (const c of badges) expect(c).not.toMatch(/tabrow-label/)
  })
})

describe('탭줄 라벨 — 부가서비스를 «펼친» 동안은 문턱이 또 올라간다 (조각 ᵗᵃᵇ-b²ᵃ¹ᶜ¹)', () => {
  /*
   * ★왜 생겼나(실측 2026-09-15 — 탭 여섯을 눌러 가며 96조합을 쟀다)★
   *   위 두 문턱(67.3·72.1rem)은 부가서비스를 **접고** 잰 값인데, 접기의 기본값은
   *   펼침이다(`useLayoutStore.ts` `toolTabsCollapsed: false`). 손대지 않은 고객의
   *   탭줄에는 도구 탭 여덟이 그대로 붙어 있어 그 폭에 닿지도 못했다 —
   *   `_press_tabrowmain_active_expanded_measured.json` 에서 **84/96 이 두 줄**,
   *   **기본 창 1600×900 / 기본 글씨 100% 도 두 줄(54.8px)** 이었다.
   *   `_probe_tabrow_expanded_thresh.cjs`(펼친 채 창폭 2px 훑기)로 잰 문턱:
   *   배지 켜짐 103.875rem · 꺼짐 99.125rem → 규칙 103.8 / 99.1rem.
   *   결과: 두 줄 84 → **72**, 1600/100% 54.8 → **31px 한 줄**, 1920/130% 69.98 →
   *   39.97px. 밀려난 칸 0 · 잘린 칸 0 · 도구 아이콘 4/4 · 메인 칸 6/6 그대로.
   */
  it('펼친 동안만 붙는 이름이 있다 — 접으면 종전 문턱 그대로다', () => {
    expect(TOOLBAR).toMatch(/const\s+expandedOn\s*=\s*!toolTabsCollapsed/)
    expect(TOOLBAR).toMatch(/expandedOn\s*\?\s*' tabrow-expanded'\s*:\s*''/)
  })

  it('★펼침 문턱은 실측(배지 꺼짐 99.125rem) 바로 아래여야 한다★', () => {
    const m = CSS.match(/@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-expanded\s+\.tabrow-label\s*\{\s*display:\s*none/)
    expect(m, '.tabrow-expanded 용 @container 규칙이 없다').not.toBeNull()
    const rem = Number(m![1])
    // 잰 칸 99.0rem(1596px)은 두 줄이므로 그보다 크고, 자리가 있는 99.125rem 에서는
    // 접히면 안 되므로 그보다 작아야 한다.
    expect(rem).toBeGreaterThanOrEqual(99.0)
    expect(rem).toBeLessThan(99.125)
  })

  it('★펼침 + 배지 문턱은 실측(103.875rem) 바로 아래여야 한다★', () => {
    const m = CSS.match(/@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-expanded\.tabrow-badged\s+\.tabrow-label\s*\{\s*display:\s*none/)
    expect(m, '.tabrow-expanded.tabrow-badged 용 @container 규칙이 없다').not.toBeNull()
    const rem = Number(m![1])
    expect(rem).toBeGreaterThanOrEqual(103.75)
    expect(rem).toBeLessThan(103.875)
  })

  it('문턱 넷의 순서가 «접음 < 접음+배지 < 펼침 < 펼침+배지» 다', () => {
    // 순서가 뒤집히면 좁은 쪽 규칙이 넓은 쪽을 가려, 고친 뜻이 없어진다.
    const num = (re: RegExp, what: string) => {
      const m = CSS.match(re)
      expect(m, `${what} 규칙이 없다`).not.toBeNull()
      return Number(m![1])
    }
    const base = num(/@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-label/, '접음')
    const badged = num(/@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-badged\s+\.tabrow-label/, '접음+배지')
    const expanded = num(/@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-expanded\s+\.tabrow-label/, '펼침')
    const both = num(/@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-expanded\.tabrow-badged\s+\.tabrow-label/, '펼침+배지')
    expect(base).toBeLessThan(badged)
    expect(badged).toBeLessThan(expanded)
    expect(expanded).toBeLessThan(both)
  })

  it('★펼침 규칙도 글자만 접는다 — 도구 탭 여덟을 감추지 않는다(§178)★', () => {
    // 폭이 모자라다고 부가서비스 탭 자체를 숨기면 «있는 기능»이 사라진다.
    expect(CSS).not.toMatch(/\.tabrow-expanded\s*\{[^}]*display:\s*none/)
    const badges = Array.from(TOOLBAR.matchAll(/className="([^"]*rounded-full[^"]*)"/g)).map((m) => m[1])
    for (const c of badges) expect(c).not.toMatch(/tabrow-label/)
  })
})

describe('탭줄 라벨 — 나머지', () => {
  it('라벨의 기본값은 «보임» 이다 — 컨테이너쿼리를 모르는 환경이면 종전 그대로', () => {
    // `.tabrow-label { display: none }` 이 @container 밖에 있으면 지원 없는 환경에서
    // 라벨이 통째로 사라진다(§178 — 모르면 감추지 않는다).
    const outside = CSS.replace(/@container[\s\S]*?\{[\s\S]*?\}\s*\}/g, '')
    expect(outside).not.toMatch(/\.tabrow-label\s*\{[^}]*display:\s*none/)
  })
})

describe('탭줄 라벨 — 펼친 기본 상태에서는 메인 탭 여섯의 «글자»도 접는다 (조각 ᵗᵃᵇ-b²ᵃ¹ᶜ²)', () => {
  /*
   * ★왜 생겼나(실측 2026-09-15)★
   *   `ebbb6c9ff` 로 도구 글자 넷을 다 접고도 96조합 중 **72가 두 줄**이었다
   *   (1280·1366 은 네 배율 모두 · 1600 은 115/130/145% · 1920 은 145%).
   *   그 칸들의 컨테이너는 54.66~86.3rem 라 99.1rem 규칙이 이미 걸려 도구 글자는
   *   0/4 인데, **메인 글자 여섯이 켜져 있어서** 두 줄이었다. 메인 글자 문턱
   *   53.2/57.7rem 은 **접은 상태에서 잰 값**이라 그 폭에 닿지 못한다.
   *   `_probe_tabrow_expmain_thresh.cjs`(펼친 채 창폭 2px 훑기):
   *   배지 켜짐 89.5rem · 꺼짐 84.875rem → 규칙 89.4 / 84.8rem.
   */
  const RE_EXP = /@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-fit:has\(\.tabrow-expanded\)\s+\.tabrow-mainlabel\s*\{\s*display:\s*none/
  const RE_BOTH = /@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-fit:has\(\.tabrow-expanded\.tabrow-badged\)\s+\.tabrow-mainlabel\s*\{\s*display:\s*none/

  it('★펼침 메인 글자 문턱은 실측(배지 꺼짐 84.875rem) 바로 아래여야 한다★', () => {
    const m = CSS.match(RE_EXP)
    expect(m, '펼침용 .tabrow-mainlabel @container 규칙이 없다').not.toBeNull()
    const rem = Number(m![1])
    // 잰 칸 84.75rem 은 두 줄이므로 그보다 크고, 자리가 있는 84.875rem 에서는
    // 접히면 안 되므로 그보다 작아야 한다.
    expect(rem).toBeGreaterThanOrEqual(84.75)
    expect(rem).toBeLessThan(84.875)
  })

  it('★펼침 + 배지 문턱은 실측(89.5rem) 바로 아래여야 한다★', () => {
    const m = CSS.match(RE_BOTH)
    expect(m, '펼침+배지용 .tabrow-mainlabel @container 규칙이 없다').not.toBeNull()
    const rem = Number(m![1])
    expect(rem).toBeGreaterThanOrEqual(89.375)
    expect(rem).toBeLessThan(89.5)
  })

  it('메인 글자 문턱 넷도 «접음 < 접음+배지 < 펼침 < 펼침+배지» 순이다', () => {
    // 뒤집히면 넓은 쪽 규칙이 가려져 고친 뜻이 없어진다.
    const base = Number(CSS.match(/@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-mainlabel/)![1])
    const badged = Number(CSS.match(/@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-fit:has\(\.tabrow-badged\)\s+\.tabrow-mainlabel/)![1])
    const expanded = Number(CSS.match(RE_EXP)![1])
    const both = Number(CSS.match(RE_BOTH)![1])
    expect(base).toBeLessThan(badged)
    expect(badged).toBeLessThan(expanded)
    expect(expanded).toBeLessThan(both)
  })

  it('★지금 보고 있는 탭의 글자는 남는다 — 여섯이 다 아이콘만 되지 않는다(§178)★', () => {
    // 활성 탭까지 접히면 «내가 어디 있는지»가 색으로만 남는다.
    expect(CSS).toContain('.tabrow-fit:has(.tabrow-expanded) .tabrow-tab-on .tabrow-mainlabel')
    expect(CSS).toContain('.tabrow-fit:has(.tabrow-expanded.tabrow-badged) .tabrow-tab-on .tabrow-mainlabel')
  })

  it('★메인 탭 여섯 중 사라지는 칸은 없다 — 글자만 접는다(§178)★', () => {
    // 폭이 모자라다고 탭 자체를 숨기면 «있는 기능»이 사라진다.
    expect(CSS).not.toMatch(/\.tabrow-fit:has\(\.tabrow-expanded[^)]*\)\s+\.tabrow-tab\b[^{]*\{[^}]*display:\s*none/)
    expect(CSS).not.toMatch(/\.tabrow-mainlabel\s*\{[^}]*visibility:\s*hidden/)
  })

  it('메인 라벨의 기본값도 «보임» 이다 — :has()·컨테이너쿼리를 모르면 종전 그대로', () => {
    const outside = CSS.replace(/@container[\s\S]*?\{[\s\S]*?\}\s*\}/g, '')
    expect(outside).not.toMatch(/\.tabrow-mainlabel\s*\{[^}]*display:\s*none/)
  })
})

describe('탭줄 라벨 — 부가서비스 «도구 여덟»의 글자도 접는다 (조각 ᵗᵃᵇ-b²ᵃ¹ᶜ²ᵃ)', () => {
  /*
   * ★왜 생겼나(실측 2026-09-15 — 탭 여섯을 눌러 가며 96조합을 쟀다)★
   *   `36e4fb90a` 로 메인 글자 여섯까지 접고도 96조합 중 **29가 두 줄**이었다
   *   (1280/115·130·145% · 1366/130·145% · 1600/145%).
   *   남은 폭이 어디였나 — `tabrow-label` 은 📷·🔔·🛟·💬 **넷에만** 붙어 있었고,
   *   펼친 동안 늘 그려지는 도구 여덟(📊 트레이닝 … 🧮 투자분석)의 글자는
   *   **한 번도 접힌 적이 없었다.** 그 여덟이 이 줄에서 가장 긴 묶음이다.
   *   문턱은 `_probe_tabrow_expmain_low.json`(펼친 채 · 메인 글자 접은 채 · 창폭 2px
   *   훑기): 배지 켜짐 **69rem**(68.875rem 두 줄) · 꺼짐 **64.25rem**(64.125rem 두 줄).
   *   결과(같은 96조합 재측정): 두 줄 **29 → 0** · 밀려난 칸 0 · 잘린 칸 0 ·
   *   메인 칸 6/6 · 도구 아이콘 4/4 · 활성 탭 글자 96/96 보임 · 줄이 늘어난 칸 0.
   */
  const RE_TOOL = /@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-toollabel\s*\{\s*display:\s*none/
  const RE_TOOL_BADGED = /@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-badged\s+\.tabrow-toollabel\s*\{\s*display:\s*none/

  it('도구 여덟은 아이콘과 글자가 나뉘어 있다 — 글자만 `tabrow-toollabel` 로 접는다', () => {
    expect(TOOLBAR).toMatch(/TOOL_TABS:\s*\{\s*id:\s*MainTab;\s*label:\s*string;\s*icon:\s*string\s*\}\[\]/)
    expect(TOOLBAR).toMatch(/<span className="tabrow-toollabel"> \{t\.label\}<\/span>/)
  })

  it('★접혀도 이름을 잃지 않는다 — `title` 은 아이콘+이름 그대로다(§178)★', () => {
    expect(TOOLBAR).toMatch(/title=\{`\$\{t\.icon\} \$\{t\.label\} \(새 창\)`\}/)
  })

  it('★여덟 아이콘이 서로 다르다 — 접히면 그림이 유일한 표식이다★', () => {
    const icons = Array.from(TOOLBAR.matchAll(/\{\s*id:\s*'[a-z]+',\s*label:\s*'[^']+',\s*icon:\s*'([^']+)'\s*\}/g)).map((m) => m[1])
    expect(icons.length).toBe(8)
    expect(new Set(icons).size).toBe(8)
  })

  it('★도구 글자 문턱은 실측(배지 꺼짐 64.25rem) 바로 아래여야 한다★', () => {
    const m = CSS.match(RE_TOOL)
    expect(m, '.tabrow-toollabel 용 @container 규칙이 없다').not.toBeNull()
    const rem = Number(m![1])
    // 잰 칸 64.125rem 은 두 줄이므로 그보다 크고, 자리가 있는 64.25rem 에서는
    // 접히면 안 되므로 그보다 작아야 한다.
    expect(rem).toBeGreaterThanOrEqual(64.125)
    expect(rem).toBeLessThan(64.25)
  })

  it('★배지가 켜지면 도구 글자 문턱도 올라간다 (실측 69rem)★', () => {
    const m = CSS.match(RE_TOOL_BADGED)
    expect(m, '.tabrow-badged .tabrow-toollabel 용 @container 규칙이 없다').not.toBeNull()
    const rem = Number(m![1])
    expect(rem).toBeGreaterThanOrEqual(68.875)
    expect(rem).toBeLessThan(69)
  })

  it('도구 글자 문턱이 메인 글자 문턱보다 낮다 — 긴 쪽(메인)을 먼저 접는다', () => {
    // 순서가 뒤집히면 메인 글자가 남아 있는데 도구 글자만 접혀 폭을 못 번다.
    const tool = Number(CSS.match(RE_TOOL)![1])
    const mainExpanded = Number(CSS.match(/@container\s+tabrow\s*\(max-width:\s*([\d.]+)rem\)\s*\{\s*\.tabrow-fit:has\(\.tabrow-expanded\)\s+\.tabrow-mainlabel/)![1])
    expect(tool).toBeLessThan(mainExpanded)
  })

  it('★도구 탭 여덟 중 사라지는 칸은 없다 — 글자만 접는다(§178)★', () => {
    expect(CSS).not.toMatch(/\.tabrow-toollabel\s*\{[^}]*visibility:\s*hidden/)
    // 버튼 자체를 숨기는 규칙이 붙으면 «있는 기능»이 사라진다.
    expect(CSS).not.toMatch(/\.tabrow-expanded\s+button\s*\{[^}]*display:\s*none/)
  })

  it('도구 글자의 기본값도 «보임» 이다 — 컨테이너쿼리를 모르면 종전 그대로', () => {
    const outside = CSS.replace(/@container[\s\S]*?\{[\s\S]*?\}\s*\}/g, '')
    expect(outside).not.toMatch(/\.tabrow-toollabel\s*\{[^}]*display:\s*none/)
  })
})
