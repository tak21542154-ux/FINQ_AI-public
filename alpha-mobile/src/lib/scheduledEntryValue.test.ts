import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  scheduledEntryValueError,
  SCHEDULED_ENTRY_VALUE_EMPTY,
} from './scheduledEntryValue';

/** `app/scheduled-new.tsx` 의 `ENTRY_TYPES` 와 **같은 표**(`needsValue` 칸만). */
const NEEDS: Record<string, boolean> = {
  price_below: true,
  price_above: true,
  rsi_below: true,
  macd_cross_up: false,
  ma_cross_up: true,
  bb_lower: false,
  market: false,
  finq_condition: false,
};

const err = (t: string, raw: string) => scheduledEntryValueError(t, raw, NEEDS[t]);

describe('scheduledEntryValueError — 서버가 거절할 값을 누르기 전에 막는다', () => {
  it('★이 조각의 결함 ⑴★ `.` 은 종전에 통과해 422 로 갔다 — 이제 칸에서 막는다', () => {
    // 종전: `!'.'`=false · `Number('.')`=NaN · `NaN<=0`=false ⟹ 통과 → JSON null → 422
    expect(Number('.')).toBeNaN();
    expect(err('price_below', '.')).toBe(SCHEDULED_ENTRY_VALUE_EMPTY);
  });

  it('★같은 결함의 다른 갈래★ `-`·`abc`·`-.` 도 막는다', () => {
    for (const raw of ['-', 'abc', '-.', '1e']) {
      expect(err('price_above', raw)).toBe(SCHEDULED_ENTRY_VALUE_EMPTY);
    }
  });

  it('★이 조각의 결함 ⑵★ RSI 임계 300 — 종전에는 [등록] 뒤 서버 400 이었다', () => {
    expect(err('rsi_below', '300')).toBe(
      'RSI 임계값은 100 이하여야 합니다. (100 초과는 항상 충족되어 즉시 매수됩니다)',
    );
    expect(err('rsi_below', '101')).toBeTruthy();
  });

  it('★같은 결함의 다른 갈래★ 장기 MA 3·200 — 엔진은 범위 밖을 조용히 20 으로 바꾼다', () => {
    const note = '장기 이동평균 기간은 5~120 사이여야 합니다.';
    expect(err('ma_cross_up', '3')).toBe(note);
    expect(err('ma_cross_up', '200')).toBe(note);
  });

  it('경계는 서버와 같다 — RSI 100 · MA 5·120 은 통과한다', () => {
    expect(err('rsi_below', '100')).toBeNull();
    expect(err('ma_cross_up', '5')).toBeNull();
    expect(err('ma_cross_up', '120')).toBeNull();
  });

  it('빈칸·공백·0·음수 — 가격 조건은 ★종전 그 한 마디★ 로 돌려준다(화면 문장이 안 바뀐다)', () => {
    for (const raw of ['', '   ', '0', '-5']) {
      expect(err('price_below', raw)).toBe(SCHEDULED_ENTRY_VALUE_EMPTY);
    }
  });

  it('빈칸·공백·0·음수 — RSI·MA 는 PC 와 같은 조건별 힌트로 돌려준다(Q-150)', () => {
    for (const raw of ['', '   ', '0', '-5']) {
      expect(err('rsi_below', raw)).toBe('RSI 임계값 입력 (0~100)');
      expect(err('ma_cross_up', raw)).toBe('장기 MA 기간 입력 (5~120)');
    }
  });

  it('★가격 조건에는 범위를 걸지 않는다★ 70000·0.00001234 는 그대로 통과한다', () => {
    expect(err('price_below', '70000')).toBeNull();
    expect(err('price_above', '0.00001234')).toBeNull();
    // 가격은 100 을 넘어도 막지 않는다 — RSI 규칙이 새면 정상 주문이 막힌다.
    expect(err('price_above', '91000000')).toBeNull();
  });

  it('★값을 안 쓰는 조건은 한 번도 막지 않는다★ MACD골든·볼린저하단·즉시·조건검색식', () => {
    for (const t of ['macd_cross_up', 'bb_lower', 'market', 'finq_condition']) {
      expect(err(t, '')).toBeNull();
      expect(err(t, '.')).toBeNull();
      expect(err(t, '999')).toBeNull();
    }
  });

  it('모르는 조건 이름은 범위를 단정하지 않는다 — 빈칸만 본다', () => {
    expect(scheduledEntryValueError('future_thing', '999999', true)).toBeNull();
    expect(scheduledEntryValueError('future_thing', '.', true)).toBe(SCHEDULED_ENTRY_VALUE_EMPTY);
  });
});

describe('배선 — 화면이 이 한 벌을 등록·미리보기 양쪽에서 부른다', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'app', 'scheduled-new.tsx'), 'utf8');

  it('등록·미리보기 두 자리에서 부른다', () => {
    const calls = src.match(/scheduledEntryValueError\(/g) ?? [];
    expect(calls.length).toBe(2);
  });

  /* ★종전 한 줄이 ‹게이트로는› 0곳이다★ `Number(entryValue) <= 0` 이라는 글자는
     위 두 자리의 **머리말 안에** 남아 있다(무엇을 고쳤는지 적은 자리다). 그래서
     글자 수를 세지 않고 ⟪`if (…)` 조건으로 쓰이는가⟫ 를 센다 — 그게 결함이었다. */
  it('★종전 한 줄이 게이트로 쓰이는 자리가 0곳이다★', () => {
    expect(src).not.toMatch(/if\s*\([^)]*Number\(entryValue\)\s*<=\s*0/);
    expect(src).not.toMatch(/if\s*\([^)]*!entryValue\s*\|\|/);
  });

  it('빈칸 갈래는 종전 두 문장을 그대로 쓴다(새 말을 만들지 않았다)', () => {
    expect(src).toContain("'진입 조건 값을 입력하세요.'");
    expect(src).toContain('을(를) 입력하세요.');
  });

  it('★주문 경로에 끼어들지 않는다★ 이 한 벌은 side·quantity·실자금 문을 안 만진다', () => {
    const lib = readFileSync(join(__dirname, 'scheduledEntryValue.ts'), 'utf8');
    for (const f of ['_LIVE_ORDER_ENABLED', 'quantity', 'side:']) {
      expect(lib).not.toContain(f);
    }
  });
});
