/**
 * toolWindowFit — 부가서비스 '새 창'이 처음 열릴 때의 크기·자리 (순수)
 *
 * 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹‴.
 * 창 기본값은 8개 부가서비스가 **한 벌을 나눠 쓴다**(`useToolWindowStore` 900×560).
 * 그런데 멀티호가는 10단계 호가 두 줄을 담아야 해서 560 으로는 모자란다 —
 * 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹″ 가 넣은 행 하한(`index.css` `.multibook-grid`
 * `repeat(2, minmax(calc(13.6rem + 28px), 1fr))`) 때문에 기본 560 에서는
 * **첫 화면부터 세로 스크롤**이 생긴다(그 조각이 남긴 자리다).
 *
 * ★넣기 전에 실제 셀 DOM 으로 쟀다★
 * `_measure_multibook_defaulth.cjs` / `_preview_multibook_defaulth.html`
 * (Electron 오프스크린 · 창 사슬과 셀 DOM 을 출하된 CSS 그대로 세우고
 *  창 높이 220~1100 을 1px 씩 · 접근성 글자크기 100/115/130% 세 배율):
 *
 *   배율   root    행 하한    스크롤 없이 10단계가 되는 최소 창 높이
 *   100%   16px   245.594px  602
 *   115%  18.4px  278.234px  667
 *   130%  20.8px  310.875px  733
 *
 * 세 배율 모두 `최소 창 높이 − 2×행하한` 이 110.5~111.3px 로 같다(창 테두리 2 ·
 * 제목바 29 · 패널 테두리 2 · 패널 헤더 33 · 하단 33 · `p-1`+`gap-1` 12).
 * 그래서 px 로 박지 않고 **rem 에서 다시 센다** — px 상수면 글자를 키운 고객이
 * 다시 잘린다(가로·세로 하한을 rem 으로 둔 것과 같은 이유다).
 */
import type { MainTab } from '../store/useLayoutStore'

/** `.multibook-grid` 행 하한 — index.css 와 **같은 수**여야 한다. */
export const MULTIBOOK_ROW_MIN_REM = 13.6
export const MULTIBOOK_ROW_MIN_PX = 28
/** 행 두 줄 밖의 창 사슬(위 표에서 잰 값). 세 배율에서 같았다. */
export const MULTIBOOK_CHROME_PX = 111

/** 창 자리 — `ToolWindow.tsx` 가 최대화에 이미 쓰는 여백 그대로다(top 30 · 아래 40). */
export const TOOLWIN_TOP_MARGIN = 30
export const TOOLWIN_BOTTOM_MARGIN = 40
/**
 * **고객이 놓아둔 자리**의 잣대 — 제목바를 잡을 수 있는 만큼만 화면 안에 남긴다.
 * `ToolWindow.tsx` 의 드래그 상한과 **같은 수**여야 한다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗‴).
 */
export const TOOLWIN_KEEP_X_PX = 120
export const TOOLWIN_KEEP_Y_PX = 60
export const TOOLWIN_DRAG_TOP_MARGIN = 28
/** `ToolWindow.tsx:27~28` 의 크기조절 하한과 같은 수. */
export const TOOLWIN_MIN_W = 360
export const TOOLWIN_MIN_H = 220

/** `useToolWindowStore` 가 여덟 부가서비스에 함께 쓰던 기본 크기 — 안 바꾼다. */
export const TOOLWIN_DEFAULT_W = 900
export const TOOLWIN_DEFAULT_H = 560

/** 멀티호가가 10단계 두 줄을 스크롤 없이 담는 최소 창 높이. */
export function multibookPreferredHeight(rootFontPx: number): number {
  const root = Number.isFinite(rootFontPx) && rootFontPx > 0 ? rootFontPx : 16
  const rowMin = MULTIBOOK_ROW_MIN_REM * root + MULTIBOOK_ROW_MIN_PX
  return Math.ceil(2 * rowMin + MULTIBOOK_CHROME_PX)
}

/**
 * 부가서비스가 '처음 열릴 때' 원하는 크기.
 * 멀티호가만 높이가 다르고 나머지 일곱은 종전 900×560 그대로다.
 */
export function toolPreferredSize(tool: MainTab, rootFontPx: number): { w: number; h: number } {
  if (tool === 'multibook') return { w: TOOLWIN_DEFAULT_W, h: multibookPreferredHeight(rootFontPx) }
  return { w: TOOLWIN_DEFAULT_W, h: TOOLWIN_DEFAULT_H }
}

/**
 * 원하는 크기를 **화면 밖으로 내보내지 않고** 앉힌다.
 *
 * ★못 담으면 담을 수 있는 만큼만 준다★ 앱 창은 최소 1280×720 까지 줄어들고
 * (`electron/main.ts` `minHeight: 720`), 글자를 130% 로 키운 고객의 멀티호가는
 * 733px 이 필요해 **그 창에는 애초에 안 들어간다**. 그때 창을 720 밖으로 늘리면
 * 아랫단이 화면 밖으로 나가 손도 못 댄다 — 종전보다 나쁘다.
 * 담을 수 있는 최대까지만 주고 나머지는 스크롤로 닿게 둔다(그 스크롤은 조각
 * ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹″ 가 이미 만들어 뒀다 — 종전에는 닿지도 못했다).
 */
export function fitToolWindowRect(input: {
  w: number
  h: number
  x: number
  y: number
  viewportW: number
  viewportH: number
}): { w: number; h: number; x: number; y: number } {
  const { viewportW, viewportH } = input
  const roomH = viewportH - TOOLWIN_TOP_MARGIN - TOOLWIN_BOTTOM_MARGIN
  const h = Math.max(TOOLWIN_MIN_H, Math.min(input.h, Math.max(TOOLWIN_MIN_H, roomH)))
  const w = Math.max(TOOLWIN_MIN_W, input.w)
  const { x, y } = fitToolWindowPosition({ x: input.x, y: input.y, h, viewportW, viewportH })
  return { w, h, x, y }
}

/**
 * **자리만** 되잡는다 — 크기는 한 픽셀도 안 건드린다 (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗″).
 *
 * 위 `fitToolWindowRect` 가 쓰던 자리 계산 그대로다(두 벌로 만들지 않았다).
 * 따로 부를 자리가 생긴 이유는 **고객이 직접 크기를 정한 창**(`sizedByUser`) 때문이다 —
 * 앱 창이 줄어도 그 크기는 고객 것이라 손대면 안 되지만, **화면 밖은 고객도 못 만진다.**
 * 제목바가 뷰포트 밖으로 나가면 옮길 수도·최소화할 수도·닫을 수도 없다
 * (`ToolWindow.tsx` 는 `position: fixed` 에 `left: x` · `top: y` 를 그대로 준다).
 *
 * ★고객이 정한 높이는 그대로 넘친다★ 여기서 `h` 를 받는 것은 **아래로 넘칠 때 그만큼
 * 위로 올려 보려는** 계산에 쓸 뿐이고, 다 못 올리면 위쪽 여백에서 멈춘다 —
 * 아랫단은 화면 밖에 남는다. 크기를 줄이는 편이 깔끔해 보이지만 그건 고객이 정한 창을
 * 앱이 뒤집는 일이다(여는 자리·배율 자리와 같은 잣대).
 */
export function fitToolWindowPosition(input: {
  h: number
  x: number
  y: number
  viewportW: number
  viewportH: number
}): { x: number; y: number } {
  const { viewportW, viewportH } = input
  // 자리는 고객이 옮겨 둔 곳을 존중하되, 창이 아래로 넘치면 그만큼만 위로 올린다.
  const y = Math.max(TOOLWIN_TOP_MARGIN, Math.min(input.y, viewportH - TOOLWIN_BOTTOM_MARGIN - input.h))
  const x = Math.max(0, Math.min(input.x, Math.max(0, viewportW - TOOLWIN_MIN_W)))
  return { x, y }
}

/**
 * 고객이 옮겨 둔 창을 **닿을 수 있게만** 남긴다 — 자리는 고객 것이다
 * (조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗‴).
 *
 * ★위 `fitToolWindowPosition` 과 잣대가 다르고, 다른 것이 맞다★
 * 그쪽은 **앱이 창을 앉히는** 순간(처음 열 때·글자 배율이 바뀔 때)의 잣대라 창이
 * 통째로 보이는 자리를 고른다. 이쪽은 **고객이 끌어다 둔 자리**의 잣대다 —
 * 부가서비스 창을 화면 구석으로 밀어 두고 뒤의 매매 화면을 보는 것은 고객이 일부러
 * 하는 일이고(드래그가 `innerWidth-120`·`innerHeight-60` 까지 허용한다), 앱 창을
 * 줄였다고 그 자리를 앱이 뒤집으면 고객이 방금 한 일을 되돌리는 것이 된다.
 * 그래서 **드래그가 허용하는 그 상한 그대로** 되잡는다 — 이미 그 안에 있으면
 * 한 픽셀도 안 움직인다(`Math.min` 이라 넘칠 때만 당겨진다).
 *
 * ★창 높이를 안 받는다★ 잡을 수 있느냐는 제목바(위쪽 `y`)만의 문제라 드래그도
 * 높이를 안 본다. 아랫단이 넘치는 것은 고객이 그렇게 둔 것이다.
 */
export function keepToolWindowReachable(input: {
  x: number
  y: number
  viewportW: number
  viewportH: number
}): { x: number; y: number } {
  const { viewportW, viewportH } = input
  const x = Math.max(0, Math.min(input.x, Math.max(0, viewportW - TOOLWIN_KEEP_X_PX)))
  const y = Math.max(TOOLWIN_DRAG_TOP_MARGIN, Math.min(input.y, viewportH - TOOLWIN_KEEP_Y_PX))
  return { x, y }
}
