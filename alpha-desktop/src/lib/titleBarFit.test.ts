// @vitest-environment node
// ↑ 이 시험은 소스 글자와 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
/**
 * 타이틀바 한 줄이 «겹치지» 않는다는 것을 소스로 못박는다.
 *
 * ★왜 생겼나(실측 2026-09-14 — 추측 0건, 빌드된 실앱을 띄워 쟀다)★
 *   `_press_titlebar.cjs`(Electron 오프스크린 · 실제 dist · 5폭 × 4배율 = 20조합)로
 *   재 보니, 정중앙 로고가 `absolute left-1/2 -translate-x-1/2` 였던 탓에
 *   **1280×720 · 큰글씨 145% 에서 [🔄 새로고침] 위로 56.1px 겹쳤고**,
 *   그 칸 한가운데를 `document.elementFromPoint` 로 찍으니 **[v1.0.35] 가 받았다**
 *   (로고 안의 버전 버튼만 `pointer-events-auto` 다). 1366×768/145% 도 13.1px 겹쳤다.
 *   즉 고객이 [🔄 새로고침] 을 눌러도 새로고침이 아니라 «업데이트 확인» 이 돌았다.
 *
 * 고친 방법은 3칸 격자(`1fr auto 1fr`)다. 가운데 칸이 **자리를 나눠 받으므로**
 * 좁아지면 겹치는 대신 옆으로 밀린다(넓을 때 위치는 20조합 중 18조합에서 전과 동일).
 * 단 격자만으로는 오른쪽 칸들이 **찌그러진다** — 실측에서 [🔄 새로고침] 글자가
 * 두 줄로 꺾여 버튼이 60px 이 되었다(줄 높이 52.2px). 그래서 `shrink-0` 을 함께 건다.
 *
 * 이 테스트는 그 두 가지가 되돌아가지 않게 **소스를 읽어** 지킨다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

const SRC = readFileSync(resolve(__dirname, '../components/TitleBar.tsx'), 'utf-8')
/** 주석은 빼고 «실제로 렌더되는» 클래스만 본다 — 위 설명이 판정을 통과시키면 안 된다. */
const CODE = SRC.replace(/\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')

describe('TitleBar — 가운데 로고가 좌·우 묶음과 겹치지 않는다', () => {
  it('★정중앙 로고를 절대 위치로 띄우지 않는다★', () => {
    // `absolute left-1/2` 로 되돌리면 다시 겹치고, 겹친 만큼 클릭을 가져간다.
    expect(CODE).not.toMatch(/absolute\s+left-1\/2/)
  })

  it('타이틀바 줄은 3칸 격자다 — 가운데 칸이 자리를 나눠 받는다', () => {
    expect(CODE).toMatch(/drag-region[^"]*grid grid-cols-\[1fr_auto_1fr\]/)
  })

  it('★오른쪽 묶음의 칸은 하나도 줄어들지 않는다★', () => {
    // 줄어들면 글자가 두 줄로 꺾여 줄 높이를 넘는다(실측 60px > 52.2px).
    const right = CODE.slice(CODE.indexOf('no-drag justify-end'))
    const classes = Array.from(right.matchAll(/className="([^"]*)"/g)).map((m) => m[1])
    expect(classes.length).toBeGreaterThanOrEqual(8) // 글자 넷 + 구분선 + 창 컨트롤 셋
    for (const c of classes) {
      expect(c.includes('shrink-0'), `줄어들 수 있는 칸이 남아 있다: ${c.slice(0, 50)}`).toBe(true)
    }
  })

  it('창 컨트롤(최소화·최대화·닫기)은 특히 줄면 안 된다 — 셋 다 shrink-0', () => {
    const win = Array.from(CODE.matchAll(/className="([^"]*w-7 h-7[^"]*)"/g)).map((m) => m[1])
    expect(win.length).toBe(3)
    for (const c of win) expect(c).toMatch(/shrink-0/)
  })
})

/**
 * ★두 번째 결함 — 덮개가 창 컨트롤까지 먹었다 (조각 ᵗᵃᵇ-b³ᶜ)★
 *
 * 실측(2026-09-15, 같은 하네스에 `TB_KEEP_OVERLAY=1` — 하루 1회 안내를 «걷어내지 않고»
 * 그대로 두고 쟀다): `DailyLaunchModal`(`fixed inset-0 z-[60]`)이 떠 있는 동안
 * **20조합 전부에서 타이틀바 아홉 칸이 모두** `DIV[absolute inset-0 bg-black/80 …]`
 * 에게 클릭을 빼앗겼다(최소화·최대화·닫기 포함). 창틀이 없는 앱이라 그 셋이
 * 창을 줄이거나 닫는 유일한 자리다 — 그 동안 고객은 Alt+F4 로 나가야 했다.
 *
 * 고친 방법: 창 컨트롤 셋만 `relative z-[130]` 묶음에 넣어 전면 덮개 위에 남긴다.
 * 앱 동작(설정·마이페이지·로그아웃·새로고침)은 종전대로 덮개가 막는다.
 */
describe('TitleBar — 덮개가 떠 있어도 창을 닫을 수 있다', () => {
  /** `src/` 안의 «전면 덮개»(fixed inset-0 z-[n]) 가 쓰는 z 의 최대값. */
  function maxFullScreenOverlayZ(): number {
    const files = readdirSync(resolve(__dirname, '..'), { recursive: true, encoding: 'utf-8' })
      .filter((f) => typeof f === 'string' && f.endsWith('.tsx'))
    let max = 0
    for (const f of files) {
      const code = readFileSync(resolve(__dirname, '..', f), 'utf-8')
        .replace(/\/\/.*$/gm, '')
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
      for (const m of code.matchAll(/fixed inset-0[^"`]*?z-\[(\d+)\]/g)) {
        max = Math.max(max, Number(m[1]))
      }
    }
    return max
  }

  it('★창 컨트롤 셋은 한 묶음에 들어가 덮개 위에 남는다★', () => {
    // `relative` 없이 z 만 주면 듣지 않는다(위치가 static 인 칸에는 z-index 가 안 먹는다).
    expect(CODE).toMatch(/className="[^"]*shrink-0[^"]*relative z-\[130\][^"]*"/)
  })

  it('그 묶음 안에 최소화·최대화·닫기 셋이 다 들어 있다', () => {
    const i = CODE.indexOf('relative z-[130]')
    expect(i).toBeGreaterThan(0)
    const tail = CODE.slice(i)
    const end = tail.indexOf('</div>')
    const inside = tail.slice(0, end)
    expect(Array.from(inside.matchAll(/w-7 h-7/g)).length).toBe(3)
  })

  it('★그 z 는 전면 덮개 가운데 가장 높은 것보다 위다★', () => {
    // 새 모달이 더 높은 z 로 들어오면 여기서 먼저 걸린다 — 닫기 버튼이 다시 묻히지 않게.
    expect(130).toBeGreaterThan(maxFullScreenOverlayZ())
  })

  it('앱 동작 칸(설정·마이페이지·로그아웃·새로고침)은 올리지 않는다 — 모달이 막아야 할 쪽이다', () => {
    // 덮개 위로 올린 것은 창 컨트롤 묶음 «하나»뿐이어야 한다.
    expect(Array.from(CODE.matchAll(/z-\[130\]/g)).length).toBe(1)
  })
})
