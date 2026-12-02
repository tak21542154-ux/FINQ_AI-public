import { describe, it, expect } from 'vitest';
import {
  autoHoldApplies,
  autoHoldNextTargetPct,
  autoHoldFloorLabel,
  autoHoldFloorPct,
  autoHoldNote,
  autoHoldSpecText,
  autoHoldFirstFloorNote,
} from './autoHoldNote';

// ★근거는 엔진이다★ `scheduled_strategy_engine.py:3002~3030` 은 auto_hold_enabled 가
// 참이면 그 분기에서 매 폴링 `return` 한다 — 정규 TP·절반매도·트레일링·보유선은
// 평가되지 않고 하드 손절만 병행한다. 이 테스트는 그 사실을 화면 문구로 못박는다.
//
// ★폰 사본(`alpha-mobile/src/lib/autoHoldNote.test.ts`)과 같은 케이스다★ 두 화면이
// 같은 문자열을 내야 하므로 회귀도 같은 자리에 건다 — 문구가 갈라지면
// `scripts/check_qty_text_parity.py` 가 먼저 잡고, 값이 갈라지면 여기서 잡는다.

describe('autoHoldApplies — 모르면 말하지 않는다(§178)', () => {
  it('켜진 전략만 참이다', () => {
    expect(autoHoldApplies({ enabled: true })).toBe(true);
  });

  it('구버전 서버가 필드를 안 주면 침묵한다 — 켜졌다고 단정하지 않는다', () => {
    expect(autoHoldApplies({})).toBe(false);
    expect(autoHoldApplies({ enabled: undefined })).toBe(false);
    expect(autoHoldApplies({ enabled: null })).toBe(false);
  });

  it('꺼진 전략은 참이 아니다 — 안 쓰는 고객 화면은 한 글자도 안 바뀐다', () => {
    expect(autoHoldApplies({ enabled: false })).toBe(false);
    expect(autoHoldSpecText({ enabled: false, firstPct: 3 })).toBeNull();
    expect(autoHoldNote({ enabled: false, firstPct: 3 })).toBeNull();
  });
});

describe('autoHoldNextTargetPct — 엔진의 first + level*step 과 같은 식', () => {
  it('아직 한 단계도 안 올랐으면 첫 목표 그대로', () => {
    expect(autoHoldNextTargetPct({ enabled: true, firstPct: 5, stepPct: 2, level: 0 })).toBe(5);
  });

  it('두 단계 올랐으면 first + 2*step', () => {
    expect(autoHoldNextTargetPct({ enabled: true, firstPct: 5, stepPct: 2, level: 2 })).toBe(9);
  });

  it('값이 없으면 엔진 기본값(3/3)을 그대로 쓴다 — 지어낸 숫자가 아니다', () => {
    expect(autoHoldNextTargetPct({ enabled: true })).toBe(3);
    expect(autoHoldNextTargetPct({ enabled: true, level: 1 })).toBe(6);
  });
});

describe('autoHoldSpecText — 매도조건 줄 옆 짧은 표기', () => {
  it('세 값을 그대로 읽는다', () => {
    expect(autoHoldSpecText({ enabled: true, firstPct: 3, stepPct: 3, scalePct: 30 }))
      .toBe('자동보유선 +3%부터 +3%마다 남은 보유의 30%씩');
  });

  it('소수는 한 자리까지 — 정수에 .0 을 붙이지 않는다', () => {
    expect(autoHoldSpecText({ enabled: true, firstPct: 2.5, stepPct: 1.5, scalePct: 25 }))
      .toBe('자동보유선 +2.5%부터 +1.5%마다 남은 보유의 25%씩');
  });
});

describe('autoHoldNote — 무엇이 돌고 무엇이 안 도는지 같이 적는다', () => {
  const note = autoHoldNote({ enabled: true, firstPct: 3, stepPct: 3, scalePct: 30, level: 1 })!;

  it('다음 목표는 지금 레벨 기준이다 — 첫 목표를 다시 말하지 않는다', () => {
    expect(note).toContain('다음 목표 +6%');
  });

  it('저장된 익절이 안 돈다는 사실을 말한다', () => {
    expect(note).toContain('목표선(익절)');
    expect(note).toContain('평가하지 않습니다');
  });

  it("손절은 병행한다고 밝힌다 — '아무것도 안 판다' 로 읽히면 안 된다", () => {
    expect(note).toContain('손절만 그대로 병행합니다');
  });

  it('금액을 한 글자도 말하지 않는다 — 남은 수량·평단이 이 화면에 없다(§178)', () => {
    expect(note).not.toContain('원');
    expect(note).not.toContain('$');
  });
});

// ★근거는 엔진 한 줄이다★ `scheduled_strategy_engine.py:4811~4813` ::
//     floor_pct = first + (level - 2) * step
//     if level >= 1 and profit_pct <= floor_pct:   → `auto_hold_floor` 전량 청산
// 직전에 «닿은» 목표는 `first + (level-1)*step` 이라 플로어는 그보다 `step` 만큼
// 아래다 — 등록 폼이 그렇게 적어 두었고(`StrategyForm.tsx:1353` 「직전 목표가
// 아래(한 단계)로 하락 시 전량 청산」) 엔진 주석도 같은 말이다. ★이 고지문만★
// 「직전 목표까지」 라고 한 단계 높게 말하고 있었다 — 그 한 단계가 본전·손실 구간을 가른다.
describe('autoHoldFloorPct — 엔진의 first + (level-2)*step 을 그대로 센다', () => {
  it('아직 첫 목표 전(level 0)이면 플로어가 없다 — 엔진이 level>=1 에서만 본다', () => {
    expect(autoHoldFloorPct({ enabled: true, firstPct: 3, stepPct: 3, level: 0 })).toBeNull();
    expect(autoHoldFloorPct({ enabled: true, firstPct: 3, stepPct: 3 })).toBeNull();
  });

  it('첫 목표를 한 번 넘겨 level 1 이면 플로어는 본전(0%)이다 — 직전에 닿은 +3% 가 아니다', () => {
    expect(autoHoldFloorPct({ enabled: true, firstPct: 3, stepPct: 3, level: 1 })).toBe(0);
  });

  it('level 2 의 플로어는 +3% 다 — 직전에 닿은 목표는 +6% 였다', () => {
    expect(autoHoldFloorPct({ enabled: true, firstPct: 3, stepPct: 3, level: 2 })).toBe(3);
  });

  it('step 이 first 보다 크면 플로어가 손실 구간이다 — 지어낸 숫자가 아니라 엔진 식이다', () => {
    expect(autoHoldFloorPct({ enabled: true, firstPct: 3, stepPct: 5, level: 1 })).toBe(-2);
  });

  it('값이 없으면 엔진 기본값(3/3)을 그대로 쓴다', () => {
    expect(autoHoldFloorPct({ enabled: true, level: 1 })).toBe(0);
    expect(autoHoldFloorPct({ enabled: true, level: 3 })).toBe(6);
  });
});

describe('autoHoldFloorLabel — 본전·손실 구간을 수익처럼 적지 않는다(§178)', () => {
  it('양수는 부호를 붙여 적는다', () => {
    expect(autoHoldFloorLabel(3)).toBe('+3%');
    expect(autoHoldFloorLabel(1.5)).toBe('+1.5%');
  });

  it('본전은 「+0%」 가 아니라 본전이라고 적는다', () => {
    expect(autoHoldFloorLabel(0)).toBe('본전(0%)');
  });

  it('음수는 「+-2%」 가 아니고, 손실 구간임을 밝힌다', () => {
    expect(autoHoldFloorLabel(-2)).toBe('-2%(손실 구간)');
    expect(autoHoldFloorLabel(-0.5)).toBe('-0.5%(손실 구간)');
  });
});

describe('autoHoldNote — 되밀림 청산선을 실제 수로 적는다', () => {
  it('level 1 은 본전이라고 말한다 — 종전엔 「직전 목표까지」 라 +3% 로 읽혔다', () => {
    const note = autoHoldNote({ enabled: true, firstPct: 3, stepPct: 3, scalePct: 30, level: 1 })!;
    expect(note).toContain('본전(0%) 아래로 되밀리면 남은 전량이 청산됩니다');
    expect(note).toContain('직전에 닿은 목표 +3% 가 아니라');
    expect(note).not.toContain('직전 목표까지 되밀리면');
  });

  it('step 이 first 보다 크면 손실 구간임을 숨기지 않는다', () => {
    const note = autoHoldNote({ enabled: true, firstPct: 3, stepPct: 5, scalePct: 30, level: 1 })!;
    expect(note).toContain('-2%(손실 구간) 아래로 되밀리면');
  });

  it('아직 첫 목표 전이면 청산선이 없다고 말한다 — 있는 것처럼 적지 않는다', () => {
    const note = autoHoldNote({ enabled: true, firstPct: 3, stepPct: 3, scalePct: 30, level: 0 })!;
    expect(note).toContain('아직 첫 목표에 닿지 않아 되밀림 전량청산선은 없습니다');
    expect(note).not.toContain('아래로 되밀리면');
  });

  it('무엇이 안 도는지는 종전 그대로 같이 적는다', () => {
    const note = autoHoldNote({ enabled: true, firstPct: 3, stepPct: 3, scalePct: 30, level: 1 })!;
    expect(note).toContain('평가하지 않습니다');
    expect(note).toContain('손절만 그대로 병행합니다');
    expect(note).not.toContain('원');
    expect(note).not.toContain('$');
  });
});

// ── 등록 폼이 적는 «첫 되밀림 전량청산선» (조각 ᵈʳᵛ-ᵃʰᶠᵒʳᵐᶠˡᵒᵒʳ · 2026-10-08) ──
// ★폼은 규칙만 말하고 숫자를 0글자로 두었다★ PC 등록 폼의 자동보유선 상자는
// 「직전 목표가 아래(한 단계)로 하락 시 전량 청산합니다」 라고 ⟪규칙⟫ 만 적었고,
// 폰 토글 힌트는 「되밀리면 전량 청산」 다섯 글자였다 — 그 선이 몇 %인지는
// 바로 옆 두 칸으로 이미 정해지는데(`first - step` · 엔진 `:4811`) 두 폼 다 안 적었다.
// 기본값(3/3)에서 그 선은 ★본전(0%)★ 이고 상향 스텝을 첫 목표가보다 크게 적으면
// ★손실 구간★ 이다. 자동보유선을 켜면 목표선·절반매도·트레일링·보유선이 모두
// 평가되지 않고 하드 손절만 병행하므로, 이 한마디가 ⟪등록 전에 손절선을 볼⟫ 단서다.
describe('autoHoldFirstFloorNote — 등록 폼이 적는 첫 청산선', () => {
  it('꺼져 있으면 침묵한다 — 안 쓰는 고객 화면은 0픽셀이다', () => {
    expect(autoHoldFirstFloorNote({ enabled: false, firstPct: 3, stepPct: 3 })).toBeNull();
    expect(autoHoldFirstFloorNote({ enabled: undefined, firstPct: 3, stepPct: 3 })).toBeNull();
  });

  it('기본값(3/3)에서 그 선을 본전이라고 말한다 — 「+3% 는 지켰다」 로 읽히지 않게', () => {
    const note = autoHoldFirstFloorNote({ enabled: true, firstPct: 3, stepPct: 3 })!;
    expect(note).toContain('첫 목표 +3% 에 닿은 뒤부터 되밀림 전량청산선이 생깁니다');
    expect(note).toContain('본전(0%)');
    expect(note).toContain('직전에 닿은 목표가 아니라 그보다 한 단계 아래');
    expect(note).toContain('나머지는 본전에 청산됩니다');
  });

  it('상향 스텝이 첫 목표가보다 크면 손실 구간이라고 말하고 손절선을 가리킨다', () => {
    const note = autoHoldFirstFloorNote({ enabled: true, firstPct: 3, stepPct: 10 })!;
    expect(note).toContain('-7%(손실 구간)');
    expect(note).toContain('이익이 아니라 손실에서 청산됩니다');
    expect(note).toContain('손절선을 함께 확인하세요');
  });

  it('첫 목표가가 스텝보다 크면 이익 구간이라 군더더기를 안 붙인다', () => {
    const note = autoHoldFirstFloorNote({ enabled: true, firstPct: 10, stepPct: 3 })!;
    expect(note).toContain('+7%');
    expect(note).not.toContain('손실');
    expect(note).not.toContain('본전');
  });

  it('소수도 등록 폼과 같은 자리로 적는다', () => {
    expect(autoHoldFirstFloorNote({ enabled: true, firstPct: 2.5, stepPct: 1.5 }))
      .toContain('첫 목표 +2.5% 에 닿은 뒤부터');
    expect(autoHoldFirstFloorNote({ enabled: true, firstPct: 2.5, stepPct: 1.5 })).toContain('+1%');
  });

  it('빈칸·0·NaN 은 엔진 기본값(3/3)으로 읽는다 — 지어내지 않는다', () => {
    const base = autoHoldFirstFloorNote({ enabled: true, firstPct: 3, stepPct: 3 });
    expect(autoHoldFirstFloorNote({ enabled: true, firstPct: NaN, stepPct: 0 })).toBe(base);
  });

  it('저장된 전략 고지와 같은 선을 말한다 — 폼과 목록이 갈라지면 안 된다', () => {
    const inp = { enabled: true, firstPct: 3, stepPct: 5 };
    const floor = autoHoldFloorPct({ ...inp, level: 1 })!;
    expect(autoHoldFirstFloorNote(inp)!).toContain(autoHoldFloorLabel(floor));
    expect(autoHoldNote({ ...inp, scalePct: 30, level: 1 })!).toContain(autoHoldFloorLabel(floor));
  });

  it('금액을 한 글자도 말하지 않는다(§178) — 폼에는 평단·수량이 없다', () => {
    const note = autoHoldFirstFloorNote({ enabled: true, firstPct: 3, stepPct: 10 })!;
    expect(note).not.toContain('원');
    expect(note).not.toContain('$');
  });
});
