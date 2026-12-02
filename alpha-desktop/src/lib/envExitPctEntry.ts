/**
 * 환경설정 「목표선 / 손절선 ★%★」 두 칸이 **말없이 고쳐져 실리는 것**을 [적용] 전에 말한다.
 * (2026-10-08 · 조각 `ᵈʳᵛ-ᵉⁿᵛᵉˣᵗᵖᶜᵗ`)
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다★
 *   · 환경설정 모달의 그 두 칸은 `<input type="number" step="0.5">` 뿐이라 **상·하한이 없다**
 *     (`EnvSettingsModal.tsx` 의 「목표선」·「손절선」 행 — `max`·`min` 속성 ★0건★).
 *     [적용] 도 값을 안 봤다. ⟹ 「0」·「-3」·「150」·「0.05」 가 그대로 저장됐다.
 *   · 그 값을 **전략 폼을 거치지 않고 그대로 싣는 화면이 셋** 있다 —
 *     `RegisterConfirmModal.tsx:132`·`133`(조건검색식 간편등록) ·
 *     `ImageProposeModal.tsx:309`·`310`(이미지 제안) ·
 *     `AIRecommendations.tsx:224`·`225`(AI 추천).
 *     세 자리 모두 `clamp(Number(env.targetPct) || 5, 0.1, 100)` 꼴이다.
 *   · ★이 칸은 ⟪서버가 거절해서⟫ 달라지는 것이 아니다★ 백엔드
 *     `scheduled_strategy.py:115`·`116` 은 `take_profit_pct: float = 2.0` ·
 *     `stop_loss_pct: float = 1.5` 로 **상·하한이 0건**이다 — 즉 서버는 무엇이든 받는다.
 *     수를 고치는 것은 ★이 세 화면 자신★ 이고, 그래서 **등록은 되고 수만 달라진다**.
 *
 * ★이 두 수가 하는 일 — 돈이 나가는 자리다★
 *   · 「목표선」 = 익절 퍼센트, 「손절선」 = (최종매수 후) 평균단가 대비 손절 퍼센트.
 *   · ⑴ ★「0」 을 적어 ⟪끄려 한⟫ 고객에게 ⟪켜진 5%·7%⟫ 가 실린다★ `Number('0') || 5` 는
 *     **0 이 falsy** 라 기본값으로 떨어진다. 엔진의 익절 문은
 *     `change_pct >= (strategy.take_profit_pct or 999)`(`scheduled_strategy.py:1062`) 라
 *     ⟪0 = 영원히 익절 안 함⟫ 인데, 이 세 화면을 거치면 ★5% 에서 팔린다★.
 *   · ⑵ ★「-3」 을 적은 고객에게 ⟪0.1%⟫ 가 실린다★ 손절선 행의 안내가 「평균단가 대비
 *     **-N%** 손절」 이라 **빼기를 같이 적는 것이 자연스럽다**. 그런데 `-3` 은 truthy 라
 *     기본값으로 안 떨어지고 `clamp(-3, 0.1, 100)` = **0.1** 이 된다 ⟹ ★-0.1% 에서
 *     전량이 손절된다★. 목표선도 같아서 ★+0.1% 에 익절된다★.
 *   · 셋 다 전략 폼을 거치지 않으므로 ⟪등록 뒤 목록·상세의 숫자⟫ 외에 알 길이 0곳이었다.
 *
 * ★[적용]을 막지 않는다★ 간격 칸(`envSplitIntervalNotes`)은 상한을 넘기면 서버가 **422** 로
 * 거절해 ⟪등록이 아예 안 된다⟫ 라서 막는 것이 맞지만, 이 두 칸은 ⟪등록은 되고 수만
 * 달라진다⟫. 막으면 고객이 ⟪될 일을 못 하게⟫ 된다. 그래서 이 상자는 **말만 한다** —
 * 「회」 칸(`envSplitCountNotes`)과 ★같은 꼴★ 이다.
 *
 * ★어제와 같은 값이 실린다(§178)★ 보내는 식을 한 글자도 안 바꿨다 — 세 경로의 `clamp(…)`
 * 가 그대로다(시험이 그 줄을 글자로 대조한다). 이 파일은 ⟪무엇이 실리는가⟫ 를 읽을 뿐이다.
 */

/**
 * 세 경로가 쓰는 범위와 기본값 — ★한 곳★ 에서만 읽는다.
 * 세 파일의 `clamp(Number(env.targetPct) || 5, 0.1, 100)` ·
 * `clamp(Number(env.stopLossPct) || 7, 0.1, 100)` 과 같아야 한다(시험이 센다).
 */
export const ENV_EXIT_PCT = { min: 0.1, max: 100, targetFallback: 5, stopLossFallback: 7 } as const

export interface EnvExitPctSettings {
  /** 환경설정 「목표선 … %」 입력칸(문자열). */
  targetPct?: number | string | null | undefined
  /** 환경설정 「손절선 … %」 입력칸(문자열). */
  stopLossPct?: number | string | null | undefined
}

/**
 * 세 경로가 **실제로 싣는** 퍼센트.
 *
 * ★세 경로의 식과 같은 결과다★ 그 자리는 `clamp(Number(raw) || fallback, 0.1, 100)` 이다 —
 * 빈칸·숫자아님·0·음수·하한미만·상한초과 어느 갈래에서도 같은 수가 나온다
 * (시험이 두 식을 맞대 센다). 그래서 ★보내는 쪽을 고치지 않고★ 이 함수로 읽는다.
 */
export function envSentExitPct(raw: number | string | null | undefined, fallback: number): number {
  const { min, max } = ENV_EXIT_PCT
  return Math.max(min, Math.min(max, Number(raw) || fallback))
}

/**
 * [적용] 을 누르기 전에 할 말. 적은 값이 그대로 실리면 **빈 배열**이다(0픽셀).
 *
 * ★모르면 침묵한다★ 부르는 쪽이 칸을 안 넘기면(`undefined`·`null`) 아무 말도 안 한다.
 * ★기본값은 조용하다★ 저장소 기본은 `'5.0'`·`'7.0'`(`useEnvSettingsStore`) 이라 아무것도
 * 안 고친 고객의 화면은 한 글자도 바뀌지 않는다.
 */
export function envExitPctNotes(s: EnvExitPctSettings): string[] {
  const { min, max, targetFallback, stopLossFallback } = ENV_EXIT_PCT
  const where = '조건검색식 등록·이미지 제안·AI 추천'
  const notes: string[] = []
  const fields: Array<{ label: string; raw: number | string | null | undefined; fallback: number; off: string }> = [
    { label: '목표선', raw: s.targetPct, fallback: targetFallback, off: '익절' },
    { label: '손절선', raw: s.stopLossPct, fallback: stopLossFallback, off: '손절' },
  ]
  for (const f of fields) {
    if (f.raw === undefined || f.raw === null) continue
    const rawNum = Number(f.raw)
    const sent = envSentExitPct(f.raw, f.fallback)
    if (!Number.isFinite(rawNum)) {
      notes.push(`**${f.label}** 이 **숫자로 읽히지 않습니다** — 이 설정으로 등록하는 화면(${where})에는 기본값 **${sent}%** 가 실립니다.`)
    } else if (rawNum === 0) {
      notes.push(`**${f.label}** 이 **0(빈칸 포함)** 입니다 — ${f.off}을 ⟪끄는 것이 아니라⟫ 이 설정으로 등록하는 화면(${where})에는 기본값 **${sent}%** 가 실려 **${f.off}이 켜집니다**.`)
    } else if (rawNum < 0) {
      notes.push(`**${f.label}** 에 **${rawNum}%** 가 적혀 있습니다 — 이 칸은 **빼기 없이** 적는 칸이라, 이 설정으로 등록하는 화면(${where})에는 하한인 **${sent}%** 가 실립니다(${f.off}선이 **${sent}%** 에 붙습니다).`)
    } else if (rawNum !== sent) {
      notes.push(`**${f.label}** 에 **${rawNum}%** 가 적혀 있지만 **${min}~${max}%** 만 등록되므로 이 설정으로 등록하는 화면(${where})에는 **${sent}%** 가 실립니다.`)
    }
  }
  return notes
}
