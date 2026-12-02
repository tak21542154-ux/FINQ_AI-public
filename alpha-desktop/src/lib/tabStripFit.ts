/**
 * tabStripFit — 인스턴스 탭줄이 한 줄에 몇 개를 놓을 수 있는지.
 *
 * 왜 있나: `InstanceTabBar` 의 탭 목록은 `overflow-x-auto no-scrollbar` 였다.
 * `no-scrollbar` 는 이 프로젝트에 **정의가 없고**(`index.css`·`tailwind.config.js`
 * plugins: []), 전역 스크롤바는 `index.css:96-99` 기준 **높이 4px · navy-900 트랙 위
 * navy-700 썸** 이다. navy-950 탭줄 위에서 사실상 보이지 않는다 —
 * 즉 증권사를 여럿 붙인 고객은 **뒤쪽 탭이 있다는 것조차 알 수 없었다.**
 *
 * 실측(2026-08-28, `InstanceTabBar` 주석의 폭 계산과 같은 근거):
 *   · 창 최소폭 1280px(`electron/main.ts:268`) − `px-2` 16 = **1264px**
 *   · 통합 대시보드 요약이 왼쪽에 고정으로 ≈235px, [+] 버튼이 오른쪽에 ≈36px
 *   · 탭 하나 ≈187px(`px-4` 32 + `border-r` 1 + `gap-2` 8×4 + ★ 9 + 도트 6 +
 *     배지 24 + 이름 ≈48 + 오늘수익 ≈35)
 *   → (1264 − 235 − 36) ÷ 187 ≈ **5.3** — **여섯 번째 증권사부터 탭이 사라졌다.**
 *
 * ★탭 폭은 상수로 못박지 않는다★ 이름 길이·오늘수익 자릿수·배지 유무로 탭마다
 * 다르다. 그래서 이 함수는 **실제로 잰 폭 배열**을 받는다.
 *
 * 넘침을 스크롤로 덮지 않고, 들어가는 만큼만 한 줄에 놓고 **남은 개수를 밝힌다**(§178).
 */

export interface TabStripFit {
  /** 접힌 상태에서 보일 탭 수 */
  visible: number
  /** 접힌 상태에서 가려지는 탭 수 (0 이면 [＋N] 을 띄우지 않는다) */
  hidden: number
}

/**
 * @param availPx 탭 목록이 실제로 쓸 수 있는 폭(px). 아직 못 쟀으면 0 이하를 준다.
 * @param widths  탭 하나하나의 실제 폭(px). 아직 못 잰 탭이 있으면 그 자리에 0.
 *
 * ★아직 못 쟀으면 아무것도 감추지 않는다★ 측정 전 한 프레임 동안 탭을 숨겼다가
 * 드러내면 "없다가 생긴 것" 처럼 보인다(§178). 못 쟀으면 전부 보인다.
 * ★한 개는 반드시 남긴다★ 폭이 아무리 좁아도 탭이 0개면 고객은 계좌를 못 고른다.
 */
export function tabStripFit(availPx: number, widths: number[]): TabStripFit {
  const total = widths.length
  if (total <= 0) return { visible: 0, hidden: 0 }
  if (!Number.isFinite(availPx) || availPx <= 0) return { visible: total, hidden: 0 }
  if (widths.some((w) => !Number.isFinite(w) || w <= 0)) return { visible: total, hidden: 0 }

  let used = 0
  let visible = 0
  for (const w of widths) {
    if (used + w > availPx) break
    used += w
    visible += 1
  }
  visible = Math.max(1, visible)
  return { visible, hidden: total - visible }
}

/**
 * 접은 줄 밖으로 밀려난 탭이 **지금 보고 있는 계좌**면 접지 않는다.
 *
 * 왜: 활성 탭이 가려지면 고객은 자기가 어느 계좌를 보고 있는지 탭줄에서 읽을 수
 * 없다. 앱을 껐다 켜면 `activeInstanceId` 가 복원되므로 클릭 없이도 이 상황이 된다.
 * 그때는 줄을 나눠 **전부** 보인다(이 항목이 금지한 '스크롤로 덮기' 대신).
 */
export function tabStripMustExpand(fit: TabStripFit, activeIndex: number): boolean {
  if (fit.hidden <= 0) return false
  return activeIndex >= fit.visible
}
