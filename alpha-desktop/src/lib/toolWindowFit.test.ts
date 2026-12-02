/**
 * 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹‴ — 멀티호가 창이 처음부터 10단계를 담는가.
 *
 * ★기대값은 지어낸 수가 아니다★ `_measure_multibook_defaulth.cjs` 로 Electron
 * 오프스크린에서 출하된 CSS 그대로 잰 값이다(창 높이 220~1100 을 1px 씩):
 *   100% → 602 · 115% → 667 · 130% → 733 이 '스크롤 없이 10단계' 의 최소였다.
 * 아래 기대값은 그 최소 **이상**이어야 하고, 필요 이상으로 크면 안 된다.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  fitToolWindowPosition,
  fitToolWindowRect,
  keepToolWindowReachable,
  multibookPreferredHeight,
  toolPreferredSize,
  TOOLWIN_DEFAULT_H,
  TOOLWIN_MIN_H,
  TOOLWIN_MIN_W,
  TOOLWIN_TOP_MARGIN,
  TOOLWIN_BOTTOM_MARGIN,
  TOOLWIN_KEEP_X_PX,
  TOOLWIN_KEEP_Y_PX,
  TOOLWIN_DRAG_TOP_MARGIN,
} from './toolWindowFit'
import { useToolWindowStore } from '../store/useToolWindowStore'

describe('multibookPreferredHeight — 실측한 최소 창 높이를 재현한다', () => {
  it('100%(root 16px) — 실측 최소 602 이상이고 1px 넘게 넘치지 않는다', () => {
    const h = multibookPreferredHeight(16)
    expect(h).toBeGreaterThanOrEqual(602)
    expect(h).toBeLessThanOrEqual(603)
  })
  it('115%(root 18.4px) — 실측 최소 667', () => {
    const h = multibookPreferredHeight(18.4)
    expect(h).toBeGreaterThanOrEqual(667)
    expect(h).toBeLessThanOrEqual(668)
  })
  it('130%(root 20.8px) — 실측 최소 733', () => {
    const h = multibookPreferredHeight(20.8)
    expect(h).toBeGreaterThanOrEqual(733)
    expect(h).toBeLessThanOrEqual(734)
  })
  it('★px 로 박지 않았다★ 글자를 키우면 필요 높이도 함께 자란다', () => {
    expect(multibookPreferredHeight(20.8)).toBeGreaterThan(multibookPreferredHeight(16))
  })
  it('root 를 못 읽으면 16px 로 본다 — 0 이나 NaN 에 끌려가지 않는다', () => {
    expect(multibookPreferredHeight(0)).toBe(multibookPreferredHeight(16))
    expect(multibookPreferredHeight(Number.NaN)).toBe(multibookPreferredHeight(16))
  })
  it('종전 기본 560 으로는 어느 배율에서도 모자랐다 — 이 조각이 고치는 자리다', () => {
    for (const root of [16, 18.4, 20.8]) {
      expect(multibookPreferredHeight(root)).toBeGreaterThan(TOOLWIN_DEFAULT_H)
    }
  })
})

describe('toolPreferredSize — 멀티호가만 다르다', () => {
  it('멀티호가는 필요 높이를 받는다', () => {
    expect(toolPreferredSize('multibook', 16)).toEqual({ w: 900, h: multibookPreferredHeight(16) })
  })
  it('★나머지 일곱 부가서비스는 종전 900×560 그대로다★', () => {
    for (const t of ['training', 'wchart', 'theme', 'playback', 'marketplace', 'webhooks', 'analysis'] as const) {
      expect(toolPreferredSize(t, 16)).toEqual({ w: 900, h: TOOLWIN_DEFAULT_H })
      expect(toolPreferredSize(t, 20.8)).toEqual({ w: 900, h: TOOLWIN_DEFAULT_H })
    }
  })
})

describe('fitToolWindowRect — 화면 밖으로 내보내지 않는다', () => {
  const base = { w: 900, x: 120, y: 90 }
  it('앱 기본 창(1600×900) — 세 배율 모두 필요 높이를 그대로 받고 자리도 그대로다', () => {
    for (const root of [16, 18.4, 20.8]) {
      const h = multibookPreferredHeight(root)
      const r = fitToolWindowRect({ ...base, h, viewportW: 1600, viewportH: 900 })
      expect(r.h).toBe(h)
      expect(r.y).toBe(90)
      expect(r.y + r.h).toBeLessThanOrEqual(900 - TOOLWIN_BOTTOM_MARGIN)
    }
  })
  it('앱 최소 창(1280×720) 100% — 들어가되 자리를 위로 올려서 넣는다', () => {
    const h = multibookPreferredHeight(16)
    const r = fitToolWindowRect({ ...base, h, viewportW: 1280, viewportH: 720 })
    expect(r.h).toBe(h)                       // 높이는 깎이지 않는다
    expect(r.y).toBeLessThan(90)              // 대신 위로 올라간다
    expect(r.y).toBeGreaterThanOrEqual(TOOLWIN_TOP_MARGIN)
    expect(r.y + r.h).toBeLessThanOrEqual(720 - TOOLWIN_BOTTOM_MARGIN)
  })
  it('★못 담으면 담을 수 있는 만큼만 준다★ 최소 창 130% 는 733 이 애초에 안 들어간다', () => {
    const need = multibookPreferredHeight(20.8)
    const r = fitToolWindowRect({ ...base, h: need, viewportW: 1280, viewportH: 720 })
    expect(need).toBeGreaterThan(720 - TOOLWIN_TOP_MARGIN - TOOLWIN_BOTTOM_MARGIN)
    expect(r.h).toBe(720 - TOOLWIN_TOP_MARGIN - TOOLWIN_BOTTOM_MARGIN)
    expect(r.y + r.h).toBeLessThanOrEqual(720 - TOOLWIN_BOTTOM_MARGIN)  // 화면 밖으로 안 나간다
  })
  it('아주 낮은 뷰포트에서도 크기조절 하한(220) 밑으로는 안 내려간다', () => {
    const r = fitToolWindowRect({ ...base, h: 700, viewportW: 1280, viewportH: 200 })
    expect(r.h).toBe(TOOLWIN_MIN_H)
  })
  it('고객이 옮겨 둔 자리는 넘치지 않는 한 그대로 둔다', () => {
    const r = fitToolWindowRect({ ...base, y: 200, h: 400, viewportW: 1600, viewportH: 900 })
    expect(r.y).toBe(200)
  })
})

describe('useToolWindowStore — 처음 여는 회에만 앉힌다', () => {
  beforeEach(() => {
    useToolWindowStore.setState({ openTool: null, x: 120, y: 90, w: 900, h: 560, sizedByUser: false, movedByUser: false, minimized: false })
  })
  it('멀티호가를 열면 10단계가 담기는 높이로 열린다', () => {
    useToolWindowStore.getState().openToolWindow('multibook')
    const s = useToolWindowStore.getState()
    expect(s.openTool).toBe('multibook')
    expect(s.h).toBeGreaterThanOrEqual(602)
  })
  it('★고객이 크기를 조절했으면 앱이 두 번 다시 손대지 않는다★', () => {
    useToolWindowStore.getState().setSize(700, 400)
    expect(useToolWindowStore.getState().sizedByUser).toBe(true)
    useToolWindowStore.getState().openToolWindow('multibook')
    const s = useToolWindowStore.getState()
    expect(s.w).toBe(700)
    expect(s.h).toBe(400)
    expect(s.openTool).toBe('multibook')
  })
  it('다른 부가서비스는 종전 560 으로 열린다 — 멀티호가를 연 뒤에도', () => {
    useToolWindowStore.getState().openToolWindow('multibook')
    useToolWindowStore.getState().openToolWindow('wchart')
    expect(useToolWindowStore.getState().h).toBe(TOOLWIN_DEFAULT_H)
  })
  it('최소화 상태로 다시 열면 복원된다 — 종전 동작 그대로', () => {
    useToolWindowStore.getState().setMinimized(true)
    useToolWindowStore.getState().openToolWindow('multibook')
    expect(useToolWindowStore.getState().minimized).toBe(false)
  })
})

/**
 * 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗′ — 창을 **띄워 둔 채** 글자 크기를 바꾸면?
 *
 * 종전에는 크기를 여는 순간에만 앉혀서, 100% 로 열어 둔 멀티호가를 130% 로 키운
 * 고객의 10단계 호가가 다시 잘렸다(스크롤로 닿기는 한다 — 조각 ˣ¹″).
 * jsdom 의 `getComputedStyle(html).fontSize` 는 인라인 `style.fontSize` 를 그대로
 * 돌려주므로, 실제 앱에서 `applyAccessibility()` 가 하는 일과 같은 자리를 흉내낸다.
 */
describe('refitOpenWindow — 열어 둔 창을 새 배율에 다시 앉힌다', () => {
  beforeEach(() => {
    useToolWindowStore.setState({ openTool: null, x: 120, y: 90, w: 900, h: 560, sizedByUser: false, movedByUser: false, minimized: false })
    document.documentElement.style.fontSize = ''
    window.innerWidth = 1600
    window.innerHeight = 900
  })
  afterEach(() => {
    document.documentElement.style.fontSize = ''
  })

  it('100% 로 열어 둔 멀티호가는 130% 로 키우면 그 배율의 필요 높이를 받는다', () => {
    useToolWindowStore.getState().openToolWindow('multibook')
    const opened = useToolWindowStore.getState().h
    expect(opened).toBe(multibookPreferredHeight(16))
    document.documentElement.style.fontSize = '20.8px'
    useToolWindowStore.getState().refitOpenWindow()
    expect(useToolWindowStore.getState().h).toBe(multibookPreferredHeight(20.8))
    expect(useToolWindowStore.getState().h).toBeGreaterThanOrEqual(733)
  })

  it('★고객이 크기를 조절한 창은 여기서도 손대지 않는다★ 여는 자리와 같은 잣대다', () => {
    useToolWindowStore.getState().openToolWindow('multibook')
    useToolWindowStore.getState().setSize(700, 400)
    document.documentElement.style.fontSize = '20.8px'
    useToolWindowStore.getState().refitOpenWindow()
    const s = useToolWindowStore.getState()
    expect(s.w).toBe(700)
    expect(s.h).toBe(400)
  })

  it('★안 열려 있으면 아무 일도 안 한다★ 다음에 열릴 때 그 배율로 앉는다', () => {
    document.documentElement.style.fontSize = '20.8px'
    useToolWindowStore.getState().refitOpenWindow()
    expect(useToolWindowStore.getState().h).toBe(560)
    useToolWindowStore.getState().openToolWindow('multibook')
    expect(useToolWindowStore.getState().h).toBe(multibookPreferredHeight(20.8))
  })

  it('글자를 되돌리면 높이도 되돌아간다 — 앱이 정한 값은 배율을 따라간다', () => {
    document.documentElement.style.fontSize = '20.8px'
    useToolWindowStore.getState().openToolWindow('multibook')
    document.documentElement.style.fontSize = '16px'
    useToolWindowStore.getState().refitOpenWindow()
    expect(useToolWindowStore.getState().h).toBe(multibookPreferredHeight(16))
  })

  it('★화면 밖으로 내보내지 않는다★ 최소 창(1280x720)에서 130% 는 담을 수 있는 만큼만', () => {
    window.innerWidth = 1280
    window.innerHeight = 720
    useToolWindowStore.getState().openToolWindow('multibook')
    document.documentElement.style.fontSize = '20.8px'
    useToolWindowStore.getState().refitOpenWindow()
    const s = useToolWindowStore.getState()
    expect(s.h).toBe(720 - TOOLWIN_TOP_MARGIN - TOOLWIN_BOTTOM_MARGIN)
    expect(s.y + s.h).toBeLessThanOrEqual(720 - TOOLWIN_BOTTOM_MARGIN)
  })

  it('★나머지 일곱 부가서비스는 배율이 바뀌어도 560 그대로다★', () => {
    for (const t of ['training', 'wchart', 'theme', 'playback', 'marketplace', 'webhooks', 'analysis'] as const) {
      useToolWindowStore.setState({ openTool: null, x: 120, y: 90, w: 900, h: 560, sizedByUser: false, movedByUser: false, minimized: false })
      useToolWindowStore.getState().openToolWindow(t)
      document.documentElement.style.fontSize = '20.8px'
      useToolWindowStore.getState().refitOpenWindow()
      expect(useToolWindowStore.getState().h).toBe(TOOLWIN_DEFAULT_H)
    }
  })
})

/**
 * 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗″ — 앱 창(뷰포트)이 줄면 띄워 둔 창을 화면 안으로 되잡는가.
 *
 * ★지어낸 수가 아니다★ 1600×900 · 1280×720 은 실제 앱 값이다
 * (`electron/main.ts` 의 기본 크기와 `minWidth`/`minHeight`).
 * 드래그 상한도 소스 그대로다 — `ToolWindow.tsx:21~22`
 * `innerWidth - 120` · `innerHeight - 60`. 그 상한까지 옮겨 둔 창이
 * 1280×720 에서 어떻게 되는지가 이 조각이 잡는 자리다.
 */
describe('reclaimOpenWindow — 앱 창이 줄어도 제목바를 잡을 수 있다', () => {
  beforeEach(() => {
    useToolWindowStore.setState({ openTool: null, x: 120, y: 90, w: 900, h: 560, sizedByUser: false, movedByUser: false, minimized: false })
    document.documentElement.style.fontSize = ''
    window.innerWidth = 1600
    window.innerHeight = 900
  })
  afterEach(() => {
    document.documentElement.style.fontSize = ''
  })

  it('★1600x900 구석에 둔 창이 1280x720 에서 통째로 화면 밖에 남지 않는다★', () => {
    useToolWindowStore.getState().openToolWindow('training')
    // 드래그 상한까지 옮긴다 — ToolWindow.tsx 가 허용하는 가장 먼 자리다.
    useToolWindowStore.getState().setPos(1600 - 120, 900 - 60)
    window.innerWidth = 1280
    window.innerHeight = 720
    useToolWindowStore.getState().reclaimOpenWindow()
    const s = useToolWindowStore.getState()
    // ★구석에 둔 것은 구석에 둔 채 되잡는다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗‴)★ 화면 한가운데로
    //   끌어올리지 않는다 — 잣대는 드래그 상한 한 벌이다.
    expect(s.x).toBe(1280 - TOOLWIN_KEEP_X_PX)
    expect(s.y).toBe(720 - TOOLWIN_KEEP_Y_PX)
    expect(s.y).toBeGreaterThanOrEqual(TOOLWIN_DRAG_TOP_MARGIN)
  })

  it('★고객이 크기를 정한 창도 자리는 되잡는다 — 크기는 한 픽셀도 안 건드린다★', () => {
    useToolWindowStore.getState().openToolWindow('training')
    useToolWindowStore.getState().setSize(1000, 800)
    useToolWindowStore.getState().setPos(1480, 840)
    window.innerWidth = 1280
    window.innerHeight = 720
    useToolWindowStore.getState().reclaimOpenWindow()
    const s = useToolWindowStore.getState()
    expect(s.w).toBe(1000)
    expect(s.h).toBe(800)
    // 담을 수 없는 높이라 아랫단은 넘치지만, 제목바는 드래그 상한 자리에서 잡을 수 있다.
    expect(s.x).toBe(1280 - TOOLWIN_KEEP_X_PX)
    expect(s.y).toBe(720 - TOOLWIN_KEEP_Y_PX)
  })

  it('★뷰포트가 그대로면 아래·오른쪽으로 끌어 둔 창을 되돌리지 않는다★ (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗‴)', () => {
    useToolWindowStore.getState().openToolWindow('training')
    // 고객이 매매 화면을 보려고 창을 구석으로 민 자리 — 드래그가 허용하는 상한이다.
    useToolWindowStore.getState().setPos(1600 - 120, 900 - 60)
    useToolWindowStore.getState().reclaimOpenWindow()
    const s = useToolWindowStore.getState()
    expect(s.x).toBe(1600 - 120)
    expect(s.y).toBe(900 - 60)
  })

  it('★고객이 크기를 정한 창도 같다 — 끌어 둔 자리를 되돌리지 않는다★', () => {
    useToolWindowStore.getState().openToolWindow('training')
    useToolWindowStore.getState().setSize(1000, 800)
    useToolWindowStore.getState().setPos(1600 - 120, 900 - 60)
    useToolWindowStore.getState().reclaimOpenWindow()
    const s = useToolWindowStore.getState()
    expect(s.x).toBe(1600 - 120)
    expect(s.y).toBe(900 - 60)
    expect(s.w).toBe(1000)
    expect(s.h).toBe(800)
  })

  it('★안 열려 있으면 아무 일도 안 한다★', () => {
    useToolWindowStore.setState({ openTool: null, x: 1480, y: 840, w: 900, h: 560, sizedByUser: false })
    window.innerWidth = 1280
    window.innerHeight = 720
    useToolWindowStore.getState().reclaimOpenWindow()
    const s = useToolWindowStore.getState()
    expect(s.x).toBe(1480)
    expect(s.y).toBe(840)
  })

  it('★화면 안에 이미 있으면 창을 옮기지 않는다★ 저사양 PC 에서 헛되이 다시 그리지 않는다', () => {
    useToolWindowStore.getState().openToolWindow('training')
    const before = useToolWindowStore.getState()
    useToolWindowStore.getState().reclaimOpenWindow()
    const after = useToolWindowStore.getState()
    expect(after.x).toBe(before.x)
    expect(after.y).toBe(before.y)
    expect(after.w).toBe(before.w)
    expect(after.h).toBe(before.h)
  })

  it('앱이 정한 크기는 창이 좁아지면 줄고 넓어지면 되돌아온다(멀티호가 130%)', () => {
    document.documentElement.style.fontSize = '20.8px'
    useToolWindowStore.getState().openToolWindow('multibook')
    expect(useToolWindowStore.getState().h).toBe(multibookPreferredHeight(20.8))
    window.innerHeight = 720
    useToolWindowStore.getState().reclaimOpenWindow()
    expect(useToolWindowStore.getState().h).toBe(720 - TOOLWIN_TOP_MARGIN - TOOLWIN_BOTTOM_MARGIN)
    window.innerHeight = 900
    useToolWindowStore.getState().reclaimOpenWindow()
    expect(useToolWindowStore.getState().h).toBe(multibookPreferredHeight(20.8))
  })

  it('★배율은 여기서 다시 세지 않는다 — 뷰포트만 바뀐 회에는 글자 갈래를 건드리지 않는다★', () => {
    useToolWindowStore.getState().openToolWindow('multibook')
    expect(useToolWindowStore.getState().h).toBe(multibookPreferredHeight(16))
    window.innerWidth = 1440
    useToolWindowStore.getState().reclaimOpenWindow()
    expect(useToolWindowStore.getState().h).toBe(multibookPreferredHeight(16))
  })
})

/**
 * 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗ — 글자 크기를 바꿔도 고객이 구석에 밀어 둔 자리는 그대로다.
 *
 * 종전 `refitOpenWindow` 는 배율이 바뀔 때마다 `fitToolWindowRect` 의 자리(창이 통째로
 * 보이는 자리)로 다시 앉혔다. 그래서 (1480,840) 에 밀어 둔 창이 글자를 한 단계만
 * 키워도 (1240,300) 으로 끌려 올라갔다 — 뷰포트가 바뀔 때 고친 것과 같은 불평이다.
 *
 * ★두 갈래를 갈라 놓는다★ 앱이 놓아둔 창은 종전 그대로 통째로 보이는 자리에 앉힌다.
 * 묶어 두면 글자를 키워 커진 창의 아랫단이 화면 밖으로 나가 손도 못 댄다.
 */
describe('refitOpenWindow — 고객이 끌어다 둔 자리는 배율이 바뀌어도 지킨다 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗)', () => {
  beforeEach(() => {
    useToolWindowStore.setState({ openTool: null, x: 120, y: 90, w: 900, h: 560, sizedByUser: false, movedByUser: false, minimized: false })
    document.documentElement.style.fontSize = '16px'
    window.innerWidth = 1600
    window.innerHeight = 900
  })
  afterEach(() => {
    document.documentElement.style.fontSize = ''
  })

  it('★구석에 밀어 둔 창은 글자를 키워도 한 픽셀도 안 움직인다★', () => {
    useToolWindowStore.getState().openToolWindow('multibook')
    useToolWindowStore.getState().setPos(1480, 840)
    document.documentElement.style.fontSize = '20.8px'
    useToolWindowStore.getState().refitOpenWindow()
    const s = useToolWindowStore.getState()
    expect({ x: s.x, y: s.y }).toEqual({ x: 1480, y: 840 })
    // 자리를 지켜도 **크기는 새 배율로 다시 앉힌다** — 10단계 호가가 잘리던 것이 이 자리다.
    expect(s.h).toBe(multibookPreferredHeight(20.8))
  })

  it('종전에는 같은 회에서 자리가 끌려 올라갔다 — 그 옛 자리를 못박아 회귀를 막는다', () => {
    const old = fitToolWindowRect({ w: 900, h: 560, x: 1480, y: 840, viewportW: 1600, viewportH: 900 })
    expect({ x: old.x, y: old.y }).toEqual({ x: 1240, y: 300 })
    useToolWindowStore.getState().openToolWindow('training')
    useToolWindowStore.getState().setPos(1480, 840)
    useToolWindowStore.getState().refitOpenWindow()
    const s = useToolWindowStore.getState()
    expect(s.x).not.toBe(old.x)
    expect(s.y).not.toBe(old.y)
  })

  it('끌어다 둔 창도 앱 창 밖으로는 안 남긴다 — 제목바는 잡을 수 있다', () => {
    useToolWindowStore.getState().openToolWindow('training')
    useToolWindowStore.getState().setPos(1480, 840)
    window.innerWidth = 1280
    window.innerHeight = 720
    document.documentElement.style.fontSize = '20.8px'
    useToolWindowStore.getState().refitOpenWindow()
    const s = useToolWindowStore.getState()
    expect({ x: s.x, y: s.y }).toEqual({ x: 1280 - TOOLWIN_KEEP_X_PX, y: 720 - TOOLWIN_KEEP_Y_PX })
  })

  it('★안 옮긴 창은 종전 그대로다★ 앱이 놓아둔 창까지 묶으면 커진 아랫단이 화면 밖으로 나간다', () => {
    window.innerWidth = 1280
    window.innerHeight = 720
    useToolWindowStore.getState().openToolWindow('multibook')
    expect(useToolWindowStore.getState().movedByUser).toBe(false)
    document.documentElement.style.fontSize = '20.8px'
    useToolWindowStore.getState().refitOpenWindow()
    const s = useToolWindowStore.getState()
    // 720 짜리 앱 창에는 130% 멀티호가가 애초에 안 들어간다 — 담을 수 있는 만큼만 주고
    // 자리는 통째로 보이는 자리(위 여백)로 앉힌다. 여기서 y 를 90 에 묶으면 20px 이 밖이다.
    expect(s.h).toBe(720 - TOOLWIN_TOP_MARGIN - TOOLWIN_BOTTOM_MARGIN)
    expect(s.y).toBe(TOOLWIN_TOP_MARGIN)
    expect(s.y + s.h).toBeLessThanOrEqual(720 - TOOLWIN_BOTTOM_MARGIN)
  })

  it('제목바 드래그만이 「고객이 옮겼다」로 센다 — 크기조절은 자리 갈래를 안 바꾼다', () => {
    useToolWindowStore.getState().openToolWindow('training')
    useToolWindowStore.getState().setSize(700, 400)
    expect(useToolWindowStore.getState().movedByUser).toBe(false)
  })

  it('★크기를 고객이 정한 창은 여기서 여전히 아무것도 안 한다★ 자리 갈래가 그 앞을 못 지나간다', () => {
    useToolWindowStore.getState().openToolWindow('multibook')
    useToolWindowStore.getState().setSize(700, 400)
    useToolWindowStore.getState().setPos(1480, 840)
    const before = useToolWindowStore.getState()
    document.documentElement.style.fontSize = '20.8px'
    useToolWindowStore.getState().refitOpenWindow()
    const after = useToolWindowStore.getState()
    expect({ x: after.x, y: after.y, w: after.w, h: after.h }).toEqual({ x: before.x, y: before.y, w: before.w, h: before.h })
  })
})

describe('fitToolWindowPosition — 자리만 되잡는다', () => {
  it('크기를 돌려주지 않는다(호출자가 고객의 크기를 그대로 쥔다)', () => {
    const p = fitToolWindowPosition({ x: 1480, y: 840, h: 800, viewportW: 1280, viewportH: 720 })
    expect(Object.keys(p).sort()).toEqual(['x', 'y'])
  })
  it('왼쪽 위로는 여백 밖으로 밀지 않는다', () => {
    const p = fitToolWindowPosition({ x: -50, y: -50, h: 400, viewportW: 1280, viewportH: 720 })
    expect(p.x).toBe(0)
    expect(p.y).toBe(TOOLWIN_TOP_MARGIN)
  })
  it('아래로 넘치면 그만큼만 위로 올린다', () => {
    const p = fitToolWindowPosition({ x: 100, y: 500, h: 400, viewportW: 1280, viewportH: 720 })
    expect(p.y).toBe(720 - TOOLWIN_BOTTOM_MARGIN - 400)
  })
  it('`fitToolWindowRect` 와 같은 자리를 낸다 — 계산이 두 벌이 아니다', () => {
    const r = fitToolWindowRect({ w: 900, h: 400, x: 1480, y: 840, viewportW: 1280, viewportH: 720 })
    const p = fitToolWindowPosition({ x: 1480, y: 840, h: r.h, viewportW: 1280, viewportH: 720 })
    expect(p).toEqual({ x: r.x, y: r.y })
  })
})

describe('keepToolWindowReachable — 드래그와 되잡기가 한 벌이다 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗‴)', () => {
  it('★드래그 상한 자리는 한 픽셀도 안 움직인다★ 두 잣대가 갈리면 여기서 어긋난다', () => {
    const p = keepToolWindowReachable({
      x: 1600 - TOOLWIN_KEEP_X_PX,
      y: 900 - TOOLWIN_KEEP_Y_PX,
      viewportW: 1600,
      viewportH: 900,
    })
    expect(p).toEqual({ x: 1600 - TOOLWIN_KEEP_X_PX, y: 900 - TOOLWIN_KEEP_Y_PX })
  })
  it('상한을 넘긴 자리는 상한까지만 당긴다(제목바를 잡을 수 있다)', () => {
    const p = keepToolWindowReachable({ x: 1480, y: 840, viewportW: 1280, viewportH: 720 })
    expect(p).toEqual({ x: 1280 - TOOLWIN_KEEP_X_PX, y: 720 - TOOLWIN_KEEP_Y_PX })
  })
  it('왼쪽 위로도 드래그와 같은 여백에서 멈춘다', () => {
    const p = keepToolWindowReachable({ x: -50, y: -50, viewportW: 1280, viewportH: 720 })
    expect(p).toEqual({ x: 0, y: TOOLWIN_DRAG_TOP_MARGIN })
  })
  it('창 높이를 안 본다 — 잡을 수 있느냐는 제목바만의 문제다', () => {
    const a = keepToolWindowReachable({ x: 300, y: 400, viewportW: 1280, viewportH: 720 })
    expect(a).toEqual({ x: 300, y: 400 })
  })
})

/**
 * 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗′ — 창을 **닫았다 다시 열면** 밀어 둔 자리가 그대로인가.
 *
 * ★먼저 쟀다(항목이 시킨 것)★ `useToolWindowStore` 는 `persist` 미들웨어를 **안 쓴다**
 * (`create(...)` 한 겹뿐 — 같은 폴더의 `useAppStore`·`useLayoutStore`·`useEnvSettingsStore`·
 *  `useChartSettingsStore`·`useAccessibilityStore` 는 쓴다). 그래서 자리 기억은 **세션 안뿐**
 * 이고 앱을 껐다 켜면 기본값 (120,90) 으로 돌아간다. 여기서 지키는 것은 **앱을 켜 둔 채
 * 창을 닫았다 다시 여는 회**다 — 부가서비스 여덟 개를 오가며 쓰는 고객이 하루에 몇 번씩
 * 하는 일이고, 그때마다 밀어 둔 자리가 사라졌다.
 */
describe('openToolWindow — 다시 열 때도 고객이 둔 자리를 지킨다 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗′)', () => {
  beforeEach(() => {
    useToolWindowStore.setState({ openTool: null, x: 120, y: 90, w: 900, h: 560, sizedByUser: false, movedByUser: false, minimized: false })
    document.documentElement.style.fontSize = '16px'
    window.innerWidth = 1600
    window.innerHeight = 900
  })
  afterEach(() => {
    document.documentElement.style.fontSize = ''
  })

  it('★구석에 밀어 둔 창을 닫았다 다시 열면 그 자리 그대로다★', () => {
    useToolWindowStore.getState().openToolWindow('training')
    useToolWindowStore.getState().setPos(1480, 840)
    useToolWindowStore.getState().close()
    useToolWindowStore.getState().openToolWindow('training')
    const s = useToolWindowStore.getState()
    expect({ x: s.x, y: s.y }).toEqual({ x: 1480, y: 840 })
  })

  it('종전에는 다시 여는 회에 (1240,300) 으로 끌려 올라갔다 — 그 옛 자리를 못박아 회귀를 막는다', () => {
    const old = fitToolWindowRect({ w: 900, h: 560, x: 1480, y: 840, viewportW: 1600, viewportH: 900 })
    expect({ x: old.x, y: old.y }).toEqual({ x: 1240, y: 300 })
    useToolWindowStore.getState().openToolWindow('training')
    useToolWindowStore.getState().setPos(1480, 840)
    useToolWindowStore.getState().close()
    useToolWindowStore.getState().openToolWindow('training')
    const s = useToolWindowStore.getState()
    expect(s.x).not.toBe(old.x)
    expect(s.y).not.toBe(old.y)
  })

  it('다시 열어도 **크기는** 그 배율로 앉는다 — 자리만 고객 것이다', () => {
    useToolWindowStore.getState().openToolWindow('multibook')
    useToolWindowStore.getState().setPos(1480, 840)
    useToolWindowStore.getState().close()
    document.documentElement.style.fontSize = '20.8px'
    useToolWindowStore.getState().openToolWindow('multibook')
    const s = useToolWindowStore.getState()
    expect({ x: s.x, y: s.y }).toEqual({ x: 1480, y: 840 })
    expect(s.h).toBe(multibookPreferredHeight(20.8))
  })

  it('★안 옮긴 창은 종전 그대로 앱이 앉히는 자리다★ 묶어 두면 아랫단이 화면 밖으로 나간다', () => {
    window.innerWidth = 1280
    window.innerHeight = 720
    document.documentElement.style.fontSize = '20.8px'
    useToolWindowStore.getState().openToolWindow('multibook')
    const s = useToolWindowStore.getState()
    expect(s.movedByUser).toBe(false)
    expect(s.h).toBe(720 - TOOLWIN_TOP_MARGIN - TOOLWIN_BOTTOM_MARGIN)
    expect(s.y).toBe(TOOLWIN_TOP_MARGIN)
    expect(s.y + s.h).toBeLessThanOrEqual(720 - TOOLWIN_BOTTOM_MARGIN)
  })

  it('★닫아 둔 사이 앱 창이 줄면, 다시 열 때 화면 밖에 띄우지 않는다★ (크기를 고객이 정한 창)', () => {
    useToolWindowStore.getState().openToolWindow('training')
    useToolWindowStore.getState().setSize(700, 400)
    useToolWindowStore.getState().setPos(1480, 840)
    useToolWindowStore.getState().close()
    // 창이 닫혀 있는 동안에는 `reclaimOpenWindow` 가 아무 일도 안 한다(`openTool` 이 null).
    window.innerWidth = 1280
    window.innerHeight = 720
    useToolWindowStore.getState().reclaimOpenWindow()
    expect(useToolWindowStore.getState().x).toBe(1480)
    useToolWindowStore.getState().openToolWindow('training')
    const s = useToolWindowStore.getState()
    expect({ x: s.x, y: s.y }).toEqual({ x: 1280 - TOOLWIN_KEEP_X_PX, y: 720 - TOOLWIN_KEEP_Y_PX })
    // 크기는 여전히 고객 것이다 — 자리만 되잡았다.
    expect({ w: s.w, h: s.h }).toEqual({ w: 700, h: 400 })
  })

  it('안 옮긴 창도 닫아 둔 사이 앱 창이 줄면 화면 안에 뜬다 (크기를 고객이 정한 창)', () => {
    useToolWindowStore.getState().openToolWindow('training')
    useToolWindowStore.getState().setSize(700, 400)
    useToolWindowStore.getState().close()
    window.innerWidth = 1280
    window.innerHeight = 720
    useToolWindowStore.getState().openToolWindow('training')
    const s = useToolWindowStore.getState()
    expect(s.x).toBeLessThanOrEqual(1280 - TOOLWIN_KEEP_X_PX)
    expect(s.y).toBeLessThanOrEqual(720 - TOOLWIN_KEEP_Y_PX)
    expect({ w: s.w, h: s.h }).toEqual({ w: 700, h: 400 })
  })
})

/**
 * 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗‴ — 앱 창을 줄일 때, **안 옮긴 창**은 통째로 보이는 자리로 되잡는다.
 *
 * 종전 `reclaimOpenWindow` 는 자리 갈래가 하나뿐이라(`keepToolWindowReachable`) 고객이
 * 옮긴 적도 없는 창까지 드래그 잣대로 묶었다. 그 잣대는 '제목바만 잡히면 된다' 라
 * 창 아랫단이 화면 밖으로 나가도 그냥 둔다 — 앱이 놓아둔 기본 자리(120,90)의 멀티호가는
 * 앱 창을 최소(1280×720)로 줄이면 아랫단이 화면 밖에 남았다.
 *
 * 이제 여는 회(`openToolWindow`)·배율이 바뀌는 회(`refitOpenWindow`)와 **같은 한 벌**이다.
 */
describe('reclaimOpenWindow — 안 옮긴 창은 앱이 앉히는 자리로 되잡는다 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗‴)', () => {
  beforeEach(() => {
    useToolWindowStore.setState({ openTool: null, x: 120, y: 90, w: 900, h: 560, sizedByUser: false, movedByUser: false, minimized: false })
    document.documentElement.style.fontSize = ''
    window.innerWidth = 1600
    window.innerHeight = 900
  })
  afterEach(() => {
    document.documentElement.style.fontSize = ''
  })

  it('★앱 최소창(1280×720)에서 멀티호가 아랫단이 화면 밖에 남지 않는다★ 130%', () => {
    document.documentElement.style.fontSize = '20.8px'
    useToolWindowStore.getState().openToolWindow('multibook')
    window.innerWidth = 1280
    window.innerHeight = 720
    useToolWindowStore.getState().reclaimOpenWindow()
    const s = useToolWindowStore.getState()
    expect(s.y + s.h).toBeLessThanOrEqual(720)
    expect(s.y).toBe(TOOLWIN_TOP_MARGIN)
  })

  it('종전에는 같은 회에서 자리가 90 에 남아 아랫단 20px 이 화면 밖이었다 — 그 옛 자리를 못박아 회귀를 막는다', () => {
    document.documentElement.style.fontSize = '20.8px'
    useToolWindowStore.getState().openToolWindow('multibook')
    window.innerWidth = 1280
    window.innerHeight = 720
    useToolWindowStore.getState().reclaimOpenWindow()
    const s = useToolWindowStore.getState()
    expect(s.y).not.toBe(90)
    // 옛 갈래(드래그 잣대)가 냈던 자리를 그대로 적어 둔다 — 되돌아오면 여기서 걸린다.
    expect(keepToolWindowReachable({ x: 120, y: 90, viewportW: 1280, viewportH: 720 })).toEqual({ x: 120, y: 90 })
    expect(90 + s.h).toBeGreaterThan(720)
  })

  it('★고객이 끌어다 둔 창은 여기서 한 픽셀도 안 움직인다★ 두 갈래가 갈려 있다', () => {
    document.documentElement.style.fontSize = '20.8px'
    useToolWindowStore.getState().openToolWindow('multibook')
    useToolWindowStore.getState().setPos(1480, 840)
    window.innerWidth = 1280
    window.innerHeight = 720
    useToolWindowStore.getState().reclaimOpenWindow()
    const s = useToolWindowStore.getState()
    expect(s.x).toBe(1280 - TOOLWIN_KEEP_X_PX)
    expect(s.y).toBe(720 - TOOLWIN_KEEP_Y_PX)
  })

  it('★세 방아쇠가 한 벌이다★ 여는 회·배율이 바뀌는 회·뷰포트가 바뀌는 회가 같은 자리를 낸다', () => {
    document.documentElement.style.fontSize = '20.8px'
    // (1) 뷰포트가 바뀌는 회
    useToolWindowStore.getState().openToolWindow('multibook')
    window.innerWidth = 1280
    window.innerHeight = 720
    useToolWindowStore.getState().reclaimOpenWindow()
    const byReclaim = { x: useToolWindowStore.getState().x, y: useToolWindowStore.getState().y }
    // (2) 배율이 바뀌는 회
    useToolWindowStore.setState({ x: 120, y: 90, w: 900, h: 560 })
    useToolWindowStore.getState().refitOpenWindow()
    const byRefit = { x: useToolWindowStore.getState().x, y: useToolWindowStore.getState().y }
    // (3) 여는 회
    useToolWindowStore.setState({ openTool: null, x: 120, y: 90, w: 900, h: 560 })
    useToolWindowStore.getState().openToolWindow('multibook')
    const byOpen = { x: useToolWindowStore.getState().x, y: useToolWindowStore.getState().y }
    expect(byRefit).toEqual(byReclaim)
    expect(byOpen).toEqual(byReclaim)
  })

  it('★화면 안에 이미 통째로 들어와 있으면 한 번도 안 옮긴다★ 저사양 PC 에서 헛되이 다시 그리지 않는다', () => {
    useToolWindowStore.getState().openToolWindow('training')
    const before = useToolWindowStore.getState()
    const seen: Array<{ x: number; y: number; w: number; h: number }> = []
    const un = useToolWindowStore.subscribe((s) => seen.push({ x: s.x, y: s.y, w: s.w, h: s.h }))
    // 앱 창을 1600 → 1280 · 900 → 720 으로 1px 씩 줄인다(rAF 로 프레임당 한 번).
    for (let i = 0; i < 181; i++) {
      window.innerWidth = Math.max(1280, 1600 - i * 2)
      window.innerHeight = 900 - i
      useToolWindowStore.getState().reclaimOpenWindow()
    }
    un()
    expect(seen).toEqual([])
    const after = useToolWindowStore.getState()
    expect({ x: after.x, y: after.y, w: after.w, h: after.h }).toEqual({ x: before.x, y: before.y, w: before.w, h: before.h })
  })

  it('★창을 닫아 둔 채 앱 창을 끌어도 구독자를 깨우지 않는다★ (`App.tsx` 의 resize 는 늘 이 함수를 부른다)', () => {
    const seen: unknown[] = []
    const un = useToolWindowStore.subscribe((s) => seen.push(s))
    for (let i = 0; i < 60; i++) {
      window.innerHeight = 900 - i
      useToolWindowStore.getState().reclaimOpenWindow()
      useToolWindowStore.getState().refitOpenWindow()
    }
    un()
    expect(seen).toEqual([])
  })

  it('★크기를 고객이 정한 창은 종전 그대로 드래그 잣대다★ 앱이 그 창의 높이를 다시 세지 않는다', () => {
    useToolWindowStore.getState().openToolWindow('training')
    useToolWindowStore.getState().setSize(900, 800)
    window.innerWidth = 1280
    window.innerHeight = 720
    useToolWindowStore.getState().reclaimOpenWindow()
    const s = useToolWindowStore.getState()
    expect({ w: s.w, h: s.h }).toEqual({ w: 900, h: 800 })
    expect({ x: s.x, y: s.y }).toEqual({ x: 120, y: 90 })
  })
})
