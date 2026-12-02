import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HALF_SELL_MIN_HOLD_QTY, halfSellQtyFloorNote } from './halfSellQtyFloor';

/** 기본 입력 — ‹수량› 1주 · 국내주식 · 두 토글 꺼짐(이 한 가지가 말하는 자리다). */
function base(over: Partial<Parameters<typeof halfSellQtyFloorNote>[0]> = {}) {
  return {
    halfSellEnabled: true,
    sizeType: 'shares',
    sizeValue: '1',
    assetClass: 'stock',
    dcaEnabled: false,
    splitEnabled: false,
    ...over,
  };
}

/** 엔진이 정말 0 을 돌려주는지 ⟪그 식 그대로⟫ 셈한다 — `int(total / 2)` (`:3244`). */
function engineHalfSellQty(total: number): number {
  return Math.trunc(total / 2);
}

describe('halfSellQtyFloorNote — 절반매도가 영영 0주가 되는 수량', () => {
  it('수량 1주 + 절반익절 켜짐이면 말한다', () => {
    const note = halfSellQtyFloorNote(base());
    expect(note).toBeTruthy();
    expect(note).toContain('절반 익절은 한 번도 나가지 않습니다');
    expect(note).toContain('수량 1주로 진입하면');
    expect(note).toContain('0주로 내려갑니다');
    expect(note).toContain('2주 이상');
  });

  it('1~1.9 주는 모두 1주로 내려가 같은 말을 한다(엔진 `int()` 와 같은 셈)', () => {
    for (const v of ['1', '1.0', '1.5', '1.99']) {
      const note = halfSellQtyFloorNote(base({ sizeValue: v }));
      expect(note, v).toBeTruthy();
      expect(note, v).toContain('수량 1주로 진입하면');
      // 그 수량에서 엔진이 정말 0 을 판다
      expect(engineHalfSellQty(Math.floor(Number(v)))).toBe(0);
    }
  });

  it('2주 이상은 ★0픽셀★ 이다 — 엔진이 1주 이상을 판다', () => {
    for (const v of ['2', '2.9', '3', '10', '1000']) {
      expect(halfSellQtyFloorNote(base({ sizeValue: v })), v).toBeNull();
      expect(engineHalfSellQty(Math.floor(Number(v))), v).toBeGreaterThanOrEqual(1);
    }
  });

  it('절반익절 토글이 꺼져 있으면 ★0픽셀★ 이다(그 값을 아예 안 보낸다)', () => {
    expect(halfSellQtyFloorNote(base({ halfSellEnabled: false }))).toBeNull();
  });

  it('보유가 늘 수 있는 회에는 침묵한다 — 「영영」 을 지어내지 않는다(§178)', () => {
    expect(halfSellQtyFloorNote(base({ dcaEnabled: true }))).toBeNull();
    expect(halfSellQtyFloorNote(base({ splitEnabled: true }))).toBeNull();
    expect(halfSellQtyFloorNote(base({ dcaEnabled: true, splitEnabled: true }))).toBeNull();
  });

  it('금액·비율 단위는 ★0픽셀★ 이다 — 수량이 체결가에 달려 있어 셀 수 없다', () => {
    for (const st of ['krw', 'usdt', 'percent_balance', '', null, undefined]) {
      expect(halfSellQtyFloorNote(base({ sizeType: st })), String(st)).toBeNull();
    }
  });

  it('정수로 내려가지 않는 자산군은 ★0픽셀★ 이다 — 절반이 소수로 나간다', () => {
    for (const ac of ['crypto', 'spot', 'futures', '', null, undefined]) {
      expect(halfSellQtyFloorNote(base({ assetClass: ac })), String(ac)).toBeNull();
    }
  });

  it('앞문(`scheduledEntrySizeError`)이 막는 값에는 두 말을 겹치지 않는다', () => {
    for (const v of ['', ' ', '.', '-', '-1', '0', '0.5', 'abc', null, undefined]) {
      expect(halfSellQtyFloorNote(base({ sizeValue: v })), String(v)).toBeNull();
    }
  });

  it('국내 파생은 단위·조사가 「계약」·「으로」 다', () => {
    const note = halfSellQtyFloorNote(base({ assetClass: 'kr_futures', sizeValue: '1' }));
    expect(note).toContain('수량 1계약으로 진입하면');
    expect(note).toContain('0계약으로 내려갑니다');
    expect(note).toContain('2계약 이상');
    expect(halfSellQtyFloorNote(base({ assetClass: 'KR_OPTIONS', sizeValue: '1' }))).toContain('계약');
  });

  it('미국주식도 같은 결함이다(엔진 `_STOCK_LIKE`)', () => {
    expect(halfSellQtyFloorNote(base({ assetClass: 'us_stock' }))).toContain('0주로');
  });

  it('경계값 상수는 엔진 식 `int(total / 2) >= 1` 의 경계와 같다', () => {
    expect(engineHalfSellQty(HALF_SELL_MIN_HOLD_QTY)).toBe(1);
    expect(engineHalfSellQty(HALF_SELL_MIN_HOLD_QTY - 1)).toBe(0);
  });
});

/**
 * ★근거가 소스에서 사라지면 이 고지는 거짓말이 된다★ — 엔진 두 줄을 읽어 못 박는다.
 * (형제 `envHoldQtyFractionNote`(PC)가 같은 꼴로 `total / 2` 를 읽는다.)
 */
describe('근거 배선 — 엔진이 여전히 ⟪보유의 절반을 정수로⟫ 판다', () => {
  const enginePath = resolve(
    __dirname,
    '../../../alpha-backend/app/engine/scheduled_strategy_engine.py',
  );
  const engine = readFileSync(enginePath, 'utf8').replace(/\r\n/g, '\n');

  it('`int(total / 2)` 가 그대로 있다 — 비율대로 팔게 바뀌면 이 시험이 빨개진다', () => {
    expect(engine).toContain('sell_qty = int(total / 2) if ac in _STOCK_LIKE else total / 2');
  });

  it('`_STOCK_LIKE` 는 여전히 그 넷이다 — 이 한 벌이 세는 넷과 같다', () => {
    expect(engine).toContain(
      '_STOCK_LIKE = ("stock", "us_stock", "kr_futures", "kr_options")',
    );
  });

  it('수량 0 갈래는 주문을 안 내고 보류 문장만 남긴다 — 「등록이 깨진다」가 아니다', () => {
    expect(engine).toContain('setattr(strategy, "_half_sell_qty_zero", True)');
    expect(engine).toContain('절반매도는 나가지 않지만 익절·손절은 계속 ');
  });

  it('차수 물타기·분할 매수는 보유를 늘린다 — 그래서 그 두 회에 침묵한다', () => {
    expect(engine).toContain('s.entry_fill_qty = prev_qty + qty');
  });
});

/** 화면이 이 한 벌을 ⟪정말⟫ 부르는가 — 배선이 끊기면 고객 화면은 다시 0글자다. */
describe('배선 — 폰 등록 폼이 이 한 벌을 부른다', () => {
  const form = readFileSync(resolve(__dirname, '../../app/scheduled-new.tsx'), 'utf8').replace(
    /\r\n/g,
    '\n',
  );

  it('import 와 호출이 둘 다 있다', () => {
    expect(form).toContain("import { halfSellQtyFloorNote } from '../src/lib/halfSellQtyFloor'");
    expect(form).toContain('halfSellQtyFloorNote({');
  });

  it('폼의 그 칸들을 그대로 넘긴다 — 다른 값을 넘기면 판정이 거짓이 된다', () => {
    expect(form).toContain('sizeType: entrySizeType');
    expect(form).toContain('sizeValue: entrySizeValue');
    expect(form).toContain('dcaEnabled,');
    expect(form).toContain('splitEnabled,');
  });

  it('위 절반익절 값 고지가 말하는 회에는 서지 않는다(두 말 겹침 0)', () => {
    expect(form).toContain('{!halfSellEntryNote({ enabled: halfSellEnabled, halfSellPct }) &&');
  });

  it('★막지 않는다★ — 호출은 전부 JSX 안이고 `Alert` 와 같은 줄이 0건이다', () => {
    const jsxStart = form.indexOf('{/* 절반매도 */}');
    expect(jsxStart).toBeGreaterThan(0);
    const calls = form
      .split('\n')
      .map((line, i) => ({ line, i }))
      .filter((r) => r.line.includes('halfSellQtyFloorNote('));
    expect(calls.length).toBe(2); // 판정 1 + 그리기 1
    const importEnd = form.indexOf('\n', form.indexOf("from '../src/lib/halfSellQtyFloor'"));
    for (const c of calls) {
      const at = form.indexOf(c.line);
      expect(at, c.line).toBeGreaterThan(jsxStart);
      expect(at, c.line).toBeGreaterThan(importEnd);
    }
    expect(form.split('\n').some((l) => l.includes('halfSellQtyFloorNote') && l.includes('Alert'))).toBe(
      false,
    );
  });
});
