/**
 * aiModeHalt — 폰 「시스템」 탭 「AI 모드」(`aiMode`) 를 ★고를 수 있게 하고 실제로 멈추게★
 * 하는 한 벌 (조각 `ᵈʳᵛ-ᵖʰⁿᵃⁱᵐᵒᵈᵉ` · 2026-10-08).
 *
 * ★왜 생겼나 — 근거는 전부 폰 소스 실측이다(추측 0건)★
 * ⑴ ★고객이 값을 고를 길이 0곳이었다★ `app/(tabs)/system.tsx` 「AI 모드」 행은
 *   `<DropTrigger value={aiMode} />` 뿐이고 `onPress` 가 ★없다★. 그 컴포넌트는 손잡이가
 *   없으면 ▾ 도 안 그리고 눌리지도 않는다(`src/ui/FormRow.tsx` · 2026-09-16 에 그렇게
 *   고쳤다 — 눌리는 척하지 않는 쪽이 맞다). ⟹ ★평평한 값 상자★ 였다.
 * ⑵ ★그 값을 읽는 자리도 0곳이었다★ 폰 전수 `aiMode` grep → 선언 2줄
 *   (`src/store/settings.ts:43`·`:73`) + 그 화면 3줄(상태·읽기·저장)뿐.
 * ⑶ ⟹ 「AI 모드」 는 ★고를 수도 없고 아무것도 하지 않는 칸★ 이었다. 바로 옆 칸
 *   「추천 종목수 제한」 은 2026-10-08 부터 실제로 걸린다(`aiPickLimitCap` ·
 *   `app/ai-picks.tsx` 가 읽는다) — 같은 상자 안에서 ★이 칸만 죽어 있었다★.
 * ⑷ ★PC 는 같은 결함을 이미 닫았다★ `alpha-desktop/src/lib/aiModeHalt.ts`
 *   (조각 `ᵈʳᵛ-ᵉⁿᵛᵃⁱᵐᵒᵈᵉ` · `4306bc1fe`) · 그 회차는 「폰은 고를 수 없으니 0픽셀이다」 로
 *   폰을 물려 두고 ⟪남은 조각 ㊀⟫ 에 「폰 `DropTrigger` 7개가 안 눌린다」 를 적었다 —
 *   ★이 조각이 그 일곱 중 ⟪읽는 자리까지 함께 생기는⟫ 하나를 집었다★.
 *
 * ★무엇을 멈추는가 — 적은 만큼만 멈춘다★
 * ⑴ 「AI 포착 종목」 화면이 카드를 ★0장★ 그린다 — 대신 사유와 되돌릴 길을 적는다.
 * ⑵ `GET /api/ai/scan` 을 ★아예 안 부른다★(첫 조회·[다시 시도]·당겨 새로고침 전부) —
 *   「정지」인데 조회가 계속 나가면 그 말이 거짓이다.
 * ★멈추지 ⟪않는⟫ 것도 함께 적는다★ 이미 등록된 전략은 이 칸과 무관하게 그대로 돈다
 * (그 손잡이는 같은 상자의 별개 칸 `strategyMode` 다) — 「정지」를 전략 정지로 읽은
 * 고객이 돈이 걸린 전략을 멈춘 줄 알면 안 된다.
 *
 * ★안 건드린 고객은 0픽셀★ 「정지」 라는 ★정확한 값★ 외에는 어느 값도 멈추지 않는다.
 * 폰 저장소 기본값은 `'중지'`(`settings.ts:73`) 이고 ⟪PC·백엔드·웹과 다른 말⟫ 인데
 * (BACKLOG `ᵈʳᵛ-ᵉⁿᵛᵃⁱᵐᵒᵈᵉ` ㊁ 가 세어 둔 그 자리다) — ★그 값도 멈추지 않는다★ ⟹
 * 어제까지 저장된 모든 폰이 한 바이트도 안 달라진다(§178). 기본값을 이 조각에서
 * 바꾸지 않은 사유도 그것이다(바꾸면 고객 화면이 아니라 저장본이 움직인다).
 *
 * ★돈이 나가는 자리가 아니다★ 포착은 참고 목록이고 등록은 고객이 카드를 눌러
 * 동의·서명을 거쳐야 일어난다 — 실자금 주문 경로와 무관하다.
 */

/** 고객이 고를 수 있는 값 — ★PC 와 같은 두 말이다★(`EnvSettingsModal.tsx` 「포착/정지」). */
export const AI_MODE_RUN = '포착';
export const AI_MODE_HALT = '정지';
export const AI_MODE_OPTIONS: readonly string[] = [AI_MODE_RUN, AI_MODE_HALT];

export interface AiModeHalt {
  /** `true` = 포착을 멈춘다(카드 0장 · 조회 0회). */
  halted: boolean;
  /** 멈춘 사유 한 문장. `halted` 가 `false` 면 `null`(한 글자도 안 적는다). */
  note: string | null;
  /** 되돌릴 길 + ★멈추지 않는 것★. `halted` 가 `false` 면 `null`. */
  hint: string | null;
}

const RUNNING: AiModeHalt = { halted: false, note: null, hint: null };

/**
 * @param raw `loadSystemSettings()` 의 `aiMode` 값(저장된 그대로 · 아직 못 읽었으면 `null`).
 */
export function aiModeHalt(raw: string | null | undefined): AiModeHalt {
  if ((raw ?? '').trim() !== AI_MODE_HALT) return RUNNING;
  return {
    halted: true,
    note: '「시스템」 탭의 「AI 모드」가 「정지」라서 AI 포착을 멈췄습니다.',
    hint: '다시 받으려면 「시스템」 탭 › 시스템 트레이딩 설정의 「AI 모드」를 '
      + '「포착」으로 바꾸고 [적용] 을 눌러 주세요. '
      + '이미 등록된 전략은 이 칸과 무관하게 그대로 돕니다.',
  };
}

/**
 * 폼에서 ★어느 쪽이 골라져 있는가★ — 위 판정과 ⟪같은 잣대⟫ 다(사본을 만들지 않는다).
 *
 * ★모르는 값은 「포착」으로 그린다★ 저장본에 `'중지'`·빈칸·옛 키 없음이 들어 있어도
 * ⟪멈추지 않는다⟫ 가 사실이므로 그 사실을 그린다 — 두 칩 다 꺼진 상자를 만들면
 * 고객은 ⟪아직 안 골랐다⟫ 로 읽는데, 실제로는 포착이 돌고 있다(§178).
 */
export function aiModeOption(raw: string | null | undefined): string {
  return aiModeHalt(raw).halted ? AI_MODE_HALT : AI_MODE_RUN;
}

export default aiModeHalt;
