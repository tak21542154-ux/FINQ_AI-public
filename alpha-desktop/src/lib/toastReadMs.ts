/**
 * toastReadMs — 토스트 자동닫힘 시간을 **글자 수**에 맞춘다.
 *
 * 왜 있나(조각 ㋿¹⁶ᵇ³²¹ 실측, 2026-09-03):
 * `Toast.tsx` 는 자동닫힘을 **종류**로만 정한다 — success 3500ms · info 3500ms ·
 * warn 4500ms · error 6000ms. 길이는 보지 않는다. 그런데 마켓 복제 토스트는
 * 「무엇이 안 들어갔는지」를 실으면서 길어졌다:
 *
 *   빠짐 없음   `전략 폼에 설정을 적용했습니다 — 값을 확인한 뒤 직접 등록하세요`      36자 → 2줄
 *   트레일링만                                                                  64자 → 2줄
 *   1회 투입금만                                                                59자 → 2줄
 *   둘 다      `… — 트레일링은 … 빠졌습니다 — … · 1회 투입금은 넣지 못했습니다 — …`  107자 → **4줄**
 *
 * (Electron 오프스크린 실측 — `max-w-sm` 상자 안 `text-xs leading-snug`,
 *  창폭 1280/1000/820 × 배율 100/115/130/145% **12조합 전부 같은 줄 수**다.
 *  `max-w-sm`(24rem)·`text-xs`(0.75rem)가 둘 다 rem 이라 상자와 글자가 같은
 *  비율로 커진다 — **배율은 줄 수를 안 바꾼다.** 가로 잘림·창 밖 넘침도 12조합 0건이라
 *  폭은 손댈 자리가 없었다. 남은 변수가 시간 하나였다.)
 *
 * 3500ms 는 107자 4줄에 대해 **첫 줄과 조금**이다. 사라지는 것이 하필
 * 「트레일링은 빠졌습니다」·「1회 투입금은 넣지 못했습니다」 — 즉 **고객이 폼에서
 * 직접 채워야 하는 것**이고, 토스트는 기록이 남지 않아 다시 볼 방법이 없다.
 *
 * ★한 방향으로만 움직인다★ 반환값은 절대 `baseMs` 보다 짧지 않다. 즉 지금 잘
 * 읽히는 짧은 토스트는 그대로거나 조금 길어질 뿐, 어떤 문구도 **짧아지지 않는다.**
 *
 * ★이 상수는 실측이 아니라 선택이다 — 지어낸 출처를 달지 않는다★
 * 11자/초는 한글 UI 한 문장을 «읽고 무엇이 빠졌는지 판단» 하는 속도를 보수적으로
 * 잡은 값이다. 저장소 안의 짝(`toastError` 6000ms)과 견줘 어긋나지 않는다 —
 * 실패 문구는 대개 25~40자라 이 식으로 3.3~4.6초가 나오고, 그보다 긴 6000ms 는
 * 하한(`baseMs`)으로 그대로 살아남는다.
 */

/** 묵독 속도(자/초). 아래 두 상수와 함께 이 파일 하나에서만 정한다. */
export const TOAST_READ_CHARS_PER_SEC = 11
/** 눈이 화면 구석의 새 상자로 옮겨가 첫 글자를 잡을 때까지. */
export const TOAST_LEAD_IN_MS = 1000
/** 아무리 길어도 이보다 오래 띄우지 않는다(구석을 계속 덮는다). 넘치면 [✕]로 닫는다. */
export const TOAST_MAX_MS = 10000

/**
 * @param text    토스트 본문
 * @param baseMs  종류가 정한 기존 시간 — **하한**이다(절대 이보다 짧아지지 않는다)
 */
export function toastReadMs(text: string, baseMs: number): number {
  const chars = typeof text === 'string' ? text.trim().length : 0
  if (chars <= 0) return baseMs
  const need = TOAST_LEAD_IN_MS + Math.ceil((chars / TOAST_READ_CHARS_PER_SEC) * 1000)
  return Math.min(TOAST_MAX_MS, Math.max(baseMs, need))
}
