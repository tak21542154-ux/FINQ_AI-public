/**
 * aiModeHalt — 환경설정 「AI 모드」(`aiMode`)의 「정지」를 **실제로 멈추게 하는** 한 벌.
 *
 * ★왜 생겼나 (조각 `ᵈʳᵛ-ᵉⁿᵛᵃⁱᵐᵒᵈᵉ` · 2026-10-08 실측)★
 * 이 칸은 PC 환경설정 모달이 「포착/정지」로 적어 저장하고(`EnvSettingsModal.tsx:288`)
 * 백엔드 모델에도 있는데(`app/api/routes/settings.py:34` :: `aiMode: Optional[str] = "정지"`),
 * ★그 값을 읽는 코드가 PC 전체에 0건★ 이었다(2026-10-08 grep :: 저장소 선언 2줄
 * `useEnvSettingsStore.ts:32`·`:71` + 입력칸 1곳뿐). 「AI 추천 포착/정지」라고 적힌 칸을
 * 「정지」로 두고 [적용]을 눌러도 「🎯 AI 포착종목」 스트립은 그대로 떴고 1분마다
 * `/api/ai/scan` 을 계속 불렀다 — ★끄는 칸이 아무것도 끄지 않았다★.
 * 바로 앞 조각 `ᵈʳᵛ-ᵉⁿᵛʳᶜᵛˡⁱᵐ`(추천 종목수 제한)이 그 사실을 세어 두고, 안내 문구에서
 * 이 손잡이를 가리키려다 ⟪없는 기능⟫ 이라 물렀던 바로 그 자리다(§178).
 *
 * ★무엇을 멈추는가 — 적은 만큼만 멈춘다★
 * ⑴ 스트립을 그리지 않는다(카드 0장) — 대신 ★왜 비었는지와 되돌릴 길★ 을 적는다.
 * ⑵ 1분 폴링(`/api/ai/scan`)도 멈춘다 — 「정지」인데 조회가 계속 나가면 그 말이 거짓이다.
 * ★멈추지 ⟪않는⟫ 것도 적어 둔다★ 이미 등록된 전략은 이 칸과 무관하게 그대로 돈다
 * (그 손잡이는 같은 모달의 별개 칸 `strategyMode` 다) — 「정지」를 전략 정지로 읽은
 * 고객이 돈이 걸린 전략을 멈춘 줄 알면 안 된다. 그래서 안내에 그 한 마디를 함께 싣는다.
 *
 * ★안 건드린 고객은 0픽셀★ 저장소 기본값은 `'포착'` 이고(`useEnvSettingsStore.ts:71`)
 * 「정지」 라는 ★정확한 값★ 외에는 어느 값도 멈추지 않는다(빈칸·`undefined`·모르는 값 포함) —
 * 옛 저장본에 이 키가 없어도 어제와 한 바이트도 같다(§178).
 *
 * ★돈이 나가는 자리가 아니다★ 포착은 참고 목록이고 등록은 고객이 카드를 눌러야 일어난다 —
 * 실자금 주문 경로와 무관하다.
 */

export interface AiModeHalt {
  /** `true` = 포착을 멈춘다(스트립 0장 · 폴링 0회). */
  halted: boolean
  /** 멈춘 사유 한 문장. `halted` 가 `false` 면 `null`(한 글자도 안 적는다). */
  note: string | null
  /** 되돌릴 길 + ★멈추지 않는 것★. `halted` 가 `false` 면 `null`. */
  hint: string | null
}

const RUNNING: AiModeHalt = { halted: false, note: null, hint: null }

/** 「정지」로 멈추는 값은 이 하나뿐이다 — 모르는 값을 끄기로 읽지 않는다. */
const HALT_VALUE = '정지'

/**
 * @param raw `useEnvSettingsStore` 의 `aiMode` 값(저장된 그대로).
 */
export function aiModeHalt(raw: string | null | undefined): AiModeHalt {
  if ((raw ?? '').trim() !== HALT_VALUE) return RUNNING
  return {
    halted: true,
    note: '환경설정 「AI 모드」가 「정지」라서 AI 포착을 멈췄습니다.',
    hint: '다시 받으려면 환경설정 › 시스템매매설정의 「AI 모드」를 「포착」으로 바꾸세요. '
      + '이미 등록된 전략은 이 칸과 무관하게 그대로 돕니다.',
  }
}
