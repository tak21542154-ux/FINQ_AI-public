/**
 * 환경설정 「분할매수/분할매도 ★N회★」 두 칸이 **말없이 고쳐져 실리는 것**을 [적용] 전에 말한다.
 * (2026-10-08 · 조각 `ᵈʳᵛ-ᵉⁿᵛˢᵖᶜⁿᵗ`)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★
 *   · 환경설정 모달의 그 두 칸은 `<input type="number" step="1">` 뿐이라 **상·하한이 없다**
 *     (`EnvSettingsModal.tsx` 의 「분할매수」·「분할매도」 행 — `max`·`min` 속성 ★0건★).
 *     [적용] 도 값을 안 봤다. ⟹ 「50」·「0」·「2.5」·「-5」 가 그대로 저장됐다.
 *   · 그 값을 **전략 폼을 거치지 않고 그대로 싣는 화면이 셋** 있다 —
 *     `RegisterConfirmModal.tsx:204`·`206`(조건검색식 간편등록) ·
 *     `ImageProposeModal.tsx:328`·`330`(이미지 제안) ·
 *     `AIRecommendations.tsx:265`·`267`(AI 추천).
 *     세 자리 모두 `clamp(Math.round(Number(env.splitBuyCount) || 1), 1, 20)` 이라
 *     **서버가 거절하지 않는다 — 대신 ⟪말없이 고쳐서⟫ 등록한다**.
 *   · 전략 폼(`StrategyForm`)은 이미 `formSaveNormalizeNotes` 가 같은 사실을 누르기 전에
 *     말한다(2026-10-08) — 그래서 ★남은 구멍은 환경설정에 적힌 값 하나뿐★ 이다.
 *     (간격「초」 칸이 `envSplitIntervalNotes` 로 닫힌 것과 ★같은 꼴★ 이다.)
 *
 * ★[적용]을 막지 않는다★ 간격 칸과 다른 점이 여기다 — 간격은 상한을 넘기면 서버가 **422**
 * 로 거절해 ⟪등록이 아예 안 된다⟫ 라서 막는 것이 맞지만, 횟수는 ⟪등록은 되고 수만 달라진다⟫.
 * 막으면 고객이 ⟪될 일을 못 하게⟫ 된다. 그래서 이 상자는 **말만 한다**.
 *
 * ★이 수가 하는 일★ 한 차수의 체결이 몇 조각으로 나뉘는가다 — 50 조각으로 받을 생각이던
 * 고객에게 **20 조각**이 등록되고, 빈칸으로 둔 고객에게는 **1회(나누지 않고 한 번에)** 가
 * 등록된다. 그 셋은 전략 폼을 거치지 않으므로 ⟪등록 뒤 목록에서 숫자를 보고 알아채는 것⟫
 * 외에 알 길이 0곳이었다.
 *
 * ★새 어휘·새 식을 짓지 않는다★ 실리는 수는 전략 폼이 쓰는 `formSentSplitCount` ★한 벌★
 * 이고(`scheduledEntry.ts`), 범위는 `FORM_SAVE_SPLIT_COUNT` 한 곳에서만 읽는다. 문장도
 * `formSaveNormalizeNotes` 의 분할 횟수 갈래 그대로고, 바뀐 것은 ⟪이 화면의 버튼이
 * [등록]이 아니라 [적용]이고, 실리는 자리가 세 경로라는 사실⟫ 뿐이다.
 *
 * ★어제와 같은 값이 실린다(§178)★ 보내는 식을 한 글자도 안 바꿨다 — 세 경로의 `clamp(…)`
 * 가 그대로다. 이 파일은 ⟪무엇이 실리는가⟫ 를 읽을 뿐이다.
 */
import { FORM_SAVE_SPLIT_COUNT, formSentSplitCount } from './scheduledEntry'

export interface EnvSplitCountSettings {
  /** 환경설정 「분할매수 … 회」 입력칸(문자열). */
  splitBuyCount?: number | string | null | undefined
  /** 환경설정 「분할매도 … 회」 입력칸(문자열). */
  splitSellCount?: number | string | null | undefined
}

/**
 * 세 경로가 **실제로 싣는** 분할 횟수.
 *
 * ★세 경로의 식과 같은 결과다★ 그 자리는
 * `clamp(Math.round(Number(raw) || 1), 1, 20)` 이고 이것은
 * `Math.max(1, Math.min(20, Math.round(Number(raw)) || 1))` 이다 — 빈칸·숫자아님·0·
 * 음수·소수·상한초과 어느 갈래에서도 같은 수가 나온다(시험이 두 식을 맞대 센다).
 * 그래서 ★보내는 쪽을 고치지 않고★ 이 함수로 읽는다.
 */
export function envSentSplitCount(raw: number | string | null | undefined): number {
  return formSentSplitCount(raw)
}

/**
 * [적용] 을 누르기 전에 할 말. 적은 값이 그대로 실리면 **빈 배열**이다(0픽셀).
 *
 * ★모르면 침묵한다★ 부르는 쪽이 칸을 안 넘기면(`undefined`·`null`) 아무 말도 안 한다.
 * ★기본값은 조용하다★ 저장소 기본은 `'1'`(`useEnvSettingsStore`) 이라 아무것도 안 고친
 * 고객의 화면은 한 글자도 바뀌지 않는다.
 */
export function envSplitCountNotes(s: EnvSplitCountSettings): string[] {
  const { min, max } = FORM_SAVE_SPLIT_COUNT
  const where = '조건검색식 등록·이미지 제안·AI 추천'
  const notes: string[] = []
  const fields: Array<{ label: string; raw: number | string | null | undefined }> = [
    { label: '분할매수', raw: s.splitBuyCount },
    { label: '분할매도', raw: s.splitSellCount },
  ]
  for (const f of fields) {
    if (f.raw === undefined || f.raw === null) continue
    const rawNum = Number(f.raw)
    const sent = envSentSplitCount(f.raw)
    if (!Number.isFinite(rawNum)) {
      notes.push(`**${f.label} 횟수** 가 **숫자로 읽히지 않습니다** — 이 설정으로 등록하는 화면(${where})에는 기본값 **${sent}회**(나누지 않고 한 번에) 가 실립니다.`)
    } else if (Math.round(rawNum) === 0) {
      notes.push(`**${f.label} 횟수** 가 **0(빈칸 포함)** 입니다 — 이 설정으로 등록하는 화면(${where})에는 기본값 **${sent}회**(나누지 않고 한 번에) 가 실립니다.`)
    } else if (Math.round(rawNum) !== rawNum && sent === Math.round(rawNum)) {
      notes.push(`**${f.label} 횟수** 에 **${rawNum}회** 가 적혀 있지만 이 설정으로 등록하는 화면(${where})에는 **${sent}회** 가 실립니다(한 번 단위로만 등록됩니다).`)
    } else if (rawNum !== sent) {
      notes.push(`**${f.label} 횟수** 에 **${rawNum}회** 가 적혀 있지만 **${min}~${max}회** 만 등록되므로 이 설정으로 등록하는 화면(${where})에는 **${sent}회** 가 실립니다.`)
    }
  }
  return notes
}
