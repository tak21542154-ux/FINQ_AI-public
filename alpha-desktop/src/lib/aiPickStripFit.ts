/**
 * aiPickStripFit — 'AI 포착종목' 스트립이 폭 안에 몇 장을 놓을 수 있는지.
 *
 * 왜 있나: 이 스트립은 `overflow-x-auto` 로 넘친 후보를 4px 스크롤바
 * (`index.css` — navy-900 트랙 위 navy-700 썸) 뒤에 숨기고 있었다. 백엔드
 * `/api/ai/scan` 은 상위 10 후보까지 준다(`signal_scanner.TOP_N`).
 * 실측(2026-08-28):
 *   · 주식 인스턴스 — 스트립이 `1fr 1fr` 의 한 칸(≈621px)이라 카드 줄에 남는 폭 ≈403px
 *     → 168px 카드가 **2장**만 들어간다. 나머지 8장이 안 보였다.
 *   · 코인 인스턴스 — 전폭(≈1262px)이라 남는 폭 ≈1028px → **5장**. 나머지가 안 보였다.
 * 넘침을 스크롤로 덮지 않고, 들어가는 만큼만 놓고 **남은 개수를 밝힌다**(§178).
 *
 * ★세로로 무한정 늘리지 않는 이유★ 이 스트립은 매매탭 위쪽 `shrink-0` 이라
 * 전부 펼치면(10장·2장/줄=5줄) 차트·호가 자리를 300px 가까이 먹는다.
 * 그래서 기본은 한 줄, [＋N개 더] 로 펼친다.
 */

/** 카드 최소폭 — AIRecommendations 의 `min-w-[10.5rem]`. 100% 배율에서 168px. */
export const AI_PICK_CARD_MIN_PX = 168
/** 카드 사이 간격 — `gap-1.5`(0.375rem). 100% 배율에서 6px. */
export const AI_PICK_GAP_PX = 6
/** [＋N개 더] 토글이 같은 줄에서 차지하는 폭(text-xxs·px-2 기준 여유값). */
export const AI_PICK_TOGGLE_PX = 80
/** 위 세 값이 기준으로 삼은 root font-size. 배율 100% 의 브라우저 기본값. */
export const AI_PICK_BASE_REM_PX = 16

export interface AiPickStripFit {
  /** 접힌 상태에서 그릴 카드 수 */
  visible: number
  /** 접힌 상태에서 가려지는 카드 수 (0 이면 토글을 띄우지 않는다) */
  hidden: number
}

/**
 * @param availPx 카드 줄이 실제로 쓸 수 있는 폭(px). 아직 못 쟀으면 0 이하를 준다.
 * @param total   그릴 후보 수
 * @param remPx   지금 root font-size(px). 큰 글씨 모드에서 카드도 같이 커지므로 필요하다.
 *                기본 16 = 배율 100%(옛 동작과 픽셀 단위로 같다).
 *
 * ★아직 못 쟀으면 아무것도 감추지 않는다★ 측정 전 한 프레임 동안 후보를 숨겼다가
 * 드러내면 "없다가 생긴 것" 처럼 보인다. 못 쟀으면 전부 그리고(줄바꿈으로 흐른다)
 * 측정이 들어온 뒤에 접는다.
 *
 * ★왜 remPx 를 받나(조각 ㋸⁗³ⁱ)★ 위 세 상수는 카드의 `min-w`·`gap-1.5`·토글 폭을
 * **px 로 베껴 온 값**이다. 카드 쪽을 rem 으로 바꾸면(큰 글씨에서 종목명이 잘리던 것을
 * 고치느라 바꿨다) 카드는 커지는데 세는 쪽만 168px 로 남아, 배율 145% 에서 실제로는
 * 두 장 들어갈 자리에 **세 장을 그리고 한 장이 다음 줄로 흘러내린다**(줄이 늘어 차트를
 * 밀어낸다). 세는 쪽도 같은 배율을 따라가야 한다.
 */
export function aiPickStripFit(availPx: number, total: number, remPx = AI_PICK_BASE_REM_PX): AiPickStripFit {
  if (!Number.isFinite(total) || total <= 0) return { visible: 0, hidden: 0 }
  if (!Number.isFinite(availPx) || availPx <= 0) return { visible: total, hidden: 0 }

  // 배율. 못 잰 값(0·음수·NaN)은 배율 1 로 본다 — 옛 동작으로 떨어지지, 0 으로 나누지 않는다.
  const k = Number.isFinite(remPx) && remPx > 0 ? remPx / AI_PICK_BASE_REM_PX : 1
  const gap = AI_PICK_GAP_PX * k
  const slot = AI_PICK_CARD_MIN_PX * k + gap
  const fitAll = Math.floor((availPx + gap) / slot)
  if (fitAll >= total) return { visible: total, hidden: 0 }

  // 토글이 같은 줄 마지막 칸을 쓴다 — 그만큼 빼고 다시 센다.
  // (토글 표시 여부가 폭을 바꾸면 fit 이 진동하므로, 넘치는 경우에만 한 번 빼고 끝낸다.)
  const withToggle = Math.floor((availPx - AI_PICK_TOGGLE_PX * k) / slot)
  const visible = Math.max(1, Math.min(total - 1, withToggle))
  return { visible, hidden: total - visible }
}
