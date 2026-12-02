/**
 * 환경설정 「분할매수/분할매도 … 초 간격」 이 **서버가 거절할 값**일 때 [적용] 전에 말한다.
 * (2026-09-20 · 조각 `ᵈʳᵛ-m²ᵇ`)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★
 *   · 백엔드 `ScheduledStrategyCreate` 는 `split_buy_interval_sec`·
 *     `split_sell_interval_sec` 가 `ge=0, le=3600`
 *     (`app/api/routes/scheduled_strategy.py:133`·`135`).
 *   · 환경설정 모달의 그 두 칸은 `<input type="number" step="1">` 뿐이라 **상한이 없다**
 *     (`EnvSettingsModal.tsx:291`·`297` — `max` 속성 0건). [적용] 도 값을 안 본다.
 *   · 그 값을 **전략 폼을 거치지 않고 그대로 싣는 화면이 셋** 있다 —
 *     `RegisterConfirmModal.tsx:189`·`191` · `ImageProposeModal.tsx:304`·`306` ·
 *     `AIRecommendations.tsx:242`·`244`. 전부 `Math.max(0, Math.round(…) || 0)` 라
 *     **하한만** 막혀 있고, 상한 초과는 그대로 서버까지 가서 **422** 가 된다.
 *   · 전략 폼(`StrategyForm`)은 이미 `formServerRejectNotes` 가 누르기 전에 막는다
 *     (`1c2ccf0fc`) — 그래서 남은 구멍은 **환경설정에 적힌 값** 하나뿐이다.
 *
 * ★모달 셋에 같은 말을 세 번 적지 않는다★ 값이 새는 곳은 하나(환경설정)이고 거기서
 * 막는 것이 맞다. 세 모달은 한 줄도 안 바뀐다.
 *
 * ★새 어휘를 짓지 않는다★ 문장·숫자는 전략 폼이 이미 쓰는
 * `formServerRejectNotes` 의 분할 간격 갈래 그대로고, 범위는 `FORM_SERVER_RANGES`
 * **한 곳**에서만 읽는다(백엔드와 갈라지면 문구가 거짓말이 된다). 바뀐 것은 이 화면의
 * 버튼이 [등록]이 아니라 [적용]이라는 사실뿐이다.
 */
import { FORM_SERVER_RANGES, splitIntervalSentSec } from './scheduledEntry'

export interface EnvSplitIntervalSettings {
  /** 환경설정 「분할매수 … 초 간격」 입력칸(문자열). */
  splitBuyInterval?: number | string | null | undefined
  /** 환경설정 「분할매도 … 초 간격」 입력칸(문자열). */
  splitSellInterval?: number | string | null | undefined
}

/**
 * [적용] 을 누르기 전에 할 말. 범위 안이면 빈 배열이다.
 *
 * ★상한만 본다★ 세 모달이 싣는 식(`Math.max(0, Math.round(…) || 0)`)이 하한·빈칸·
 * 숫자아님·음수를 이미 0 으로 눌러 주므로, 서버까지 새어 나가는 것은 상한 초과뿐이다.
 * 없는 문제를 만들어 내지 않는다(§178).
 */
export function envSplitIntervalNotes(s: EnvSplitIntervalSettings): string[] {
  const { minSec, maxSec } = FORM_SERVER_RANGES.splitInterval
  const notes: string[] = []
  const fields: Array<{ label: string; raw: number | string | null | undefined }> = [
    { label: '분할매수', raw: s.splitBuyInterval },
    { label: '분할매도', raw: s.splitSellInterval },
  ]
  for (const f of fields) {
    const sent = splitIntervalSentSec(f.raw)
    if (sent > maxSec) {
      notes.push(`**${f.label} 간격**은 **${minSec}~${maxSec}초**(최대 1시간) 만 등록됩니다 — 지금 적힌 값은 **${sent}초** 라 이 설정으로 등록하는 화면(조건검색식 등록·이미지 제안·AI 추천)에서 서버가 거절합니다. ${maxSec} 이하로 낮추세요.`)
    }
  }
  return notes
}

/** [적용] 을 막아야 하는가 — 서버가 어차피 거절할 값이 적혀 있을 때만 `true`. */
export function envSplitIntervalBlocks(s: EnvSplitIntervalSettings): boolean {
  return envSplitIntervalNotes(s).length > 0
}
