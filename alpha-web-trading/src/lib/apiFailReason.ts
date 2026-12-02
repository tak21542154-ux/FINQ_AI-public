/**
 * apiFailReason.ts — 서버가 말한 ⟪사유 한 줄⟫ 만 꺼내는 한 벌.
 *
 * ★왜 한 벌인가★ 이 앱의 전략 화면 셋(`SubStrategy`·`StrategyPanel`·
 *   `StrategyConfigModal`)이 각자 제 `apiCall` 을 들고 있어, 실패하면 응답 본문을
 *   ⟪그대로⟫ 고객 눈에 띄웠다 — `❌ {"detail":"Not authenticated"}` 같은 JSON
 *   덩어리다. 세 자리가 ★같은 글자★ 로 말하도록 판정을 여기 하나로 둔다.
 *
 * ★지어내지 않는다(§178)★ `detail` 을 못 꺼내면 본문을 그대로, 본문이 비면
 *   상태코드를 그대로 쓴다. 없는 사유를 대신 지어내지 않는다.
 */

/** 응답 본문에서 사유 한 줄만 꺼낸다. 못 꺼내면 본문, 본문이 비면 상태코드. */
export function apiFailReason(text: string, status: number): string {
  try {
    const detail = (JSON.parse(text) as { detail?: unknown })?.detail;
    if (typeof detail === "string" && detail.trim()) return detail.trim();
  } catch { /* JSON 이 아니면 본문을 그대로 쓴다 */ }
  return (text || "").trim() || String(status);
}
