/**
 * ★폰 「AI 포착」 간편등록이 ⟪실제로 등록하는⟫ 차수 물타기 한 벌 (2026-10-08)★
 *
 * ── 왜 생겼나 (BACKLOG 조각 `ᵈʳᵛ-ᵖʰⁿᵃⁱᵖᵏᵒʳᵈˡⁱᵐ`) ───────────────────────────
 * 이 모달은 서버 제안(`item.suggested`)으로 ★차수·하락폭·배수★ 를 스스로 정해
 * 등록한다. 그 금액이 라이선스 **종목당 주문 한도**를 넘으면 엔진이 주문마다
 * 막는데(`scheduled_strategy_engine._limit_blocks_buy` → `BLOCKED_LIMIT` ·
 * 사유 「종목당 주문 한도 초과 (X원 > Y원)」), 등록 **전에** 그 수를 읽을 자리가
 * 0곳이었다. 그 줄을 그리려면 화면도 ⟪등록될 세 수⟫ 를 알아야 한다.
 *
 * ★이 한 벌이 따로 있어야 하는 이유★ 종전에는 `submitRegister` 안에서만 세 수를
 * 셈했다 — 그 자리는 ★[예] 를 누른 뒤★ 라, 화면이 그 수로 판정하려면 같은 삼항을
 * 한 번 더 적어야 한다. 그러면 ⟪화면이 말한 계획⟫ 과 ⟪등록되는 계획⟫ 이 조용히
 * 갈라진다. 그래서 제출 경로와 그리는 자리가 **이 함수 하나**를 부른다.
 * (PC 의 같은 자리도 같은 규율이다 — `alpha-desktop/src/lib/aiPickOrderPlan.ts`.)
 *
 * ★식은 한 글자도 바꾸지 않았다★ 「제안 차수가 2 이상일 때만 물타기, 아니면
 * 1차·하락 0·배수 1」 이라는 종전 `submitRegister` 의 삼항 셋 그대로다 —
 * 요청 본문에 실리는 값은 어제와 같다(§178). 클램프를 새로 끼우지 않았다.
 */

/** `AiScanItem.suggested` 중 이 셈에 쓰는 칸만. 통째로 없을 수 있다. */
export interface AiPickSuggestion {
  tiers?: number | null;
  drop_pct?: number | null;
  multiplier?: number | null;
}

export interface AiPickRegisterPlan {
  /** 물타기가 실제로 켜지는가 — `tiers > 1` 인 회에만 참이다. */
  dcaEnabled: boolean;
  /** `dca_max_tiers` 로 실리는 값. */
  tiers: number;
  /** `dca_drop_pct` 로 실리는 값. 0 이면 엔진은 2차 이후를 영원히 안 산다. */
  dropPct: number;
  /** `dca_multiplier` 로 실리는 값. */
  multiplier: number;
}

/**
 * 간편등록이 서버로 보낼 차수 물타기 세 수.
 *
 * ★서버 제안을 손대지 않는다★ 제안이 2차 이상이면 그 수를 그대로 싣는다 —
 * 여기서 상한을 새로 씌우면 화면과 등록값이 또 갈린다(한도 줄 쪽의 클램프는
 * `strategyOrderLimitNote` 가 `dcaPlannedTotal` 과 맞춰 쥐고 있다).
 */
export function aiPickRegisterPlan(sug?: AiPickSuggestion | null): AiPickRegisterPlan {
  // ★켜짐 판정은 종전 삼항의 `sug && sug.tiers > 1` 그대로다★
  const dcaEnabled = !!sug && Number(sug.tiers) > 1;
  if (!sug || !dcaEnabled) return { dcaEnabled: false, tiers: 1, dropPct: 0, multiplier: 1 };
  // ★켜진 회에는 서버가 준 값을 ⟪날것으로⟫ 넘긴다★ 여기서 `Number()` 로 감싸면
  // 요청 본문이 어제와 달라질 수 있다(`null`·`0` 갈래). 수로 읽는 일은 이 값을
  // 받는 쪽(`strategyOrderLimitNote`)이 이미 한다.
  return { dcaEnabled: true, tiers: sug.tiers as number, dropPct: sug.drop_pct as number, multiplier: sug.multiplier as number };
}

export default aiPickRegisterPlan;
