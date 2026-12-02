/**
 * envDisplayEntry — 환경설정 「기본설정」의 ⟪화면 꼴⟫ 두 행을 **살아 있게** 만드는 한 벌
 * (2026-10-09 · 조각 `ᵈʳᵛ-ᵉⁿᵛᵈⁱˢᵖᶜˡʳ`)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건 · 2026-10-09)★
 *
 * ⑴ ★두 행 다 「읽히는 자리가 0곳」이다★
 *    · 칸은 있다 — `useEnvSettingsStore.ts:57` `fontMode: FontMode // 글꼴[선명]` ·
 *      `:58` `colorMode: ColorMode // 색상모드[다크모드]` · 기본값 `'선명'`·`'다크모드'`.
 *    · `alpha-desktop` 전체(`src/`·`electron/`)에서 `fontMode` grep → **선언 2줄 +
 *      모달 토글 1곳**(`EnvSettingsModal.tsx:409`) · `colorMode` grep → **선언 2줄 +
 *      모달 토글 1곳**(`:416`). ⟹ [적용]을 눌러도 **화면이 한 픽셀도 안 바뀐다**.
 *    · 그런데 [적용]은 「새로운 환경이 설정되었습니다」 라고 말한다 — 「라이트모드」를
 *      크림슨으로 켜 두고 다크 화면을 그대로 보는 고객에게 **왜 안 바뀌는지 적힌
 *      자리가 0곳**이었다(§178).
 *
 * ⑵ ★그런데 그 일을 실제로 하는 설정이 이 앱에 **이미 있다**★ — 이웃
 *    조각(`ᵈʳᵛ-ᵉⁿᵛᵈᵉᵃᵈᵗᵒᵍ` · 소리·주문확인)과 **다른 처지**다. 그쪽은 기능 자체가
 *    0건이라 말만 할 수밖에 없었지만, 여기는 **배선만 하면 바로 된다**:
 *    · `useAccessibilityStore.theme`(`'dark'|'light'`) → `applyAccessibility()` 가
 *      `html.light` 를 토글하고 `index.css` 가 navy/slate 팔레트를 스왑한다 ·
 *      `App.tsx:32` 의 `useLayoutEffect` 가 바뀔 때마다 즉시 반영한다(재시작 0회).
 *    · 고객이 그 설정에 닿는 길은 지금 **하나뿐**이다 — 타이틀바 `「⚙ 설정」`
 *      (`TitleBar.tsx:168` → `AccessibilitySettings`). 환경설정 모달에서 그 자리로
 *      가라고 말해 주는 글자도 **0건**이었다.
 *
 * ★그래서 「색상모드」는 말이 아니라 ⟪배선⟫ 으로 닫는다★ 1:1 로 포개진다 —
 * `다크모드`↔`dark` · `라이트모드`↔`light`. 새 팔레트·새 CSS·새 클래스 0개다.
 *
 * ★「글꼴」은 배선하지 않는다 — 포개지지 않는다(§178)★ 이 행의 세 낱말은 구 알파
 * 유산이고(`선명`·`보통`·`크게`), 실제 설정은 네 단계다 —
 * `FONT_SCALE_OPTIONS` = 보통(100%)·크게(115%)·아주 크게(130%)·최대(145%).
 * `선명` 은 **크기가 아니다**(글자 크기 네 단계 어디에도 대응이 없다), 그리고 `보통`·
 * `크게` 를 그대로 100%·115% 로 읽으면 ⟪같은 낱말이 두 화면에서 다른 수⟫ 가 될 자리가
 * 생긴다. 포갤 수 없는 것을 포개는 것은 이 저장소가 여러 번 겪은 꼴이라, 여기서는
 * **지금 무슨 일이 일어나는지와 실제로 바꾸는 자리**만 말한다(남은 조각은 BACKLOG).
 */
import type { ColorMode, FontMode } from '../store/useEnvSettingsStore'
import type { ThemeMode } from '../store/useAccessibilityStore'

/** 「⚙ 설정」 모달 안의 그 자리 — 글자 크기·테마를 **실제로** 바꾸는 유일한 길. */
export const ENV_DISPLAY_REAL_PATH = '상단 「⚙ 설정」 › 접근성'

/**
 * 환경설정 「색상모드」 한 낱말 → 실제 테마.
 *
 * ★모르는 값은 `null` 이다(§178)★ 그때 [적용]은 테마를 **건드리지 않는다** —
 * 옛 저장본·손으로 고친 localStorage 가 고객 화면을 멋대로 바꾸게 하지 않는다.
 */
export function envColorModeTheme(mode: ColorMode | null | undefined): ThemeMode | null {
  if (mode === '라이트모드') return 'light'
  if (mode === '다크모드') return 'dark'
  return null
}

/**
 * 실제 테마 → 환경설정 「색상모드」 한 낱말.
 *
 * ★왜 거꾸로도 필요한가★ 「색상모드」의 정본은 이제 `useAccessibilityStore.theme` 다.
 * 모달을 열 때 이 함수로 버튼을 세워야, 「⚙ 설정」에서 라이트로 바꿔 둔 고객이
 * 환경설정을 열었을 때 ⟪다크모드⟫ 가 켜져 보이지 않는다(그 상태로 [적용]을 누르면
 * 화면이 멋대로 다크로 돌아간다).
 */
export function envColorModeOf(theme: ThemeMode | null | undefined): ColorMode {
  return theme === 'light' ? '라이트모드' : '다크모드'
}

/** 「글꼴」 행에 대해 [적용] 전에 할 말. 건드리지 않은 고객에게는 **빈 배열**이다. */
export function envFontModeNotes(
  s: { fontMode?: FontMode | null | undefined },
  fontScale?: number | null,
): string[] {
  // ★기본값(`선명`)인 고객에게는 0픽셀★ 누른 적이 없으면 거짓 기대도 없다.
  if (s.fontMode == null || s.fontMode === '선명') return []
  // 못 읽었으면 괄호를 아예 안 적는다 — 없는 수를 지어내지 않는다(§178).
  const now = typeof fontScale === 'number' && fontScale > 0 ? ` (지금 **${fontScale}%**)` : ''
  return [
    `**글꼴 [${s.fontMode}]** 을 눌렀지만 이 행을 읽는 자리가 **0곳** 이라 글자 크기는 **바뀌지 않습니다** — 실제로 바꾸는 자리는 **${ENV_DISPLAY_REAL_PATH} › 글자 크기** 의 네 단계(보통·크게·아주 크게·최대)입니다${now}.`,
  ]
}
