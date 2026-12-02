/**
 * aiPickSignalLabel — PC `src/lib/aiPickSignalLabel.ts` 와 ⟪같은 잣대⟫ 를 폰에 옮긴다.
 *
 * ★왜 생겼나★ 폰 「AI 포착」 카드(`app/ai-picks.tsx`)는 이 셈을 인라인으로만
 * 갖고 있어 `scripts/check_qty_text_parity.py` 가 PC ↔ 폰을 대조할 함수가 없었다
 * (BACKLOG 「뉴스 감성의 '확신도'…」 항목 ㊡″). 폰은 별 패키지라 PC 파일을 import
 * 할 수 없어 ★잣대만 그대로 옮긴다★(수를 베끼지 않고 규칙을 적는다) — 어느 쪽을
 * 고치든 다른 쪽이 조용히 끌려가지 않게 하려는 것이다.
 *
 * ★모르면 침묵한다, 0 은 침묵하지 않는다★ 자세한 경위는 PC 파일 머리말을 본다.
 */

/** PC 와 같은 낱말 — 두 기기가 갈리지 않게 한 자리에 둔다. */
export const AI_PICK_SIGNAL_PREFIX = '신호';

/**
 * @param score `/api/ai/scan` 의 `score`(0~1). 없거나·숫자가 아니거나·음수면 `''`.
 * @returns 예: `신호 43` · `신호 0`(잰 0) · 적을 것이 없으면 `''`.
 */
export function aiPickSignalLabel(score: unknown): string {
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0) return '';
  return `${AI_PICK_SIGNAL_PREFIX} ${Math.round(score * 100)}`;
}
