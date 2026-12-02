/**
 * 환경설정 「반복매매 · 최대 반복 횟수」 — 등록 네 경로가 **같은 한 벌**로 읽는 자리.
 * (2026-10-08 · 조각 `ᵈʳᵛ-ʳᶜʸᶜᵉⁿᵛ`)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★
 *   · `useEnvSettingsStore` 는 `recursive: '사용' | '사용안함'` 을 **타입에 갖고 있고**
 *     그 값을 읽어 전략을 등록하는 화면이 ★넷★ 이다 —
 *     `StrategyForm.tsx:537` · `RegisterConfirmModal.tsx:207` ·
 *     `ImageProposeModal.tsx:331` · `AIRecommendations.tsx:268`.
 *   · 그런데 ⟪환경설정 모달에 그 칸이 0개⟫ 였다(`EnvSettingsModal.tsx` 에
 *     `반복` grep ★0건★). ⟹ 저장값은 기본 `'사용안함'` 에서 ★영원히 움직이지 않았고★,
 *     뒤 셋(조건검색 간편등록·이미지 제안·AI 추천)에는 반복매매 컨트롤이 **따로도 0개**
 *     라 그 세 경로로 등록한 고객은 반복매매를 켤 길이 ★0곳★ 이었다.
 *   · 한도(`recursive_max_cycles`)는 저장소 타입에조차 ★0개★ 였다 — 전략 폼의 그 칸은
 *     `useState('')` 라 **폼을 열 때마다 빈칸(=0=무제한)으로 돌아갔다**
 *     (조각 `ᵈʳᵛ-ʳᶜʸᶜᵖᶜ` 가 남은 몫 ㊁ 로 세워 둔 그 자리다).
 *
 * ★0 은 「반복 0회」가 아니다★ 백엔드 `recursive_max_cycles: Field(default=0, ge=0, le=100)`
 * (`scheduled_strategy.py:130`) · 엔진은
 * `if s.recursive_max_cycles and s.cycle_count >= s.recursive_max_cycles: return`
 * (`scheduled_strategy_engine.py:4898`) 라 0 을 falsy 로 보아 한도 비교를 **아예 하지
 * 않는다** = ⟪청산할 때마다 만료일까지 무제한 재진입⟫. 그래서 이 수를 화면에 적을 때는
 * ★언제나 그 뜻을 함께★ 적는다.
 *
 * ★새 어휘를 짓지 않는다★ 식은 전략 폼이 쓰는 `formSentRecursiveMaxCycles` ★한 벌★ 이고
 * (`scheduledEntry.ts`), 문구의 「0 = 만료까지 무제한」·「N바퀴까지」 는 그 폼이 이미
 * 쓰는 그 말이다. 범위도 `FORM_SAVE_RECURSIVE_MAX` 한 곳에서만 읽는다.
 *
 * ★어제와 같은 값이 실린다(§178)★ `recursiveMaxCycles` 가 **없는** 옛 localStorage
 * (`alpha-env-settings-v1`)는 `undefined` 로 읽히고 `formSentRecursiveMaxCycles(undefined)`
 * = 0 이다 — 즉 아무것도 안 고친 고객의 요청 본문은 한 바이트도 안 바뀐다.
 */
import { FORM_SAVE_RECURSIVE_MAX, formSentRecursiveMaxCycles } from './scheduledEntry'

export interface EnvRecursiveSettings {
  /** 환경설정 「반복매매」 — 저장값은 한글 두 갈래다(`useEnvSettingsStore`). */
  recursive?: '사용' | '사용안함' | null | undefined
  /** 환경설정 「최대 반복 횟수」 입력칸(문자열). 옛 저장본에는 **없다**. */
  recursiveMaxCycles?: number | string | null | undefined
}

/** 등록이 싣는 `recursive` — 네 경로에 흩어져 있던 `env.recursive === '사용'` 한 벌. */
export function envSentRecursive(s: EnvRecursiveSettings): boolean {
  return s.recursive === '사용'
}

/**
 * 등록이 싣는 `recursive_max_cycles`.
 *
 * ★반복매매가 꺼져 있으면 언제나 0 이다★ 엔진이 그 수를 보지 않으므로 칸에 무엇이
 * 적혀 있든 등록이 달라지지 않는다 — 전략 폼의 `recursive ? … : 0` 과 같은 식이다.
 * ★서버가 거절할 값을 만들지 않는다★ 「101」→100 · 「2.5」→3 · 「-5」→0 으로
 * `formSentRecursiveMaxCycles` 가 범위 안에 넣는다(PC 형제 칸들의 꼴).
 */
export function envSentRecursiveMaxCycles(s: EnvRecursiveSettings): number {
  if (!envSentRecursive(s)) return 0
  return formSentRecursiveMaxCycles(s.recursiveMaxCycles)
}

/**
 * 「최대 반복 횟수」 칸 옆에 적는 한 줄 — ⟪적은 값⟫ 이 아니라 ★실리는 값★ 을 말한다.
 * 전략 폼의 같은 자리(`StrategyForm.tsx` 의 `0 = 만료까지 무제한`)와 한 글자도 다르지 않다.
 */
export function envRecursiveSentLabel(s: EnvRecursiveSettings): string {
  const sent = envSentRecursiveMaxCycles(s)
  return sent === 0 ? '0 = 만료까지 무제한' : `${sent}바퀴까지`
}

/**
 * 환경설정 화면이 「최대 반복 횟수」 칸에 다는 설명 — 전략 폼의 `help` 와 같은 벌이다.
 * 이 값이 ⟪전략 폼을 거치지 않는 세 경로⟫ 에도 그대로 실린다는 사실을 함께 적는다.
 */
export function envRecursiveMaxHelp(): string {
  const { min, max } = FORM_SAVE_RECURSIVE_MAX
  return `청산 후 다시 진입할 최대 바퀴 수입니다. 0(빈칸)은 만료일까지 무제한으로 반복합니다. ${min}~${max}회만 등록되고, 이 값은 전략 등록 폼의 기본값이자 조건검색식 등록·이미지 제안·AI 추천이 그대로 싣는 값입니다.`
}
