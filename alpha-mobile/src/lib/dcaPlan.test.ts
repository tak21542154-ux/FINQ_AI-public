// dcaPlan — 차수 물타기 총 투입금 고지 회귀
//
// 이 화면이 틀리면 고객이 **자기가 거는 돈의 액수를 잘못 안다.** 1회 투입금만
// 보고 등록했다가 7배가 나가는 것이 원래 문제였으므로, 총액 계산과 침묵 조건을
// 여기에 못박는다.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { scheduledGroup } from './scheduledPausedView';
import {
  dcaAmountKnown,
  dcaDropGateApplies,
  dcaDropGateListNote,
  dcaDropGateNote,
  dcaPlanNote,
  dcaPlannedTotal,
  dcaTemplateSpecValue,
  dcaTierProgressNote,
  scheduledFormDcaMaxTiers,
} from './dcaPlan';

describe('dcaPlannedTotal', () => {
  it('배수 2 · 3차 — 1차의 7배가 들어간다', () => {
    expect(dcaPlannedTotal({ perTierAmount: 100000, multiplier: 2, tiers: 3 })).toBe(700000);
  });

  it('배수 1 이면 회차 수만큼', () => {
    expect(dcaPlannedTotal({ perTierAmount: 100000, multiplier: 1, tiers: 3 })).toBe(300000);
  });

  // ★데스크톱 `dcaPlannedTotal` 과 같은 클램프★ 갈라지면 PC 와 폰이 같은 전략에
  // 다른 총액을 말한다.
  it('회차는 1~10 정수로 클램프한다', () => {
    expect(dcaPlannedTotal({ perTierAmount: 100, multiplier: 1, tiers: 0 })).toBe(100);
    expect(dcaPlannedTotal({ perTierAmount: 100, multiplier: 1, tiers: 99 })).toBe(1000);
    expect(dcaPlannedTotal({ perTierAmount: 100, multiplier: 1, tiers: 2.4 })).toBe(200);
  });

  it('배수는 최소 1 — 0.5 를 넣어도 총액이 줄지 않는다', () => {
    expect(dcaPlannedTotal({ perTierAmount: 100, multiplier: 0.5, tiers: 3 })).toBe(300);
  });

  it('1차 투입금이 없으면 0', () => {
    expect(dcaPlannedTotal({ perTierAmount: 0, multiplier: 2, tiers: 3 })).toBe(0);
  });
});

describe('dcaAmountKnown', () => {
  it('금액 입력만 true — 계약 수·잔고 비율은 금액이 아니다', () => {
    expect(dcaAmountKnown('krw')).toBe(true);
    expect(dcaAmountKnown('usdt')).toBe(true);
    expect(dcaAmountKnown('shares')).toBe(false);
    expect(dcaAmountKnown('percent_balance')).toBe(false);
    expect(dcaAmountKnown(null)).toBe(false);
  });
});

describe('dcaPlanNote', () => {
  it('원화 계좌 — 총액·1차·배수를 그대로 적는다', () => {
    expect(
      dcaPlanNote({ entrySizeType: 'krw', entrySizeValue: 100000, tiers: 3, multiplier: 2, assetClass: 'stock' }),
    ).toBe('3차까지 다 채우면 최대 700,000원이 들어갑니다 — 1차 100,000원 · 차수마다 ×2');
  });

  // 표기는 모의투자 `paperMoney` 와 같은 규약이다(USD 는 $ + 소수 2자리 고정).
  it('해외주식 — 달러로 적는다. 원으로 적으면 안 된다', () => {
    expect(
      dcaPlanNote({ entrySizeType: 'usdt', entrySizeValue: 500, tiers: 3, multiplier: 2, assetClass: 'us_stock' }),
    ).toBe('3차까지 다 채우면 최대 $3,500.00이 들어갑니다 — 1차 $500.00 · 차수마다 ×2');
  });

  it('글로벌 선물도 달러', () => {
    expect(
      dcaPlanNote({ entrySizeType: 'usdt', entrySizeValue: 50, tiers: 2, multiplier: 1, assetClass: 'futures' }),
    ).toBe('2차까지 다 채우면 최대 $100.00이 들어갑니다 — 1차 $50.00 · 차수마다 같은 금액');
  });

  it('코인 원화마켓은 원', () => {
    expect(
      dcaPlanNote({ entrySizeType: 'krw', entrySizeValue: 50000, tiers: 2, multiplier: 1.5, assetClass: 'crypto' }),
    ).toBe('2차까지 다 채우면 최대 125,000원이 들어갑니다 — 1차 50,000원 · 차수마다 ×1.5');
  });

  it('1차뿐이면 아무 말도 안 한다 — 총액이 곧 1차 투입금이라 새 정보가 없다', () => {
    expect(
      dcaPlanNote({ entrySizeType: 'krw', entrySizeValue: 100000, tiers: 1, multiplier: 2, assetClass: 'stock' }),
    ).toBeNull();
  });

  it('1차 투입금을 아직 안 넣었으면 아무 말도 안 한다', () => {
    expect(
      dcaPlanNote({ entrySizeType: 'krw', entrySizeValue: 0, tiers: 3, multiplier: 2, assetClass: 'stock' }),
    ).toBeNull();
  });

  // ★엔진이 사지 않는 돈을 총액에 넣지 않는다★ 하락 트리거가 0 이면
  // `scheduled_strategy_engine.py` 가 2차 이후를 아예 평가하지 않는다 —
  // 회차만 3차로 남아 있어도 실제로 들어가는 돈은 1차뿐이다(§178).
  it('하락 트리거가 0이면 아무 말도 안 한다 — 2차 이후를 사지 않는다', () => {
    expect(
      dcaPlanNote({ entrySizeType: 'krw', entrySizeValue: 100000, tiers: 3, multiplier: 2, dropPct: 0, assetClass: 'stock' }),
    ).toBeNull();
  });

  it('하락 트리거가 있으면 종전대로 총액을 적는다', () => {
    expect(
      dcaPlanNote({ entrySizeType: 'krw', entrySizeValue: 100000, tiers: 3, multiplier: 2, dropPct: 5, assetClass: 'stock' }),
    ).toBe('3차까지 다 채우면 최대 700,000원이 들어갑니다 — 1차 100,000원 · 차수마다 ×2');
  });

  // 구버전 서버는 `dca_drop_pct` 를 안 준다 — 모르는 것을 '0' 으로 단정해
  // 침묵하면 총액을 숨기는 것이 된다. 모르면 종전대로 적는다.
  it('하락 트리거를 모르면(undefined) 종전 판단을 바꾸지 않는다', () => {
    expect(
      dcaPlanNote({ entrySizeType: 'krw', entrySizeValue: 100000, tiers: 3, multiplier: 2, assetClass: 'stock' }),
    ).toBe('3차까지 다 채우면 최대 700,000원이 들어갑니다 — 1차 100,000원 · 차수마다 ×2');
    expect(
      dcaPlanNote({ entrySizeType: 'krw', entrySizeValue: 100000, tiers: 3, multiplier: 2, dropPct: null, assetClass: 'stock' }),
    ).toBe('3차까지 다 채우면 최대 700,000원이 들어갑니다 — 1차 100,000원 · 차수마다 ×2');
  });

  // ★없는 금액을 지어내지 않는다★ 계약 수·잔고 비율은 승수·증거금률·잔고가
  // 있어야 금액이 되고 그 값들은 이 화면에 없다(§178).
  it('계약 수·잔고 비율 입력에는 총액을 적지 않는다', () => {
    expect(
      dcaPlanNote({ entrySizeType: 'shares', entrySizeValue: 3, tiers: 3, multiplier: 2, assetClass: 'kr_futures' }),
    ).toBeNull();
    expect(
      dcaPlanNote({ entrySizeType: 'percent_balance', entrySizeValue: 20, tiers: 3, multiplier: 2 }),
    ).toBeNull();
  });
});

// 마켓플레이스 템플릿 상세 — PC(`dcaPreviewText.dcaTemplateSpecValue`)와 같은 문구여야 한다.
describe('dcaTemplateSpecValue — 없는 물타기를 팔지 않는다', () => {
  it('하락 트리거가 있으면 종전대로 적는다', () => {
    expect(dcaTemplateSpecValue({ tiers: 3, dropPct: 5, multiplier: 2 })).toBe(
      '최대 3차 · 하락 -5% 마다 · 2배수',
    );
  });

  it('하락 트리거가 0 이면 1차만 실행된다고 말한다', () => {
    const v = dcaTemplateSpecValue({ tiers: 3, dropPct: 0, multiplier: 2 });
    expect(v).toContain('1차만 실행');
    expect(v).toContain('3차');
    expect(v).not.toContain('-0%');
  });

  it('하락 트리거가 없는(null) 템플릿도 같은 판단을 받는다', () => {
    expect(dcaTemplateSpecValue({ tiers: 5, dropPct: null, multiplier: null })).toContain('1차만 실행');
  });
});

// ★침묵을 그대로 두면 고객은 3차 물타기를 켠 줄 안다★ `dcaPlanNote` 가 하락
// 트리거 0 에서 null 을 주는 것은 맞지만, 폰 등록 폼은 그때 아무 말도 하지
// 않았다 — PC 등록 폼은 같은 자리에서 `dcaDropGateNote` 를 띄우고 있었다.
describe('dcaDropGateApplies', () => {
  it('하락 트리거 0 · 2차 이상이면 게이트가 걸린다', () => {
    expect(dcaDropGateApplies({ tiers: 3, dropPct: 0 })).toBe(true);
    expect(dcaDropGateApplies({ tiers: 2, dropPct: 0 })).toBe(true);
  });

  it('하락 트리거가 있으면 걸리지 않는다 — 종전 화면 그대로다', () => {
    expect(dcaDropGateApplies({ tiers: 3, dropPct: 5 })).toBe(false);
    expect(dcaDropGateApplies({ tiers: 3, dropPct: 0.1 })).toBe(false);
  });

  it('1차면 물타기 자체가 없으므로 걸리지 않는다', () => {
    expect(dcaDropGateApplies({ tiers: 1, dropPct: 0 })).toBe(false);
  });

  // 구버전 서버/프리셋은 `dca_drop_pct` 를 안 준다 — 모르는 것을 0 으로 단정해
  // "실행되지 않습니다" 라고 말하면 없는 결함을 지어내는 것이다(§178).
  it('하락 트리거를 모르면(undefined·null) 판단하지 않는다', () => {
    expect(dcaDropGateApplies({ tiers: 3 })).toBe(false);
    expect(dcaDropGateApplies({ tiers: 3, dropPct: null })).toBe(false);
  });

  // 총액 줄과 게이트 줄은 **동시에 뜨지 않는다** — 같은 자리에서 서로 다른 말을
  // 하면 안 된다. 한쪽이 말하면 다른 쪽은 조용하다.
  it('총액 줄과 배타적이다 — 게이트가 걸리면 총액은 null 이다', () => {
    const input = { entrySizeType: 'krw', entrySizeValue: 100000, tiers: 3, multiplier: 2, dropPct: 0, assetClass: 'stock' };
    expect(dcaDropGateApplies(input)).toBe(true);
    expect(dcaPlanNote(input)).toBeNull();

    const ok = { ...input, dropPct: 5 };
    expect(dcaDropGateApplies(ok)).toBe(false);
    expect(dcaPlanNote(ok)).not.toBeNull();
  });
});

describe('dcaDropGateNote', () => {
  // ★회차를 숨기지 않는다★ 고객이 3차를 눌렀다는 사실은 그대로 말하고,
  // 실행되지 않는다는 사실과 고칠 자리를 함께 적는다.
  it('등록한 회차를 그대로 말하고, 고칠 자리를 알려준다', () => {
    expect(dcaDropGateNote(3)).toBe(
      '하락 트리거가 0% 이라 2차 이후는 매수되지 않습니다 — 3차로 등록해도 실제로 들어가는 돈은 1차 투입금뿐입니다. 2차 이후를 받으려면 하락 트리거를 0보다 크게 입력하세요.',
    );
    expect(dcaDropGateNote(10)).toContain('10차로 등록해도');
  });

  // 폼은 문자열 입력이라 빈칸·글자가 들어온다. NaN 이 문장에 찍히면 안 된다.
  it('회차가 깨진 값이어도 문장이 깨지지 않는다', () => {
    expect(dcaDropGateNote(Number('') || 0)).toContain('2차로 등록해도');
    expect(dcaDropGateNote(Number('abc'))).toContain('2차로 등록해도');
    expect(dcaDropGateNote(99)).toContain('10차로 등록해도');
  });

  // ★PC 와 폰이 같은 사실을 말한다★ 문구는 화면마다 다르되(폰엔 예상 테이블이
  // 없다) 마켓플레이스 한 줄과 같은 규약을 쓴다.
  it('마켓플레이스 한 줄과 같은 규약을 쓴다', () => {
    const spec = dcaTemplateSpecValue({ tiers: 3, dropPct: 0, multiplier: 2 });
    expect(spec).toContain('하락 트리거가 0% 이라');
    expect(dcaDropGateNote(3)).toContain('하락 트리거가 0% 이라');
  });
});

// ★등록 폼은 말하는데 목록은 침묵했다★ 하락 트리거 0 · 3차로 **이미 등록된**
// 전략을 예약매매 목록에서 보면 `dcaPlanNote` 가 null 이라 그 자리에 아무것도
// 없었다 — 고객은 '최대 3차' 를 그대로 믿는다. 실제로 나가는 주문은 1차뿐이다.
describe('dcaDropGateListNote', () => {
  it('등록된 회차를 그대로 말하고, 이미 등록된 전략을 고칠 방법을 알려준다', () => {
    expect(dcaDropGateListNote(3)).toBe(
      '하락 트리거가 0% 이라 3차로 등록돼 있어도 2차 이후는 매수되지 않습니다 — 실제로 실행되는 것은 1차뿐입니다. 2차 이후를 받으려면 취소하고 하락 트리거를 0보다 크게 넣어 다시 등록하세요.',
    );
  });

  // ★폼과 다른 문장을 쓰는 이유★ 이미 저장된 전략에는 고칠 입력칸이 없다.
  // '입력하세요' 라고 하면 고객이 없는 칸을 찾는다 — 취소·재등록을 가리켜야 한다.
  it('폼 문구와 달리 취소·재등록을 가리킨다', () => {
    expect(dcaDropGateNote(3)).toContain('입력하세요');
    expect(dcaDropGateListNote(3)).toContain('취소하고');
    expect(dcaDropGateListNote(3)).not.toContain('등록해도 실제로 들어가는 돈');
  });

  // ★금액을 말하지 않는다★ 목록에는 계약 수·잔고 비율 입력 전략도 섞여 있다.
  // 금액을 모르는 전략에 금액을 적으면 지어내는 것이다(§178).
  it('금액을 한 글자도 말하지 않는다 — 계약 수·잔고 비율 전략에도 그대로 쓴다', () => {
    const note = dcaDropGateListNote(3);
    expect(note).not.toMatch(/원|\$/);
    expect(note).not.toContain('투입금');
  });

  // 서버 값이 비었거나 깨져도 문장에 NaN 이 찍히면 안 된다.
  it('회차가 깨진 값이어도 문장이 깨지지 않는다', () => {
    expect(dcaDropGateListNote(Number(undefined) || 0)).toContain('2차로 등록돼');
    expect(dcaDropGateListNote(99)).toContain('10차로 등록돼');
    expect(dcaDropGateListNote(1)).toContain('2차로 등록돼');
  });

  // ★목록의 두 줄은 배타적이다★ 게이트가 걸리면 총액 줄은 반드시 침묵한다 —
  // 같은 자리에서 서로 다른 말을 하지 않는다.
  it('총액 줄과 동시에 뜨지 않는다', () => {
    const gated = { entrySizeType: 'krw', entrySizeValue: 100000, tiers: 3, multiplier: 2, dropPct: 0, assetClass: 'stock' };
    expect(dcaDropGateApplies(gated)).toBe(true);
    expect(dcaPlanNote(gated)).toBeNull();

    const ok = { ...gated, dropPct: 5 };
    expect(dcaDropGateApplies(ok)).toBe(false);
    expect(dcaPlanNote(ok)).not.toBeNull();
  });

  // 마켓플레이스·등록 폼과 같은 사실 문장을 쓴다.
  it('세 화면이 같은 규약을 쓴다', () => {
    expect(dcaDropGateListNote(3)).toContain('하락 트리거가 0% 이라');
    expect(dcaDropGateListNote(3)).toContain('2차 이후는 매수되지 않습니다');
  });
});

// ★이미 몇 차까지 들어갔는가★ 폰은 이 칸(`dca_current_tier`)을 읽는 자리가 0곳이어서,
// 3차 물타기 전략이 1차만 산 상태인지 3차까지 다 산 상태인지 볼 곳이 없었다.
describe('dcaTierProgressNote', () => {
  it('3차 중 2차까지 체결됐으면 남은 차수를 함께 적는다', () => {
    expect(dcaTierProgressNote({ tiers: 3, currentTier: 2, dropPct: 5 })).toBe(
      '물타기 2/3차 체결 — 1차가 남았습니다',
    );
  });

  // 엔진은 `dca_current_tier >= dca_max_tiers` 면 물타기를 멈춘다 — 더 들어갈 돈이 없다.
  it('회차를 다 채웠으면 남은 차수가 없다고 적는다', () => {
    expect(dcaTierProgressNote({ tiers: 3, currentTier: 3, dropPct: 5 })).toBe(
      '물타기 3/3차 체결 — 남은 차수가 없습니다',
    );
  });

  // ★모르면 말하지 않는다(§178)★ 구버전 서버는 이 칸을 아예 안 준다.
  it('칸이 없으면 0차라고 단정하지 않는다', () => {
    expect(dcaTierProgressNote({ tiers: 3, dropPct: 5 })).toBeNull();
    expect(dcaTierProgressNote({ tiers: 3, currentTier: null, dropPct: 5 })).toBeNull();
  });

  // 1차도 아직 안 들어간 줄은 상태 뱃지가 이미 말한다 — 같은 말을 두 번 하지 않는다.
  it('아직 한 차수도 체결되지 않았으면 침묵한다', () => {
    expect(dcaTierProgressNote({ tiers: 3, currentTier: 0, dropPct: 5 })).toBeNull();
  });

  // 단발 진입에 '1/1차' 는 새 사실이 0개다.
  it('물타기가 아닌 전략에는 아무 말도 하지 않는다', () => {
    expect(dcaTierProgressNote({ tiers: 1, currentTier: 1, dropPct: 5 })).toBeNull();
    expect(dcaTierProgressNote({ currentTier: 1, dropPct: 5 })).toBeNull();
  });

  // ★게이트 줄과 한 자리에서 다른 말을 하지 않는다★ 하락 0 이면 남은 차수는
  // 들어올 돈이 아니다 — 체결된 차수만 적고 사유는 `dcaDropGateListNote` 가 말한다.
  it('하락 트리거가 0 이면 남은 차수를 세지 않는다', () => {
    const gated = { tiers: 3, currentTier: 1, dropPct: 0 };
    expect(dcaDropGateApplies(gated)).toBe(true);
    expect(dcaTierProgressNote(gated)).toBe('물타기 1/3차 체결');
  });

  // 서버가 최대 차수보다 큰 수를 주더라도 없는 차수를 지어내지 않는다.
  it('최대 차수를 넘는 값은 최대 차수로 접는다', () => {
    expect(dcaTierProgressNote({ tiers: 3, currentTier: 9, dropPct: 5 })).toBe(
      '물타기 3/3차 체결 — 남은 차수가 없습니다',
    );
  });

  // 데스크톱이 이미 쓰는 말과 같은 어휘다(`StrategyRunList.tsx:592` 「물타기 회차」).
  it('데스크톱과 같은 말을 쓴다', () => {
    expect(dcaTierProgressNote({ tiers: 2, currentTier: 1, dropPct: 5 })).toContain('물타기');
    expect(dcaTierProgressNote({ tiers: 2, currentTier: 1, dropPct: 5 })).toContain('1/2차');
  });

  // ─── 분할매수 중(`entering`) · 청산 중(`exiting`) ───────────────────────────
  // 엔진은 분할 조각마다 `dca_current_tier = 1` 을 쓴다(`_split_buy_tranche:3567`).
  // 1조각만 나간 회에도 그 칸은 1 이므로 「체결」로 적으면 안 나간 돈을 나갔다고
  // 말하는 것이다(§178).
  it('분할매수 중에는 「체결」이 아니라 「진행 중」으로 적는다', () => {
    expect(dcaTierProgressNote({ tiers: 3, currentTier: 1, dropPct: 5, status: 'entering' })).toBe(
      '물타기 1/3차 진행 중 — 2차 이후는 분할매수가 끝난 뒤부터 매수됩니다',
    );
  });

  // 그 구간에는 물타기 판정이 아예 안 돈다(`_dca_should_add` 는 `entered` 갈래 안에만
  // 있다 — `engine:4610` vs `:4555`). 「2차가 남았습니다」는 지금 기다리는 것처럼
  // 읽히므로 **언제부터 보는지**를 적는다.
  it('분할매수 중에는 「남았습니다」로 적지 않는다', () => {
    const note = dcaTierProgressNote({ tiers: 3, currentTier: 1, dropPct: 5, status: 'entering' });
    expect(note).not.toContain('남았습니다');
    expect(note).toContain('분할매수가 끝난 뒤');
  });

  // 하락 0 이면 2차 이후가 아예 안 도니 남은 차수도·이어질 시점도 말하지 않는다 —
  // 그 사실은 바로 아래 `dcaDropGateListNote` 한 줄이 맡는다(`entered` 와 같은 잣대).
  it('분할매수 중이라도 하락 트리거가 0 이면 차수만 적는다', () => {
    expect(dcaTierProgressNote({ tiers: 3, currentTier: 1, dropPct: 0, status: 'entering' })).toBe(
      '물타기 1/3차 진행 중',
    );
  });

  // ★청산 중에는 차수를 적고 «앞으로» 를 세지 않는다★ (조각 ᵈʳᵛ-ᵈᶜᵃᵗⁱᵉʳ ⑵ⁱⁱ)
  // 앞 회차는 여기서 `null` 을 주고 「문구를 사람이 정하라」고 적어 두었다. 문구를
  // 정했으므로 그 시험을 **지우지 않고 기대값만** 바꾼다(그 시험이 그렇게 적어 뒀다).
  // 차수는 그 구간에서 정말 체결된 수다 — 분할매도는 `entered` 갈래에서만 시작된다
  // (`_split_sell_tranche` 를 처음 부르는 자리가 `engine:4668`). 그래서 머리는
  // 「체결」이고, 더 들어갈 돈이 0원이므로 꼬리가 「남았습니다」가 아니다(§178).
  it('청산 중에는 「체결」로 적고 추가 매수가 없다고 말한다', () => {
    expect(dcaTierProgressNote({ tiers: 3, currentTier: 2, dropPct: 5, status: 'exiting' })).toBe(
      '물타기 2/3차 체결 — 분할매도 중이라 추가 매수는 없습니다',
    );
  });

  // 「남았습니다」·「분할매수가 끝난 뒤」는 둘 다 «앞으로 들어올 돈» 을 말하는 꼬리다 —
  // 청산 중에는 그런 돈이 0원이라 어느 쪽도 참이 아니다.
  it('청산 중에는 앞으로를 세는 꼬리를 한 글자도 쓰지 않는다', () => {
    const note = dcaTierProgressNote({ tiers: 3, currentTier: 1, dropPct: 5, status: 'exiting' });
    expect(note).not.toContain('남았습니다');
    expect(note).not.toContain('분할매수가 끝난 뒤');
    expect(note).toContain('추가 매수는 없습니다');
  });

  // 다 채운 채 팔리는 회도 같은 꼬리다 — 「남은 차수가 없습니다」는 아직 살 수 있는
  // 전략의 말이고, 이 줄은 이미 파는 중이다.
  it('청산 중에는 차수를 다 채웠어도 같은 꼬리다', () => {
    expect(dcaTierProgressNote({ tiers: 3, currentTier: 3, dropPct: 5, status: 'exiting' })).toBe(
      '물타기 3/3차 체결 — 분할매도 중이라 추가 매수는 없습니다',
    );
  });

  // ★하락 0 이어도 꼬리를 뗀다면 «왜 멈췄는지» 가 다시 0곳이 된다★ 카드의 게이트 줄
  // (`dcaDropGateListNote`)은 `isActive` 에만 그려져 청산 중에는 0픽셀이다.
  it('청산 중에는 하락 트리거가 0 이어도 같은 꼬리를 붙인다', () => {
    expect(dcaTierProgressNote({ tiers: 3, currentTier: 1, dropPct: 0, status: 'exiting' })).toBe(
      '물타기 1/3차 체결 — 분할매도 중이라 추가 매수는 없습니다',
    );
  });

  // 침묵 조건은 상태보다 앞선다 — 청산 중이어도 모르는 칸·0차·단발은 침묵이다.
  it('청산 중이어도 모르는 칸·0차·단발에는 침묵한다', () => {
    expect(dcaTierProgressNote({ tiers: 3, status: 'exiting', dropPct: 5 })).toBeNull();
    expect(dcaTierProgressNote({ tiers: 3, currentTier: 0, dropPct: 5, status: 'exiting' })).toBeNull();
    expect(dcaTierProgressNote({ tiers: 1, currentTier: 1, dropPct: 5, status: 'exiting' })).toBeNull();
  });

  // 구버전 서버·호출부가 상태를 안 넘기면 종전 문장 그대로다(회귀 방지).
  it('상태를 모르면 종전대로 「체결」로 적는다', () => {
    expect(dcaTierProgressNote({ tiers: 3, currentTier: 2, dropPct: 5 })).toBe(
      '물타기 2/3차 체결 — 1차가 남았습니다',
    );
    expect(dcaTierProgressNote({ tiers: 3, currentTier: 2, dropPct: 5, status: null })).toBe(
      '물타기 2/3차 체결 — 1차가 남았습니다',
    );
    expect(dcaTierProgressNote({ tiers: 3, currentTier: 2, dropPct: 5, status: 'entered' })).toBe(
      '물타기 2/3차 체결 — 1차가 남았습니다',
    );
  });

  // 침묵 조건은 상태보다 앞선다 — 분할매수 중이어도 모르는 칸·0차·단발은 침묵이다.
  it('분할매수 중이어도 모르는 칸·0차·단발에는 침묵한다', () => {
    expect(dcaTierProgressNote({ tiers: 3, status: 'entering', dropPct: 5 })).toBeNull();
    expect(dcaTierProgressNote({ tiers: 3, currentTier: 0, dropPct: 5, status: 'entering' })).toBeNull();
    expect(dcaTierProgressNote({ tiers: 1, currentTier: 1, dropPct: 5, status: 'entering' })).toBeNull();
  });
});

// ★판정만 만들고 화면이 안 부르면 고객에게 0글자다★ 이 파일이 되풀이해 겪은 그 꼴이라
// 배선을 소스로 못박는다(`scheduledExitPending.test.ts` 와 같은 잣대).
describe('예약매매 카드가 물타기 진행 줄을 실제로 그린다', () => {
  const src = readFileSync(resolve(__dirname, '..', '../app/(tabs)/scheduled.tsx'), 'utf-8');

  it('카드가 `dcaTierProgressNote` 를 부르고 서버의 런타임 칸을 넘긴다', () => {
    // ★`from '…'` 를 글자로 담지 않는다★ `scripts/check_all.py` 의 import 훑개가
    //   시험 안의 문자열을 진짜 import 로 읽어 게이트가 빨개진다(ᵍᵃᵗᵉ-ᶜᵏ¹).
    expect(src).toContain('dcaTierProgressNote');
    expect(src).toContain('currentTier: s.dca_current_tier');
  });

  it('총액 줄 아래 · 게이트 줄 위에 선다 — 계획을 읽은 뒤 지금을 읽는다', () => {
    const plan = src.indexOf('dcaPlanNote({');
    const tier = src.indexOf('dcaTierProgressNote({');
    const gate = src.indexOf('dcaDropGateApplies({ tiers: s.dca_max_tiers');
    expect(plan).toBeGreaterThan(0);
    expect(tier).toBeGreaterThan(plan);
    expect(gate).toBeGreaterThan(tier);
  });

  // ★문을 상태 이름으로 나열하지 않는다★ 종전 문은 `isActive || entering || exiting`
  //   셋을 손으로 적어 `paused` 가 빠져 있었다 — 멈춰 둔 물타기 전략에서 PC 는
  //   「2/3」을 적고 폰은 0픽셀이었다(조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓘ). 시험을 지우지 않고 문을
  //   판정 한 벌로 옮긴 뒤 기대값만 뒤집었다.
  it('진행 중인 전략에만 그린다 — 문이 판정 한 벌이다', () => {
    const at = src.indexOf('dcaTierProgressNote({');
    expect(src.slice(Math.max(0, at - 200), at)).toContain("scheduledGroup(s.status) === 'active'");
  });

  // ★문을 되돌리면 분할매수 중인 고객이 다시 0곳이 된다★ (조각 ᵈʳᵛ-ᵈᶜᵃᵗⁱᵉʳ ⑵)
  it('분할매수 중(`entering`)인 줄에도 그린다', () => {
    expect(scheduledGroup('entering')).toBe('active');
  });

  // ★문을 되돌리면 청산 중인 고객이 다시 0곳이 된다★ (조각 ᵈʳᵛ-ᵈᶜᵃᵗⁱᵉʳ ⑵ⁱⁱ)
  it('청산 중(`exiting`)인 줄에도 그린다', () => {
    expect(scheduledGroup('exiting')).toBe('active');
  });

  // ★이 회차가 막은 그 칸★ 일시정지는 되돌릴 수 있는 정지라 이미 들어간 차수가
  //   그대로 남는다 — PC 는 진작부터 그렸다.
  it('일시정지한 줄에도 그린다 — PC 와 같은 말을 한다', () => {
    expect(scheduledGroup('paused')).toBe('active');
    expect(scheduledGroup('pending_entry')).toBe('active');
    expect(scheduledGroup('entered')).toBe('active');
  });

  // ★끝난 전략에는 0픽셀이다★ 더 들어갈 돈이 0원인데 「1차가 남았습니다」로 적으면
  //   지나간 일을 지금 일처럼 적는 거짓이 된다(§178).
  it('청산·만료·취소된 줄에는 0픽셀이다', () => {
    for (const st of ['exited', 'expired', 'cancelled', '', 'nonsense']) {
      expect(scheduledGroup(st)).toBe('closed');
    }
  });

  // ★차수만 적고 사유를 안 적으면 2차를 기다리는 것처럼 읽힌다(§178)★ 하락 0 인
  //   전략에서 차수 줄은 꼬리를 떼고 사유를 게이트 줄에 맡긴다 — 두 줄의 문이 어긋나면
  //   일시정지·분할 중인 전략에서 사유가 0곳이 된다(조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓘ).
  it('게이트 줄이 차수 줄과 같은 문을 쓴다 — 사유를 잃지 않는다', () => {
    const tier = src.indexOf('dcaTierProgressNote({');
    const gate = src.indexOf('dcaDropGateApplies({ tiers: s.dca_max_tiers');
    expect(gate).toBeGreaterThan(tier);
    expect(src.slice(Math.max(0, gate - 120), gate)).toContain("scheduledGroup(s.status) === 'active'");
  });

  // 하락 0 인 회에 차수 줄이 꼬리를 떼는 것이 이 짝의 전제다 — 전제가 바뀌면 위 시험도
  // 다시 봐야 한다.
  it('하락 0 이면 차수 줄은 사유를 안 적는다(게이트 줄이 맡는다)', () => {
    const note = dcaTierProgressNote({ tiers: 3, currentTier: 1, dropPct: 0, status: 'paused' });
    expect(note).toBe('물타기 1/3차 체결');
    expect(note).not.toContain('남았습니다');
  });

  // 문구를 판정이 갈라 쓰려면 상태가 실제로 넘어가야 한다 — 안 넘기면 분할매수 중에도
  // 「체결」이 뜬다.
  it('카드가 상태를 판정에 넘긴다', () => {
    const at = src.indexOf('dcaTierProgressNote({');
    expect(src.slice(at, at + 400)).toContain('status: s.status');
  });
});

// ★PC 와 폰이 같은 값을 넣고 서로 다른 전략을 등록하던 결함(ᵈʳᵛ-ᶜᵃᵖᵗⁱᵉʳᵖʰⁿ)★
// 백엔드·엔진은 아직 상한을 알지 못하므로 폼에서 상한 안 회차 수로 깎아 본다.
describe('scheduledFormDcaMaxTiers — 폰 등록 폼이 PC 와 같이 상한을 지킨다', () => {
  const base = {
    dcaEnabled: true,
    dcaMaxTiers: '3',
    dcaMultiplier: '2',
    entrySizeType: 'krw',
    entrySizeValue: '200000',
    perStockCap: '500000',
    assetClass: 'stock',
  };

  it('상한 안에 들어가는 회차 수로 깎는다 — 20·40·80 만, 상한 50 → 1회차만', () => {
    expect(scheduledFormDcaMaxTiers(base)).toBe(1);
  });

  it('상한이 넉넉하면 고객이 고른 회차 그대로 간다', () => {
    expect(scheduledFormDcaMaxTiers({ ...base, perStockCap: '2000000' })).toBe(3);
  });

  it('상한 무제한(0·빈칸·숫자 아님)이면 깎지 않는다', () => {
    for (const cap of ['0', '', 'abc']) {
      expect(scheduledFormDcaMaxTiers({ ...base, perStockCap: cap })).toBe(3);
    }
  });

  it('물타기를 끄면 1차다 — 상한과 무관하게', () => {
    expect(scheduledFormDcaMaxTiers({ ...base, dcaEnabled: false })).toBe(1);
  });

  it('계약 수·잔고 비율 입력은 상한을 견주지 않는다', () => {
    expect(scheduledFormDcaMaxTiers({ ...base, entrySizeType: 'shares' })).toBe(3);
    expect(scheduledFormDcaMaxTiers({ ...base, entrySizeType: 'percent_balance' })).toBe(3);
  });

  it('달러 정산 계좌에는 원 상한을 들이밀지 않는다', () => {
    for (const ac of ['us_stock', 'spot', 'futures']) {
      expect(scheduledFormDcaMaxTiers({ ...base, assetClass: ac })).toBe(3);
    }
  });

  it('1차 투입금이 0 이하면 셈하지 않는다', () => {
    expect(scheduledFormDcaMaxTiers({ ...base, entrySizeValue: '0' })).toBe(3);
  });

  it('깎은 값도 1~10 클램프 안에 있다', () => {
    // 1차부터 이미 넘으면 0 → 1로 띄운다.
    expect(scheduledFormDcaMaxTiers({ ...base, perStockCap: '100000' })).toBe(1);
  });

  it('폼 소스가 이 함수를 부르고 그 결과를 `dca_max_tiers` 에 싣는다', () => {
    const src = readFileSync(resolve(__dirname, '..', '../app/scheduled-new.tsx'), 'utf-8');
    expect(src).toContain('scheduledFormDcaMaxTiers({');
    expect(src).toContain('dca_max_tiers: dcaMaxTiersForSubmit');
  });
});
