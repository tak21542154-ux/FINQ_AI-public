// 폰 「예약 매매 등록」 30일 미리보기가 ⟪차수 물타기(DCA)를 아예 모른 채⟫ 돌린
// 성적이라는 사실을 결과 상자 위에 한 줄로 적는다 (2026-10-14 · 조각 ᵈʳᵛ-ᵖʳᵛʰⁿᵈᶜᵃ)
//
// ★폰 전용이다 — PC 예약매매 폼에는 이 칸이 0개다★
//  · PC 「예약매매」 폼(`ScheduledStrategyPanel`)의 `createScheduled` payload 에
//    `dca_max_tiers`·`dca_drop_pct`·`dca_multiplier` 가 ★0개★ 다(2026-10-14 에 셌다)
//    ⇒ 서버 기본값 `dca_max_tiers=1`(`app/models/models.py:576`)이 그대로 실려
//    그 폼에서 등록한 전략은 물타기를 ★하지 않는다★ ⇒ 그쪽 미리보기는 어긋나지
//    않는다. 없는 어긋남을 PC 에 적으면 그게 거짓말이 된다(§178).
//  · PC 「➕ 새 전략 등록」(`StrategyForm`)은 이 세 칸을 ★싣는다★
//    (`dca_max_tiers: Math.max(1, Math.min(10, effectiveTiers))`) — 그쪽 미리보기는
//    백테스트 서비스(`app/services/backtest/`)라 ★다른 엔진★ 이다. 그것이
//    물타기를 모델링하는지는 ★아직 안 셌다★ — 다음 조각이 셀 것이다(BACKLOG ㊀).
//
// ★근거(2026-10-14 코드 실측 · 추측 0건)★
//  ⑴ 미리보기 엔진에 물타기가 ★0건★ — `alpha-backend/app/engine/scheduled_preview.py`
//    의 `dca` grep ★0건★ · `tier` grep ★0건★ · `PreviewParams` 에 그 세 칸이 없다.
//    그 엔진의 `simulate()` 는 ⟪진입가 하나⟫ 로 목표·손절·트레일링을 전부 잰다
//    (`if (high - entry) / entry * 100 >= params.take_profit_pct` — `:464`).
//  ⑵ 실엔진은 보유 중 물타기로 ★평단을 갱신한다★ —
//    `scheduled_strategy_engine.py:3108 _dca_should_add()` 가
//    `base * (1 - dca_drop_pct / 100)` 아래로 내려가면 참이 되고,
//    `:3121 _execute_dca_add()` 가 `s.entry_fill_price = _weighted_avg(…)` 로
//    ★가중평균 평단★ 을 다시 쓴다(차수 크기는 `mult ** tier`) ⇒ 목표·손절이
//    ⟪다른 가격⟫ 에서 걸린다.
//  ⑶ 그 세 칸은 이 폼에 있고 등록에 실린다 — `app/scheduled-new.tsx`
//    `dca_max_tiers: dcaEnabled ? Math.max(1, Math.min(10, Number(dcaMaxTiers) || 1)) : 1`
//    (하락 트리거·배수도 같은 자리).
//  ⑷ 그런데 미리보기 결과 상자에 그 말이 ★0곳★ 이었다 — 그 상자가 그리는 것은
//    `exitMismatchNote`(목표·손절·보유선·절반익절·자동보유선) ·
//    `recursiveMismatchNote`(몇 바퀴) · 결과 줄 · 차트 · `data.note` ★다섯★ 이고
//    그 안에 「차수」·「물타기」 는 ★한 글자도★ 없었다. 같은 폼의 `dcaPlanNote`·
//    `dcaGateNote`·`dcaEntryNote` 는 ⟪돈이 얼마 들어가는가⟫·⟪값이 범위 안인가⟫ 를
//    보는 다른 판정이고 ★폼 칸 아래★ 에 선다 — 미리보기 결과 상자가 아니다.
//
// ★하락 트리거가 0 인 회는 침묵한다★ 실엔진도 `(strategy.dca_drop_pct or 0) <= 0`
//   이면 2차 이후를 ★평가조차 하지 않는다★(`_dca_should_add`) ⇒ 1차만 사는 전략이고
//   미리보기와 같은 규칙이다. 그 회에 폼이 말해야 할 것은 이 줄이 아니라
//   `dcaDropGateNote` 이고 그것은 이미 폼 칸 아래에 선다.
// ★1차수만인 회도 침묵한다★ `(dca_max_tiers or 1) <= 1` 이면 같은 함수가 False 다.
// ★모르면 침묵한다★ 부르는 쪽이 칸을 안 넘기면(`undefined`·`null`) ★0픽셀★ —
//   형제 `previewRecursiveNote`·`exitGate` 와 같은 규칙이다.
// ★금액을 한 글자도 말하지 않는다★ 1회 투입이 계약 수·잔고 비율이면 이 화면에
//   금액이 없다(§178 · `dcaTierProgressNote` 와 같은 이유) — 차수·하락·배수만 적는다.
// ★고객이 넣은 값을 몰래 바꾸지 않는다★ 이 파일은 문구만 만든다.
// ★마크다운을 쓰지 않는다★ 이 화면은 `**` 를 그릴 수 있는 자리가 0곳이다.

import { dcaTemplateSpecValue } from './dcaPlan';

export interface PreviewDcaInput {
  /** 차수 물타기 토글(`dcaEnabled`). 꺼져 있으면 폼이 1차·0%·1배수를 고정으로 싣는다. */
  enabled: boolean;
  /** 「최대 차수」 입력칸(`dcaMaxTiers` · 숫자 입력칸이라 문자열이다). */
  maxTiers?: number | string | null;
  /** 「하락 트리거 %」 입력칸(`dcaDropPct`). */
  dropPct?: number | string | null;
  /** 「차수 배수」 입력칸(`dcaMultiplier`). */
  multiplier?: number | string | null;
}

/**
 * 폼이 **실제로 싣는 값** 그대로 — payload 와 ★같은 한 벌★ 이다.
 * (`dca_max_tiers: Math.max(1, Math.min(10, Number(raw) || 1))`)
 *
 * ★`Math.round` 가 없다 — payload 에도 없다★ 「3.5」 는 그대로 나가고 서버의
 * `int` 칸이 422 로 거절한다. 문구에 찍는 수는 ⟪실리는 수⟫ 여야 하므로 여기서도
 * 반올림하지 않는다(형제 `sentRecursiveMaxCycles` 와 같은 이유).
 */
export function sentDcaMaxTiers(raw: number | string | null | undefined): number {
  const n = typeof raw === 'string' ? Number(raw.trim()) : Number(raw);
  return Math.max(1, Math.min(10, n || 1));
}

/** 폼이 싣는 하락 트리거 — `Number(raw) || 0`. 상·하한을 다듬지 않는다. */
export function sentDcaDropPct(raw: number | string | null | undefined): number {
  const n = typeof raw === 'string' ? Number(raw.trim()) : Number(raw);
  return n || 0;
}

/** 폼이 싣는 차수 배수 — `Number(raw) || 1`. 상·하한을 다듬지 않는다. */
export function sentDcaMultiplier(raw: number | string | null | undefined): number {
  const n = typeof raw === 'string' ? Number(raw.trim()) : Number(raw);
  return n || 1;
}

/**
 * 30일 미리보기 결과 위에 띄울 고지. 어긋나지 않으면 `null` — ★그때 화면은 0픽셀★.
 *
 * 형제 `exitPreviewMismatchNote`(청산 규칙) · `previewRecursiveNote`(몇 바퀴) 와
 * ★다른 사실★ 을 말한다(이쪽은 ⟪진입가가 하나인가⟫) — 그래서 셋은 동시에 설 수
 * 있고, 한 줄이 다른 줄을 지우지 않는다.
 */
export function previewDcaNote(input: PreviewDcaInput): string | null {
  if (!input.enabled) return null;
  if (input.maxTiers === undefined || input.maxTiers === null) return null;
  if (input.dropPct === undefined || input.dropPct === null) return null;
  const tiers = sentDcaMaxTiers(input.maxTiers);
  const drop = sentDcaDropPct(input.dropPct);
  //: 실엔진의 `_dca_should_add` 와 ★같은 두 문★ — 둘 중 하나라도 걸리면 1차만 산다.
  if (tiers <= 1) return null;
  if (drop <= 0) return null;
  //: ★정수가 아닌 차수는 등록 자체가 안 된다★ 서버 칸이 `int` 라 422 로 거절돼
  //:   비교할 전략이 생기지 않는다 — 그리고 아래 「최대 N차」 가 반올림된 수를
  //:   적게 되어 ⟪실리는 수⟫ 와 어긋난다(§178). 그 회는 침묵한다.
  if (!Number.isInteger(tiers)) return null;
  const mult = sentDcaMultiplier(input.multiplier);
  //: 스펙 한 줄은 마켓플레이스·PC 와 ★같은 함수·같은 문구★ 다(새 어휘 0글자).
  const spec = dcaTemplateSpecValue({ tiers, dropPct: drop, multiplier: mult });
  const multSentence =
    mult > 1 ? ` 차수마다 투입금이 ${mult}배로 커져 평단이 더 크게 끌려 내려갑니다.` : '';
  return `차수 물타기를 「${spec}」 로 켠 전략인데 이 미리보기는 차수 물타기를 아예 모릅니다 — 1차만 산 것으로 치고 그 진입가 하나로 목표·손절·트레일링을 재었습니다. 실제 엔진은 보유 중 가격이 직전 차수 체결가보다 ${drop}% 아래로 내려가면 다음 차수를 더 사서 평단을 끌어내리고, 목표·손절을 그 평단으로 다시 잽니다(최대 ${tiers}차).${multSentence} 아래 진입가·청산 시점·손익·최대낙폭·보유일수는 1차만 산 전략의 것이고, 등록될 전략의 것이 아닙니다.`;
}
