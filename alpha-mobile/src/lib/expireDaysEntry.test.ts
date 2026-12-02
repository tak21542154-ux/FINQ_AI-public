import { describe, it, expect } from 'vitest';
import {
  expireDaysEntryVerdict,
  expireDaysEntryNote,
  expireDaysEntryBlocks,
  expireDaysSentValue,
  EXPIRE_DAYS_MIN,
  EXPIRE_DAYS_MAX,
  EXPIRE_DAYS_DEFAULT,
} from './expireDaysEntry';

/**
 * 폰 예약매매 폼의 «유효기간 (일)» 한 칸 — ★422 보다 조용한 성공이 더 나쁘다★
 * 를 못 박는다. 폼이 싣는 식은 `app/scheduled-new.tsx:1112` 그대로이고,
 * 서버는 `expires_in_days: int = Field(default=5, ge=1, le=30)` 다.
 */
describe('expireDaysSentValue — 폼이 실제로 싣는 그 수', () => {
  it('폼의 식과 한 글자도 다르지 않게 센다', () => {
    // Math.max(1, Math.min(30, Number(raw)))
    expect(expireDaysSentValue('5')).toBe(5);
    expect(expireDaysSentValue('')).toBe(1); // Number('') === 0
    expect(expireDaysSentValue('   ')).toBe(1);
    expect(expireDaysSentValue('45')).toBe(30);
    expect(expireDaysSentValue('0.5')).toBe(1);
    expect(expireDaysSentValue('7.5')).toBe(7.5);
    expect(expireDaysSentValue('-3')).toBe(1);
    expect(Number.isNaN(expireDaysSentValue('abc'))).toBe(true);
    expect(Number.isNaN(expireDaysSentValue('.'))).toBe(true);
    expect(Number.isNaN(expireDaysSentValue(null))).toBe(true);
  });
});

describe('expireDaysEntryVerdict — 정상', () => {
  it('화면 기본값 5 는 한 글자도 안 뜬다', () => {
    const v = expireDaysEntryVerdict('5');
    expect(v.kind).toBe('runs');
    expect(v.ok).toBe(true);
    expect(v.note).toBeNull();
    expect(v.field).toBeNull();
  });

  it('두 경계값(1·30)은 그대로 통과한다 — 서버가 ge=1·le=30 으로 받는 그 수다', () => {
    expect(expireDaysEntryNote(String(EXPIRE_DAYS_MIN))).toBeNull();
    expect(expireDaysEntryNote(String(EXPIRE_DAYS_MAX))).toBeNull();
    expect(expireDaysEntryBlocks('1')).toBe(false);
    expect(expireDaysEntryBlocks('30')).toBe(false);
  });

  it('숫자로 들어와도 같은 잣대다 — 칸을 숫자로 쥔 화면도 있다', () => {
    expect(expireDaysEntryNote(5)).toBeNull();
    expect(expireDaysEntryBlocks(45)).toBe(true);
  });

  it('앞뒤 공백은 값으로 보지 않는다', () => {
    expect(expireDaysEntryNote(' 7 ')).toBeNull();
  });
});

describe('expireDaysEntryVerdict — ★422 가 아니라 조용히 성공하는 셋★', () => {
  it('칸이 비면 1일짜리로 등록된다 — 화면·서버 기본값 5 와 다르다고 말한다', () => {
    const v = expireDaysEntryVerdict('');
    expect(v.kind).toBe('shortened');
    expect(v.ok).toBe(false);
    expect(v.field).toBe('유효기간 (일)');
    // ★무엇이 실리는지★ 와 ★무엇이 기본인지★ 를 둘 다 적는다 — 한쪽만 적으면 못 고친다.
    expect(v.note).toContain(`${EXPIRE_DAYS_MIN}일`);
    expect(v.note).toContain(`${EXPIRE_DAYS_DEFAULT}일`);
    expect(v.note).toContain('진입 전에 만료');
    expect(expireDaysEntryBlocks('')).toBe(true);
  });

  it('공백만 적어도 빈칸과 같다', () => {
    expect(expireDaysEntryVerdict('   ').kind).toBe('shortened');
    expect(expireDaysEntryVerdict(null).kind).toBe('shortened');
    expect(expireDaysEntryVerdict(undefined).kind).toBe('shortened');
  });

  it('31 이상은 30 으로 깎여 등록된다 — 적은 수와 실리는 수를 둘 다 적는다', () => {
    const v = expireDaysEntryVerdict('45');
    expect(v.kind).toBe('capped');
    expect(v.ok).toBe(false);
    expect(v.note).toContain('45일');
    expect(v.note).toContain(`${EXPIRE_DAYS_MAX}일`);
  });

  it('1 미만은 1 로 깎여 등록된다 — 0·0.5·음수 셋 다', () => {
    for (const raw of ['0', '0.5', '-3']) {
      const v = expireDaysEntryVerdict(raw);
      expect(v.kind, raw).toBe('shortened');
      expect(v.note, raw).toContain('진입 전에 만료');
    }
  });
});

describe('expireDaysEntryVerdict — ★서버가 422 로 거절하는 둘★', () => {
  it('숫자로 안 읽히면 거절된다고 말한다 — NaN 은 JSON null 로 실린다', () => {
    for (const raw of ['abc', '.', '-', '5일']) {
      const v = expireDaysEntryVerdict(raw);
      expect(v.kind, raw).toBe('not_number');
      expect(v.ok, raw).toBe(false);
      expect(v.note, raw).toContain('숫자');
    }
  });

  it('소수는 범위 안이어도 거절된다 — int 필드다', () => {
    const v = expireDaysEntryVerdict('7.5');
    expect(v.kind).toBe('not_integer');
    expect(v.note).toContain('정수');
    expect(v.note).toContain('7.5일');
  });

  it('30.5 는 30 으로 깎이므로 ★정수 거절이 아니라 상한 깎임★ 이다', () => {
    // Math.min(30, 30.5) === 30 → 서버는 받는다. 거짓말하지 않는다(§178).
    expect(expireDaysEntryVerdict('30.5').kind).toBe('capped');
  });
});

describe('문구 규칙(§178)', () => {
  it('금액·손익을 한 글자도 말하지 않는다', () => {
    for (const raw of ['', '45', '0', '7.5', 'abc']) {
      const note = expireDaysEntryNote(raw) ?? '';
      expect(note, raw).not.toMatch(/원|달러|USDT|수익|손실|%/);
    }
  });

  it('고칠 방법을 반드시 한 마디 적는다 — 무엇이 틀렸는지만 말하면 못 고친다', () => {
    for (const raw of ['', '45', '0', '7.5', 'abc']) {
      expect(expireDaysEntryNote(raw) ?? '', raw).toMatch(/적으세요|낮추세요|빼고/);
    }
  });

  it('칸 이름은 화면에 찍혀 있는 그 글자다 — 영문 칸 이름을 쓰지 않는다', () => {
    for (const raw of ['', '45', '0', '7.5', 'abc']) {
      const note = expireDaysEntryNote(raw) ?? '';
      expect(note, raw).toContain('유효기간 (일)');
      expect(note, raw).not.toContain('expires_in_days');
    }
  });
});
