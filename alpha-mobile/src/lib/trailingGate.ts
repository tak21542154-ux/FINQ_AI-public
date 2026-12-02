// 트레일링 스탑이 **엔진에서 실제로 도는 설정인지** 판정한다 — 폰 사본 (2026-08-27)
//
// ★데스크톱 `alpha-desktop/src/lib/trailingGate.ts` 의 사본이다★ RN 은 데스크톱
// 소스를 import 하지 못해 두 벌로 들고 있다. 갈라지면 같은 전략을 PC 와 폰으로
// 보는 고객이 서로 다른 말을 듣는다 — `scripts/check_qty_text_parity.py` 가
// 아래 세 함수를 글자 단위로 대조한다.
//
// 근거(2026-08-27 코드 실측): 엔진은 두 값이 **모두 참(0 이 아님)** 일 때만
// 트레일링을 평가한다 — `scheduled_strategy_engine.py:549`
// `if strategy.trailing_arm_pct and strategy.trailing_distance_pct and high_price > 0`.
// 그런데 폰 등록 폼(`app/scheduled-new.tsx`)은 '트레일링 스탑' 을 켠 채 칸을
// 비우거나 0 을 넣어도 그대로 보냈고(`Number('') === 0`), 백엔드에도 `ge` 제약이
// 없어 422 도 나지 않는다. 고객은 **켰다고 믿는 트레일링이 한 번도 돌지 않는다.**
// 전략마켓 템플릿 상세(`lib/marketplace.strategyRows`)도 `!= null` 만 보고
// `+0% 도달 후 고점 대비 -0.3%` 로 찍어 **안 도는 트레일링을 팔고 있었다.**
//
// ★음수는 꺼지는 것이 아니라 거꾸로 돈다★ 파이썬에서 음수는 참이라 게이트를
// 통과한다. 거리가 음수면 발동하는 순간 곧바로 청산되고, 발동이 음수면 진입
// 직후부터 발동해 고점 대비 손절로 변한다.
//
// ★이 파일은 문구만 만든다★ 고객이 넣은 값을 몰래 바꾸지 않는다(§178).
// ★금액·손익을 한 글자도 말하지 않는다★ 도는가 / 언제 도는가만 적는다.

export type TrailingGateReason =
  /** 한쪽이라도 0·빈칸·숫자가 아님 → 엔진의 `and` 게이트에서 통째로 꺼진다. */
  | 'off'
  /** 거리가 음수 → 발동하는 순간 곧바로 청산된다. */
  | 'inverted_distance'
  /** 발동이 음수(거리는 양수) → 진입 직후부터 발동해 고점 대비 손절이 된다. */
  | 'negative_arm';

/** 폼 입력값. 숫자 입력칸이라 문자열로 들어온다(빈칸은 `''`). */
export interface TrailingGateInput {
  /** '트레일링 스탑' 스위치 상태. 꺼져 있으면 판정하지 않는다. */
  enabled: boolean;
  armPct: number | string | null | undefined;
  distancePct: number | string | null | undefined;
}

/** 폼 문자열을 엔진이 받는 값으로 — 빈칸·공백은 `Number('')===0` 과 같게 0 이다. */
function asNumber(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return NaN;
  const n = Number(typeof v === 'string' ? v.trim() : v);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * 무엇이 잘못됐는가. 정상 입력(둘 다 0 초과)이거나 체크가 꺼져 있으면 `null` —
 * ★제대로 넣은 고객의 화면은 한 글자도 바뀌지 않는다.★
 */
export function trailingGateReason(input: TrailingGateInput): TrailingGateReason | null {
  if (!input.enabled) return null;
  const arm = asNumber(input.armPct);
  const dist = asNumber(input.distancePct);
  if (Number.isNaN(arm) || Number.isNaN(dist) || arm === 0 || dist === 0) return 'off';
  if (dist < 0) return 'inverted_distance';
  if (arm < 0) return 'negative_arm';
  return null;
}

/**
 * 등록 폼에 띄울 한 문단. 아직 입력칸이 눈앞에 있으므로 **그 자리를 고치라고**
 * 말한다(이미 저장된 전략을 가리키는 `dcaDropGateListNote` 와 다른 이유다).
 *
 * ★금액·손익을 한 글자도 말하지 않는다★ 이 화면의 1회 투입은 계약 수·잔고
 * 비율일 수 있고, 트레일링이 얼마를 벌거나 잃는지는 아무도 모른다(§178).
 * 엔진 코드만으로 참인 사실 — 도는가/언제 도는가 — 만 적는다.
 */
export function trailingGateNote(input: TrailingGateInput): string | null {
  switch (trailingGateReason(input)) {
    case 'off':
      return '트레일링 스탑을 켰지만 발동·거리 중 한쪽이 0(빈칸 포함)이라 실행되지 않습니다 — 등록돼도 익절·손절만 적용됩니다. 두 칸 모두 0보다 크게 입력하세요.';
    case 'inverted_distance':
      return '거리를 음수로 넣으면 트레일링이 거꾸로 돕니다 — 발동 수익률에 닿는 순간 곧바로 청산됩니다. 부호 없이 0.3 처럼 입력하세요.';
    case 'negative_arm':
      return '발동 수익률을 음수로 넣으면 진입 직후부터 발동해, 수익이 나기 전에도 고점 대비 거리만큼 떨어지면 청산됩니다. 부호 없이 0.5 처럼 입력하세요.';
    default:
      return null;
  }
}

// ── 이미 저장된 전략 / 마켓 템플릿 ───────────────────────────────────────────

/**
 * 서버에 **이미 저장된** 예약매매 전략·마켓 템플릿의 트레일링 설정. 폼과 달리
 * 문자열이 아니라 `number | null` 이다(`payload.trailing_arm_pct` 등).
 */
export interface TrailingSavedInput {
  armPct?: number | null;
  distancePct?: number | null;
  /**
   * ★자동보유선(`auto_hold_enabled`)을 켠 전략은 판정하지 않는다★ 엔진은 그 가지
   * 끝에서 `return` 으로 **정규 매도 로직을 통째로 건너뛴다**
   * (`scheduled_strategy_engine.py:4684` 「자동보유선 관리 중 — 정규 매도 로직
   * 스킵」) ⇒ `_check_exit_condition:796` 의 트레일링 문이 **한 번도 불리지
   * 않는다.** 그 전략에 「발동하는 순간 곧바로 청산됨」 은 ★거짓★ 이고, 화면은
   * 바로 아래 자동보유선 줄로 실제로 도는 로직을 이미 적는다.
   * 서버 그물(`scheduled_inverted_trailing_reason` 첫 줄)도 ★같은 잣대★ 로
   * 이 회를 통과시킨다 — 세 자리가 다른 말을 하면 어느 하나는 거짓이다.
   *
   * ★안 주면 종전 그대로★ 마켓 템플릿·구버전 서버는 이 값을 안 준다(`undefined`)
   * — 그때는 종전과 한 글자도 다르지 않게 판정한다(서버도 기본값 `False` 다).
   */
  autoHoldEnabled?: boolean | null;
}

/**
 * 트레일링을 **켠 것으로 볼 수 있는가**. 폼은 스위치를 끄면 두 값을 `null` 로
 * 보낸다 — 그때는 고객이 안 쓰기로 한 것이라 결함이 아니다. 한쪽이라도 값이
 * 들어와 있으면 '켜려고 했다' 로 본다.
 */
function trailingSavedEnabled(s: TrailingSavedInput): boolean {
  return s.armPct != null || s.distancePct != null;
}

/**
 * 저장된 설정의 트레일링이 엔진에서 **의도대로 도는가** — 아니면 무엇이 잘못됐나.
 * 판정 규칙은 등록 폼과 같다(`trailingGateReason`).
 */
export function trailingSavedGateReason(s: TrailingSavedInput): TrailingGateReason | null {
  if (s.autoHoldEnabled === true) return null;
  if (!trailingSavedEnabled(s)) return null;
  return trailingGateReason({ enabled: true, armPct: s.armPct, distancePct: s.distancePct });
}

/** 이 전략에 아래 문구를 붙여야 하는가. */
export function trailingSavedGateApplies(s: TrailingSavedInput): boolean {
  return trailingSavedGateReason(s) !== null;
}

/**
 * 이미 **저장된** 예약매매 전략의 목록·상세에 띄울 한 문단.
 *
 * ★등록 폼(`trailingGateNote`)과 문장을 나눠 쓰는 이유★ 폼에는 아직 입력칸이 있어
 * 그 자리를 고치라고 말할 수 있다. 이미 저장된 전략에는 그 칸이 없으므로
 * `dcaDropGateListNote` 와 같이 **취소·재등록**을 가리킨다.
 *
 * ★금액·손익을 한 글자도 말하지 않는다★ 이 화면의 1회 투입은 계약 수·잔고 비율일
 * 수 있고, 트레일링이 얼마를 벌거나 잃는지는 아무도 모른다(§178). 엔진 코드만으로
 * 참인 사실 — 도는가 / 언제 도는가 — 만 적는다.
 */
export function trailingSavedGateNote(s: TrailingSavedInput): string | null {
  switch (trailingSavedGateReason(s)) {
    case 'off':
      return '트레일링 스탑이 켜진 채 저장됐지만 발동·거리 중 한쪽이 0 이라 실행되지 않습니다 — 이 전략에는 익절·손절만 적용됩니다. 트레일링을 받으려면 취소하고 두 값을 모두 0보다 크게 넣어 다시 등록하세요.';
    case 'inverted_distance':
      return '트레일링 거리가 음수로 저장돼 있어 거꾸로 돕니다 — 발동 수익률에 닿는 순간 곧바로 청산됩니다. 취소하고 거리를 부호 없이(예: 0.3) 다시 등록하세요.';
    case 'negative_arm':
      return '트레일링 발동 수익률이 음수로 저장돼 있어 진입 직후부터 발동합니다 — 수익이 나기 전에도 고점 대비 거리만큼 떨어지면 청산됩니다. 취소하고 발동을 부호 없이(예: 0.5) 다시 등록하세요.';
    default:
      return null;
  }
}

/**
 * 전략마켓 템플릿 상세(`TemplateDetailModal`)의 '트레일링' 행 값.
 *
 * ★없는 트레일링을 팔지 않는다★ 상세는 `arm != null && distance != null` 만 보고
 * `+0% 도달 후 고점 대비 -0.3%` 처럼 찍고 있었다 — 엔진은 그 템플릿으로 트레일링을
 * **돌리지 않는다**(`scheduled_strategy_engine.py:549` 의 `and` 게이트). 판정은
 * 등록 폼·저장된 전략과 **같은** `trailingGateReason` 을 재사용한다 — 세 화면이
 * 다른 말을 하면 어느 하나는 거짓이다. `dcaTemplateSpecValue` 와 같은 자리다.
 *
 * 한쪽만 들어온 템플릿(예: 발동만 있고 거리는 `null`)도 행을 띄운다 — 그때도
 * 엔진에서는 안 돌기 때문이다. 둘 다 `null` 이면 트레일링을 쓰지 않는 템플릿이라
 * `null` 을 돌려 행 자체를 감춘다.
 *
 * ★금액·손익을 한 글자도 말하지 않는다★(§178) — 설정이 도는가/언제 도는가만 적는다.
 */
export function trailingTemplateSpecValue(s: TrailingSavedInput): string | null {
  if (!trailingSavedEnabled(s)) return null;
  const arm = asNumber(s.armPct);
  const dist = asNumber(s.distancePct);
  switch (trailingSavedGateReason(s)) {
    case 'off':
      return '트레일링 실행 안 됨 — 발동·거리 중 한쪽이 0(비어 있음 포함)이라 이 템플릿을 그대로 등록해도 익절·손절만 적용됩니다';
    case 'inverted_distance':
      return `거리 ${dist}% (음수) — 거꾸로 돌아 발동 수익률에 닿는 순간 곧바로 청산됩니다`;
    case 'negative_arm':
      return `발동 ${arm}% (음수) — 진입 직후부터 발동해 고점 대비 ${dist}% 손절로 돕니다`;
    default:
      return `+${arm}% 도달 후 고점 대비 -${dist}%`;
  }
}
