/**
 * useToolWindowStore — 부가서비스 '새 창'(플로팅 윈도우) 상태 (#28)
 *
 * 부가서비스(트레이닝·W차트·멀티호가·테마·호가플레이어·전략마켓·웹훅·투자분석)를
 * 메인 화면을 덮지 않는 이동·크기조절 가능한 창으로 띄운다. 최소화/최대화/닫기 지원.
 * (Electron 멀티프로세스 창이 아니라 앱 내부 오버레이 창 — 상태 공유·구현 단순.)
 */
import { create } from 'zustand'
import type { MainTab } from './useLayoutStore'
import {
  fitToolWindowRect,
  keepToolWindowReachable,
  toolPreferredSize,
  TOOLWIN_DEFAULT_H,
  TOOLWIN_DEFAULT_W,
} from '../lib/toolWindowFit'

/** 현재 root 글자 크기(px). 접근성 '글자 크게' 는 html font-size 를 % 로 바꾼다. */
function rootFontPx(): number {
  if (typeof document === 'undefined') return 16
  const v = parseFloat(getComputedStyle(document.documentElement).fontSize)
  return Number.isFinite(v) && v > 0 ? v : 16
}
function viewport(): { w: number; h: number } {
  if (typeof window === 'undefined') return { w: 1600, h: 900 }
  return { w: window.innerWidth || 1600, h: window.innerHeight || 900 }
}

export interface ToolWindowState {
  openTool: MainTab | null       // 열린 부가서비스(하나). null=닫힘
  minimized: boolean
  maximized: boolean
  x: number
  y: number
  w: number
  h: number
  /** 고객이 직접 크기를 조절했나 — true 면 앱이 크기를 두 번 다시 손대지 않는다. */
  sizedByUser: boolean
  /**
   * 고객이 창을 직접 끌어다 놓았나 — true 면 앱이 **자리**를 다시 고르지 않는다.
   * (`setPos` 는 전 소스 통틀어 제목바 드래그 한 곳에서만 부른다 —
   *  `ToolWindow.tsx:30`. 그래서 이 값은 '고객이 옮겼다' 와 정확히 같다.)
   */
  movedByUser: boolean
  openToolWindow: (tool: MainTab) => void
  close: () => void
  setMinimized: (v: boolean) => void
  toggleMaximized: () => void
  setPos: (x: number, y: number) => void
  setSize: (w: number, h: number) => void
  /** 접근성 글자 크기가 바뀐 뒤 열려 있는 창을 다시 앉힌다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗′). */
  refitOpenWindow: () => void
  /** 앱 창(뷰포트)이 바뀐 뒤 열려 있는 창을 화면 안으로 되잡는다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗″). */
  reclaimOpenWindow: () => void
}

export const useToolWindowStore = create<ToolWindowState>((set) => ({
  openTool: null,
  minimized: false,
  maximized: false,
  x: 120,
  y: 90,
  w: TOOLWIN_DEFAULT_W,
  h: TOOLWIN_DEFAULT_H,
  sizedByUser: false,
  movedByUser: false,
  // 처음 여는 회에는 그 부가서비스가 필요로 하는 크기로 앉힌다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹‴).
  // ★고객이 한 번이라도 크기를 조절했으면 손대지 않는다★ 앱이 고객이 정한 창을
  //   뒤집는 일이 되기 때문이다.
  // ★고객이 끌어다 둔 자리는 다시 여는 회에도 지킨다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗′)★ 종전에는
  //   닫았다 다시 열 때마다 `fitToolWindowRect` 의 자리로 앉혀, (1480,840) 에 밀어 둔 창이
  //   (1240,300) 으로 끌려 올라갔다 — 뷰포트가 바뀔 때(`reclaimOpenWindow`)·글자 크기가
  //   바뀔 때(`refitOpenWindow`) 이미 고친 것과 **같은 불평, 세 번째 방아쇠**다.
  //   갈래도 그 둘과 **같은 한 벌**을 쓴다(`movedByUser`) — 읽는 잣대를 늘리지 않는다.
  // ★자리는 두 갈래 모두 되잡는다★ 창이 닫혀 있는 동안에는 `reclaimOpenWindow` 가 아무
  //   일도 안 하므로(`openTool` 이 null), 닫아 둔 사이 앱 창이 줄면 자리가 뷰포트 밖에
  //   남는다. 크기를 고객이 정한 창은 종전에 그대로 되열려 **화면 밖에 통째로** 떴다 —
  //   부가서비스를 눌렀는데 아무것도 안 나타나는 것이다. 화면 밖은 고객도 못 만진다.
  openToolWindow: (tool) =>
    set((s) => {
      const vp = viewport()
      const kept = keepToolWindowReachable({ x: s.x, y: s.y, viewportW: vp.w, viewportH: vp.h })
      if (s.sizedByUser) return { openTool: tool, minimized: false, x: kept.x, y: kept.y }
      const pref = toolPreferredSize(tool, rootFontPx())
      const r = fitToolWindowRect({ ...pref, x: s.x, y: s.y, viewportW: vp.w, viewportH: vp.h })
      const p = s.movedByUser ? kept : { x: r.x, y: r.y }
      return { openTool: tool, minimized: false, w: r.w, h: r.h, x: p.x, y: p.y }
    }),
  close: () => set({ openTool: null, minimized: false, maximized: false }),
  setMinimized: (v) => set({ minimized: v }),
  toggleMaximized: () => set((s) => ({ maximized: !s.maximized })),
  setPos: (x, y) => set({ x, y, movedByUser: true }),
  setSize: (w, h) => set({ w, h, sizedByUser: true }),
  // 창 크기는 **여는 순간**에만 앉혔다 — 그래서 창을 띄워 둔 채 접근성에서 글자를 키우면
  // 멀티호가 10단계가 다시 잘렸다(스크롤로 닿기는 한다). 여기서 다시 앉힌다.
  // ★고객이 정한 창은 여기서도 뒤집지 않는다★ `sizedByUser` 는 열 때와 같은 잣대다.
  // ★안 열려 있으면 아무 일도 안 한다★ 다음에 열릴 때 `openToolWindow` 가 그 배율로 앉힌다.
  // ★고객이 끌어다 둔 자리는 여기서도 지킨다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗)★ 종전에는 배율이
  //   바뀔 때마다 `fitToolWindowRect` 의 자리(창이 통째로 보이는 자리)로 다시 앉혀,
  //   구석에 밀어 둔 창이 글자를 한 단계만 키워도 화면 한가운데로 끌려 올라갔다 —
  //   뷰포트가 바뀔 때(`reclaimOpenWindow`) 방금 고친 것과 **같은 불평, 다른 방아쇠**다.
  //   여덟 부가서비스 중 일곱은 배율이 바뀌어도 크기가 900×560 그대로라(`toolPreferredSize`),
  //   그 회의 자리 이동은 **얻는 것 없이 고객이 한 일만 되돌리는** 것이었다.
  // ★안 옮긴 창은 종전 그대로 통째로 보이는 자리에 앉힌다★ 앱이 놓아둔 창까지 자리를
  //   묶어 두면, 글자를 키워 창이 커졌을 때 아랫단이 화면 밖으로 나가 손도 못 댄다.
  refitOpenWindow: () =>
    set((s) => {
      if (!s.openTool || s.sizedByUser) return s
      const vp = viewport()
      const pref = toolPreferredSize(s.openTool, rootFontPx())
      const r = fitToolWindowRect({ ...pref, x: s.x, y: s.y, viewportW: vp.w, viewportH: vp.h })
      const p = s.movedByUser
        ? keepToolWindowReachable({ x: s.x, y: s.y, viewportW: vp.w, viewportH: vp.h })
        : { x: r.x, y: r.y }
      // 값이 같으면 상태를 건드리지 않는다 — 저사양 PC 에서 창 안 패널이 헛되이 다시 그려진다.
      // ★`{}` 가 아니라 `s` 를 돌려줘야 한다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗‴)★ zustand 는
      //   `Object.is(다음, 지금)` 이 아닐 때만 건너뛰는데, `{}` 는 새 객체라 그 검사를
      //   통과하지 못하고 **상태를 통째로 새로 합쳐 구독자를 전부 깨운다**
      //   (`node_modules/zustand/vanilla.js` — 실제 소스로 확인했다). 선택자 없이 스토어를
      //   통째로 읽는 `ToolWindow` 는 그 새 객체 때문에 매번 다시 그려졌다.
      if (r.w === s.w && r.h === s.h && p.x === s.x && p.y === s.y) return s
      return { w: r.w, h: r.h, x: p.x, y: p.y }
    }),
  // 앱 창을 줄이거나(최소 1280×720) 모니터를 바꾸면 띄워 둔 창이 그 자리에 그대로 남는다.
  // 제목바가 뷰포트 밖으로 나가면 옮길 수도·최소화할 수도·닫을 수도 없다 — 드래그 상한이
  // `innerWidth-120`·`innerHeight-60` 이라 1600×900 에서 구석에 둔 창은 1280×720 에서
  // 통째로 화면 밖이다. 여기서 되잡는다.
  // ★크기와 자리를 다르게 다룬다★ 크기는 고객이 정했으면 고객 것이지만(`sizedByUser`),
  //   화면 밖은 고객도 못 만지므로 **자리는 두 경우 모두** 되잡는다.
  // ★자리는 드래그와 **같은 잣대**로만 되잡는다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗‴)★ 종전에는
  //   `fitToolWindowPosition`(창이 통째로 보이는 자리)을 썼는데, 그건 **앱이 창을
  //   앉히는** 잣대라 고객이 구석으로 밀어 둔 창까지 화면 한가운데로 끌어올렸다 —
  //   앱 창 크기를 조금만 바꿔도 뒤의 매매 화면이 다시 덮였다. 이제 제목바를 잡을 수
  //   있으면 한 픽셀도 안 움직인다.
  // ★그런데 그 회차는 **안 옮긴 창까지** 그 잣대로 묶었다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗⁗‴)★
  //   드래그 상한은 '제목바만 잡히면 된다' 라 창 아랫단이 화면 밖으로 나가도 그냥 둔다.
  //   그래서 앱이 놓아둔 기본 자리(120,90)의 멀티호가는 앱 창을 720 으로 줄이면 아랫단이
  //   화면 밖에 남았다 — 고객이 그 자리에 둔 적이 없는데 앱이 만들어 낸 자리다.
  //   여는 회·배율이 바뀌는 회와 **같은 한 벌**로 되돌린다(`movedByUser`): 고객이 옮긴
  //   창은 드래그 잣대로, 앱이 놓아둔 창은 통째로 보이는 자리로.
  // ★저사양 PC — 넣기 전에 앱 창을 1px 씩 줄이며 실측했다(`_measure_toolwin_reclaim`)★
  //   900→720 을 1px 씩(=181프레임) 줄이는 동안 스토어가 바뀐 횟수 / 창 아랫단이 화면
  //   밖에 남은 프레임 수 (앱 창 최소가 1280×720 이라 이 구간이 고객이 실제로 겪는 전부):
  //     앱 기본 크기 7종      옛 0 → 새 0    (화면 밖 0 → 0)   ← 비용이 아예 없다
  //     멀티호가 100%         옛 0 → 새 13   (화면 밖 0 → 0)
  //     멀티호가 115%         옛 18 → 새 78  (화면 밖 38 → 0)
  //     멀티호가 130%         옛 83 → 새 143 (화면 밖 103 → 0)
  //   늘어난 프레임은 **창이 실제로 1px 씩 움직이는 프레임**이다(값이 같으면 아래에서
  //   같은 상태 객체를 그대로 돌려준다) — 헛되이 다시 그리는 회는 한 번도 없다. 여덟 부가서비스 중
  //   일곱은 늘어나는 것이 0 이고, 값을 치르는 것은 뷰포트를 근거로 크기가 바뀌는
  //   멀티호가뿐이다. 그 대신 화면 밖에 남던 프레임이 0 이 된다.
  reclaimOpenWindow: () =>
    set((s) => {
      if (!s.openTool) return s
      const vp = viewport()
      const kept = keepToolWindowReachable({ x: s.x, y: s.y, viewportW: vp.w, viewportH: vp.h })
      // ★크기를 고객이 정한 창은 종전 그대로 드래그 잣대다★ 그 창의 높이는 앱이 모르고
      //   (뷰포트로 다시 세지 않는다) 아랫단이 넘치는 것은 고객이 그렇게 둔 것이다 —
      //   여는 회(`openToolWindow`)의 `sizedByUser` 갈래와도 같은 한 벌이다.
      if (s.sizedByUser) {
        if (kept.x === s.x && kept.y === s.y) return s
        return { x: kept.x, y: kept.y }
      }
      // 앱이 정한 크기는 뷰포트가 근거다 — 넓어지면 다시 원하는 크기로 돌아온다.
      const pref = toolPreferredSize(s.openTool, rootFontPx())
      const r = fitToolWindowRect({ ...pref, x: s.x, y: s.y, viewportW: vp.w, viewportH: vp.h })
      const p = s.movedByUser ? kept : { x: r.x, y: r.y }
      if (r.w === s.w && r.h === s.h && p.x === s.x && p.y === s.y) return s
      return { w: r.w, h: r.h, x: p.x, y: p.y }
    }),
}))
