import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  sellAtCloseSavedVerdict,
  sellAtCloseSavedApplies,
  sellAtCloseSavedNote,
  SELL_AT_CLOSE_SAVED_DEFAULT_TIME,
  SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE,
} from './sellAtCloseSaved';

const held = { sellAtClose: true, assetClass: 'stock', status: 'entered', closeTimeKst: '15:20' };

describe('침묵해야 하는 경우 — 화면이 한 글자도 안 바뀐다', () => {
  it('꺼져 있으면 침묵한다', () => {
    expect(sellAtCloseSavedVerdict({ ...held, sellAtClose: false }).kind).toBe('silent');
    expect(sellAtCloseSavedNote({ ...held, sellAtClose: false })).toBeNull();
  });

  it('구버전 서버가 필드를 안 주면(undefined) 침묵한다 — 모르는 것을 단정하지 않는다', () => {
    expect(sellAtCloseSavedVerdict({ ...held, sellAtClose: undefined }).kind).toBe('silent');
    expect(sellAtCloseSavedVerdict({ ...held, sellAtClose: null }).kind).toBe('silent');
    expect(sellAtCloseSavedApplies({ assetClass: 'stock', status: 'entered' })).toBe(false);
  });

  it('이미 끝난 전략에는 침묵한다 — 지난 이야기다', () => {
    for (const status of ['exited', 'stopped', 'expired', 'failed', '']) {
      expect(sellAtCloseSavedVerdict({ ...held, status }).kind).toBe('silent');
    }
  });
});

describe('국내주식이 아니면 — 엔진이 무시한다', () => {
  it('저장돼 있어도 "돌지 않습니다" 로 적는다', () => {
    for (const assetClass of ['crypto', 'us_stock', 'futures']) {
      const v = sellAtCloseSavedVerdict({ ...held, assetClass });
      expect(v.kind).toBe('ignored');
      expect(v.note).toContain('돌지 않습니다');
    }
  });

  it('★사지도 팔지도 않는데 청산 시각을 적으면 거짓말이다★ 시각을 적지 않는다', () => {
    const note = sellAtCloseSavedNote({ ...held, assetClass: 'crypto' })!;
    expect(note).not.toContain('15:20');
  });

  it('진입 전이어도 자산군이 먼저다', () => {
    expect(sellAtCloseSavedVerdict({ ...held, assetClass: 'crypto', status: 'pending_entry' }).kind)
      .toBe('ignored');
  });
});

describe('보유 중(entered) — 지금 돌고 있다', () => {
  it('현재 시제로 적고 청산 시각을 적는다', () => {
    const v = sellAtCloseSavedVerdict(held);
    expect(v.kind).toBe('runs');
    expect(v.note).toContain('돌고 있습니다');
    expect(v.note).toContain('15:20');
  });

  it('매도조건이 걸리지 않아도 판다는 것을 말한다 — 이것이 고객이 모르던 사실이다', () => {
    expect(sellAtCloseSavedNote(held)).toContain('매도조건이 걸리지 않아도');
  });

  it('전량 시장가라는 것을 말한다', () => {
    const note = sellAtCloseSavedNote(held)!;
    expect(note).toContain('전량');
    expect(note).toContain('시장가');
  });

  it('휴장일에는 안 판다는 것을 말한다', () => {
    expect(sellAtCloseSavedNote(held)).toContain('휴장일');
  });
});

describe('진입 전(pending_entry) — 사면 이렇게 된다', () => {
  const pending = { ...held, status: 'pending_entry' };

  it('미래 시제로 적는다 — 아직 돌고 있는 것이 아니다', () => {
    const v = sellAtCloseSavedVerdict(pending);
    expect(v.kind).toBe('pending');
    expect(v.note).toContain('진입한 뒤');
    expect(v.note).not.toContain('돌고 있습니다');
  });

  it('보유 중 문구와 다른 문장이다', () => {
    expect(sellAtCloseSavedNote(pending)).not.toBe(sellAtCloseSavedNote(held));
  });

  it('휴장일 꼬리는 두 시제가 같다', () => {
    expect(sellAtCloseSavedNote(pending)).toContain('휴장일');
  });
});

describe('마감 시각 표기', () => {
  it('저장된 시각을 그대로 쓴다', () => {
    const note = sellAtCloseSavedNote({ ...held, closeTimeKst: '14:00' })!;
    expect(note).toContain('14:00');
    expect(note).not.toContain('15:20');
  });

  it('비었거나 없으면 서버 기본값으로 적는다', () => {
    expect(sellAtCloseSavedNote({ ...held, closeTimeKst: '' })).toContain(SELL_AT_CLOSE_SAVED_DEFAULT_TIME);
    expect(sellAtCloseSavedNote({ ...held, closeTimeKst: undefined })).toContain(SELL_AT_CLOSE_SAVED_DEFAULT_TIME);
  });
});

describe('applies 는 note 와 어긋나지 않는다', () => {
  it('말할 것이 있을 때만 true 다', () => {
    for (const sellAtClose of [true, false, undefined]) {
      for (const assetClass of ['stock', 'crypto']) {
        for (const status of ['pending_entry', 'entered', 'exited']) {
          const input = { sellAtClose, assetClass, status, closeTimeKst: '15:20' };
          expect(sellAtCloseSavedApplies(input)).toBe(sellAtCloseSavedNote(input) !== null);
        }
      }
    }
  });
});

describe('금액·수익을 말하지 않는다', () => {
  it('숫자는 시각뿐이다', () => {
    for (const note of [sellAtCloseSavedNote(held), sellAtCloseSavedNote({ ...held, status: 'pending_entry' })]) {
      expect(note).not.toMatch(/원|％|%|수익|손실/);
    }
  });
});

describe('★마감 시각이 평소와 다른 거래일 — 저장된 시각은 바뀌지 않는다★', () => {
  const pending = { ...held, status: 'pending_entry' };

  it('살아 있는 두 갈래가 이 꼬리로 끝난다', () => {
    expect(sellAtCloseSavedNote(held)!.endsWith(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE)).toBe(true);
    expect(sellAtCloseSavedNote(pending)!.endsWith(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE)).toBe(true);
  });

  it('★글자를 못 박는다★ 비워 두면 위 `endsWith` 가 늘 참이 되어 눈이 먼다', () => {
    expect(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE).toBe(
      '정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.',
    );
  });

  it('★달력을 화면에 베끼지 않는다(§178)★ 날짜·시각 숫자가 0개다', () => {
    expect(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE).not.toMatch(/[0-9]/);
    for (const word of ['수능', '한글날', '설날', '추석', '공휴일']) {
      expect(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE).not.toContain(word);
    }
  });

  it('★엔진이 무시하는 전략에는 안 붙인다★', () => {
    const ignored = sellAtCloseSavedNote({ ...held, assetClass: 'crypto' })!;
    expect(ignored).not.toContain(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE);
    expect(ignored).not.toContain('마감');
  });
});

describe('★자동보유선을 켠 전략 — 「위 매도조건」 이라는 이름을 짚지 않는다(조각 ᵈʳᵛ-ˢᵃᶜˡᵃᵘᵗᵒʰˡᵈ ㊁)★', () => {
  const autoHold = { ...held, autoHoldEnabled: true };

  it('엔진이 그 가지에 한 번도 닿지 않는다 — 소스로 못 박는다', () => {
    const engine = readFileSync(
      resolve(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py'),
      'utf-8',
    );
    expect(engine).toContain('auto_hold_enabled');
    expect(engine).toContain('자동보유선 관리 중 — 정규 매도 로직 스킵');
    // 종가청산 분기는 자동보유선 블록 **위** 에 있다 — 그래서 본문(마감 시각 전량
    // 청산)은 자동보유선을 켠 전략에도 참이다. 틀리는 것은 이름 한 마디뿐이다.
    const close = engine.indexOf('exit_reason = "close_time"');
    const auto = engine.indexOf('# 1.5) #8 자동보유선');
    expect(close).toBeGreaterThan(0);
    expect(auto).toBeGreaterThan(close);
  });

  it('보유 중 — 「매도조건」 이 0글자다', () => {
    const note = sellAtCloseSavedNote(autoHold)!;
    expect(note).not.toContain('매도조건');
    expect(note).not.toContain('걸리지 않아도');
  });

  it('보유 중 — ★본문은 그대로 선다★ 마감 시각에 전량 나가는 사실이 사라지지 않는다', () => {
    const note = sellAtCloseSavedNote(autoHold)!;
    expect(note).toContain('종가청산으로 돌고 있습니다');
    expect(note).toContain('15:20 이 지나면 보유분 전량을 시장가로 청산합니다');
    expect(note.endsWith(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE)).toBe(true);
    expect(sellAtCloseSavedVerdict(autoHold).kind).toBe('runs');
  });

  it('진입 전 — 「매도조건」 만 빠지고 나머지는 그대로다', () => {
    const note = sellAtCloseSavedNote({ ...autoHold, status: 'pending_entry' })!;
    expect(note).not.toContain('매도조건');
    expect(note).toContain('종가청산이 켜져 있습니다 — 진입한 뒤 15:20 이 지나면 보유분 전량을 시장가로 청산합니다.');
  });

  it('★국내주식이 아닌 전략 — 앞머리는 그대로 두고 그 마디만 뺀다★', () => {
    const note = sellAtCloseSavedNote({ ...autoHold, assetClass: 'crypto' })!;
    expect(note).toBe('이 전략에는 종가청산이 저장돼 있지만 국내주식이 아니라 돌지 않습니다.');
    expect(sellAtCloseSavedVerdict({ ...autoHold, assetClass: 'crypto' }).kind).toBe('ignored');
  });

  it('★자동보유선을 안 켠 전략은 한 글자도 안 바뀐다★ 종전 문장을 못 박는다', () => {
    for (const v of [undefined, null, false]) {
      const held2 = { ...held, autoHoldEnabled: v };
      expect(sellAtCloseSavedNote(held2)).toContain('위 매도조건이 걸리지 않아도');
      expect(sellAtCloseSavedNote({ ...held2, status: 'pending_entry' })).toContain('위 매도조건이 걸리지 않아도');
      expect(sellAtCloseSavedNote({ ...held2, assetClass: 'crypto' })).toContain('위 매도조건대로만 청산합니다.');
    }
  });

  it('★갈래 판정은 안 바뀐다★ 이 칸은 글자만 고른다 — applies 는 그대로다', () => {
    for (const assetClass of ['stock', 'crypto']) {
      for (const status of ['pending_entry', 'entered', 'exited']) {
        const base = { ...held, assetClass, status };
        expect(sellAtCloseSavedApplies({ ...base, autoHoldEnabled: true })).toBe(
          sellAtCloseSavedApplies(base),
        );
        expect(sellAtCloseSavedVerdict({ ...base, autoHoldEnabled: true }).kind).toBe(
          sellAtCloseSavedVerdict(base).kind,
        );
      }
    }
  });

  it('★카드가 그 칸을 넘긴다★ 안 넘기면 화면은 종전 거짓말을 계속한다', () => {
    const card = readFileSync(resolve(__dirname, '..', '../app/(tabs)/scheduled.tsx'), 'utf-8');
    // 고지 호출 **안** 에 있어야 한다 — 같은 파일의 형제 고지들이 같은 칸을 같은
    // 글자로 넘기므로, 파일 전역 검사는 눈이 먼다(PC 형제 조각에서 실제로 겪었다).
    expect(card).toMatch(
      /sellAtCloseSavedNote\(\{[^}]*autoHoldEnabled: s\.auto_hold_enabled[^}]*\}\)/,
    );
  });
});
