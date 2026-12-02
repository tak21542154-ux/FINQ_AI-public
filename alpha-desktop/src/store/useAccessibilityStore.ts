/**
 * useAccessibilityStore — 접근성 설정(Phase D3: 큰글씨 · 색약 모드 · 라이트/다크 테마)
 * localStorage 영속 저장소
 *
 * 고령 투자자 배려. 값 변경은 applyAccessibility() 로 html 루트에 즉시 반영된다(재시작 불필요).
 *
 *  - fontScale: html root font-size 를 % 로 스케일. tailwind fontSize/spacing 이 rem 기반이라
 *    text-* · p-* · gap-* 등 rem 파생 값이 일괄 확대된다. (text-[10px] 같은 px 고정 클래스는 제외)
 *  - colorblind: html 에 .colorblind 클래스 토글 → index.css 의 --c-profit/--c-loss CSS 변수를
 *    적록색약 친화 팔레트(수익=주황 / 손실=시안)로 스왑. tailwind profit/loss 토큰 전체에 반영.
 *    기본값은 KRX 표준(수익=빨강 / 손실=파랑) 그대로 — 사용자가 켤 때만 전환된다.
 *  - theme: html 에 .light 클래스 토글 → index.css 의 navy/slate/bright 등 배경·텍스트 CSS
 *    변수를 라이트 팔레트로 스왑. 기본값 'dark' — 기존 다크 화면이 그대로 기본이다.
 *    ⚠️ 캔버스 차트(lightweight-charts, chartTheme.ts)의 캔들/잔량바 색은 CSS 가 닿지 않아
 *       색약·테마 토글의 적용 범위 밖이다(기본색 유지).
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type FontScale = 100 | 115 | 130 | 145
export type ThemeMode = 'dark' | 'light'

export const FONT_SCALE_OPTIONS: { value: FontScale; label: string; sub: string }[] = [
  { value: 100, label: '보통', sub: '100%' },
  { value: 115, label: '크게', sub: '115%' },
  { value: 130, label: '아주 크게', sub: '130%' },
  { value: 145, label: '최대', sub: '145%' },
]

export const DEFAULT_FONT_SCALE: FontScale = 100
export const DEFAULT_THEME: ThemeMode = 'dark'

export const THEME_OPTIONS: { value: ThemeMode; label: string; sub: string }[] = [
  { value: 'dark', label: '다크', sub: '기본' },
  { value: 'light', label: '라이트', sub: '밝은 화면' },
]

interface AccessibilityState {
  fontScale: FontScale
  colorblind: boolean
  theme: ThemeMode
  boldText: boolean       // #24 굵은 글씨
  reduceMotion: boolean   // #24 모션(애니메이션) 줄이기
  setFontScale: (v: FontScale) => void
  setColorblind: (v: boolean) => void
  setTheme: (v: ThemeMode) => void
  setBoldText: (v: boolean) => void
  setReduceMotion: (v: boolean) => void
  reset: () => void
}

/** html 루트에 실제 반영 — App 루트의 useLayoutEffect 에서 부팅 시·변경 시 호출 */
export function applyAccessibility(
  fontScale: FontScale,
  colorblind: boolean,
  theme: ThemeMode = DEFAULT_THEME,
  boldText = false,
  reduceMotion = false,
) {
  const root = document.documentElement
  // 100% 는 인라인 스타일 제거(브라우저 기본 16px 그대로)
  root.style.fontSize = fontScale === DEFAULT_FONT_SCALE ? '' : `${fontScale}%`
  root.classList.toggle('colorblind', colorblind)
  root.classList.toggle('light', theme === 'light')
  root.classList.toggle('bold-text', boldText)          // #24 index.css .bold-text
  root.classList.toggle('reduce-motion', reduceMotion)  // #24 index.css .reduce-motion
}

export const useAccessibilityStore = create<AccessibilityState>()(
  persist(
    (set) => ({
      fontScale: DEFAULT_FONT_SCALE,
      colorblind: false,
      theme: DEFAULT_THEME,   // 기존 저장분(v1)에 theme 이 없으면 persist 머지로 'dark' 유지
      boldText: false,
      reduceMotion: false,
      setFontScale: (v) => set({ fontScale: v }),
      setColorblind: (v) => set({ colorblind: v }),
      setTheme: (v) => set({ theme: v }),
      setBoldText: (v) => set({ boldText: v }),
      setReduceMotion: (v) => set({ reduceMotion: v }),
      reset: () => set({
        fontScale: DEFAULT_FONT_SCALE, colorblind: false, theme: DEFAULT_THEME,
        boldText: false, reduceMotion: false,
      }),
    }),
    { name: 'alpha-accessibility-v1' },
  ),
)

// Q-196 — 이 origin(file://.../dist/index.html)으로 같은 세션에 창이 둘 이상 뜨면(예:
// 싱글 인스턴스 락이 없어 앱을 두 번 띄운 경우) 한쪽에서 바꾼 테마·글자크기가 다른 쪽에는
// 반영되지 않았다(각자 부팅 때 한 번만 localStorage 를 읽는다). ※ 소셜 로그인 창은 원격
// HTTPS origin 을 열어 이 스토리지를 공유하지 않으므로 대상이 아니다.
// `storage` 이벤트는 "이 변경을 일으킨 창" 에는 안 오고 **다른** 창에만 온다 — 표준 동작이라
// 이 창이 쓴 값을 자기 자신에게 되읽어 무한루프가 될 걱정은 없다. App.tsx 의
// useLayoutEffect 가 이미 이 스토어의 각 필드를 구독해 applyAccessibility() 를 부르므로,
// 여기서는 setState 만 하면 html 반영은 그 경로로 자동 이어진다.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== 'alpha-accessibility-v1' || !e.newValue) return
    try {
      const parsed = JSON.parse(e.newValue) as { state?: Partial<AccessibilityState> }
      if (parsed.state) useAccessibilityStore.setState(parsed.state)
    } catch {
      /* 다른 창에서 온 손상된 값 — 이 창의 현재 상태를 유지 */
    }
  })
}
