import { describe, it, expect } from 'vitest';
import {
  buyAtCloseSavedVerdict,
  buyAtCloseSavedApplies,
  buyAtCloseSavedNote,
  BUY_AT_CLOSE_SAVED_WINDOW_MIN,
  BUY_AT_CLOSE_SAVED_DEFAULT_TIME,
  BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE,
} from './buyAtCloseSaved';

/** 목록이 실제로 넘기는 모양 그대로. */
const saved = (over: Record<string, unknown> = {}) => ({
  buyAtClose: true,
  assetClass: 'stock',
  status: 'pending_entry',
  closeTimeKst: '15:20',
  entryConditionLabel: 'RSI 30 이하',
  ...over,
});

describe('종가매수를 안 쓴 전략의 화면은 한 글자도 안 바뀐다', () => {
  it('꺼져 있으면 침묵한다 — 자산군·상태와 무관하게', () => {
    for (const assetClass of ['stock', 'us_stock', 'crypto', 'spot', 'futures']) {
      for (const status of ['pending_entry', 'entered', 'exited', 'expired', 'cancelled']) {
        const v = buyAtCloseSavedVerdict(saved({ buyAtClose: false, assetClass, status }));
        expect(v.kind).toBe('silent');
        expect(v.note).toBeNull();
        expect(buyAtCloseSavedApplies(saved({ buyAtClose: false, assetClass, status }))).toBe(false);
      }
    }
  });

  it('★구버전 서버가 필드를 안 주면(undefined/null) 침묵한다 — 모르는 것을 단정하지 않는다(§178)★', () => {
    expect(buyAtCloseSavedVerdict(saved({ buyAtClose: undefined })).note).toBeNull();
    expect(buyAtCloseSavedVerdict(saved({ buyAtClose: null })).note).toBeNull();
    expect(buyAtCloseSavedApplies({})).toBe(false);
  });
});

describe('진입 전에만 말한다 — 종가매수는 진입에만 관여한다', () => {
  it('이미 샀거나 끝난 전략에는 "삽니다" 를 적지 않는다', () => {
    for (const status of ['entered', 'exited', 'expired', 'cancelled']) {
      const v = buyAtCloseSavedVerdict(saved({ status }));
      expect(v.kind).toBe('silent');
      expect(v.note).toBeNull();
    }
  });

  it('진입 대기 중이면 말한다', () => {
    expect(buyAtCloseSavedVerdict(saved()).kind).toBe('runs');
  });
});

describe('★돌고 있는 종가매수 — 진입조건이 평가되지 않는다는 사실을 말한다(§178)★', () => {
  it('고객이 고른 조건 이름을 그대로 적고, 평가되지 않는다고 말한다', () => {
    const note = buyAtCloseSavedNote(saved())!;
    expect(note).toContain('RSI 30 이하');
    expect(note).toContain('평가되지 않습니다');
  });

  it('언제 사는지(마감 시각 + 15분 창)와 시장가라는 것을 적는다', () => {
    const note = buyAtCloseSavedNote(saved({ closeTimeKst: '14:50' }))!;
    expect(note).toContain('14:50');
    expect(note).toContain(`${BUY_AT_CLOSE_SAVED_WINDOW_MIN}분`);
    expect(note).toContain('시장가');
  });

  it('휴장일에 안 산다는 것을 적는다 — 그날 안 사도 고장이 아니다', () => {
    expect(buyAtCloseSavedNote(saved())!).toContain('휴장일');
  });

  it('마감 시각이 비었거나 공백이면 서버 기본값을 적는다 — 시각을 비워 두지 않는다', () => {
    for (const closeTimeKst of ['', '   ', null, undefined]) {
      expect(buyAtCloseSavedNote(saved({ closeTimeKst }))!).toContain(BUY_AT_CLOSE_SAVED_DEFAULT_TIME);
    }
  });

  it('진입조건 라벨이 없어도 문장이 깨지지 않는다', () => {
    const note = buyAtCloseSavedNote(saved({ entryConditionLabel: '' }))!;
    expect(note).toContain('위 진입조건과 진입 가격은 평가되지 않습니다');
    expect(note).not.toContain("''");
  });

  it('★금액·수익을 한 글자도 말하지 않는다★', () => {
    const note = buyAtCloseSavedNote(saved())!;
    for (const banned of ['원', '수익', '%', '손실']) {
      expect(note).not.toContain(banned);
    }
  });
});

describe('국내주식이 아니면 엔진이 무시한다 — 그 사실을 말한다', () => {
  it('코인·해외주식·선물에 저장돼 있으면 "돌지 않습니다" 로 적는다', () => {
    for (const assetClass of ['us_stock', 'crypto', 'spot', 'futures']) {
      const v = buyAtCloseSavedVerdict(saved({ assetClass }));
      expect(v.kind).toBe('ignored');
      expect(v.note).toContain('돌지 않습니다');
      expect(v.note).toContain('진입조건대로');
    }
  });

  it('무시되는 전략에는 매수 시각을 적지 않는다 — 사지 않는데 시각을 적으면 거짓말이다', () => {
    const note = buyAtCloseSavedNote(saved({ assetClass: 'crypto', closeTimeKst: '15:20' }))!;
    expect(note).not.toContain('15:20');
    expect(note).not.toContain('시장가');
  });
});

describe('★마감이 평소와 다른 거래일 — 매수 창이 여는 시각은 바뀌지 않는다★', () => {
  it('돌고 있는 갈래가 이 꼬리로 끝난다', () => {
    expect(buyAtCloseSavedNote(saved())!.endsWith(BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE)).toBe(true);
    expect(
      buyAtCloseSavedNote(saved({ entryConditionLabel: '' }))!.endsWith(
        BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE,
      ),
    ).toBe(true);
  });

  it('★글자를 못 박는다★ 비워 두면 위 `endsWith` 가 늘 참이 되어 눈이 먼다', () => {
    expect(BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE).toBe(
      '정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.',
    );
  });

  it('★달력을 화면에 베끼지 않는다(§178)★ 날짜·시각 숫자가 0개다', () => {
    expect(BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE).not.toMatch(/[0-9]/);
    for (const word of ['수능', '한글날', '설날', '추석', '공휴일']) {
      expect(BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE).not.toContain(word);
    }
  });

  it('★엔진이 무시하는 전략에는 안 붙인다★ 시각을 안 적는 갈래다', () => {
    const ignored = buyAtCloseSavedNote(saved({ assetClass: 'crypto' }))!;
    expect(ignored).not.toContain(BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE);
    expect(ignored).not.toContain('마감');
  });
});
