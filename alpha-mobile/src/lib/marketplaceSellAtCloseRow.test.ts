/**
 * 전략마켓 상세 «종가매도» 행 — 폰 (2026-09-26)
 *
 * 이 행이 없던 게 아니라 **시각을 안 말했다.** `'사용 (장 마감 시 청산)'` 고정 문구
 * 한 줄이라 NXT 20:00 전략과 KRX 15:20 전략이 상세에서 구별되지 않았다.
 */
import { describe, it, expect } from 'vitest'
import {
  sellAtCloseRowVerdict,
  sellAtCloseRowApplies,
  sellAtCloseRowNote,
  SELL_AT_CLOSE_ROW_FIXED_TIME_NOTE,
  SELL_AT_CLOSE_ROW_REGISTERED_DEFAULT,
} from './marketplaceSellAtCloseRow';
import { SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE } from './sellAtCloseSaved';
import { strategyRows } from './marketplace';

describe('전략마켓 상세 · 종가매도 행', () => {
  it('꺼졌거나 칸이 없는 옛 게시본에는 행을 세우지 않는다(§178)', () => {
    for (const v of [undefined, null, false]) {
      const r = sellAtCloseRowVerdict({ sellAtClose: v as never, assetClass: 'stock' })
      expect(r.kind).toBe('silent')
      expect(r.value).toBeNull()
      expect(r.note).toBeNull()
      expect(sellAtCloseRowApplies({ sellAtClose: v as never })).toBe(false)
    }
  })

  it('★이 조각의 핵심★ NXT 20:00 과 KRX 15:20 이 서로 다른 문장이 된다', () => {
    const nxt = sellAtCloseRowVerdict({ sellAtClose: true, assetClass: 'stock', closeTimeKst: '20:00' })
    const krx = sellAtCloseRowVerdict({ sellAtClose: true, assetClass: 'stock', closeTimeKst: '15:20' })
    expect(nxt.kind).toBe('runs')
    expect(krx.kind).toBe('runs')
    expect(nxt.value).toContain('20:00')
    expect(krx.value).toContain('15:20')
    expect(nxt.value).not.toBe(krx.value)
    // 옛 고정 문구로 되돌아가지 않는다.
    expect(nxt.value).not.toBe('사용 (장 마감 시 청산)')
  })

  it('돌 때는 보유 중에만 판다는 것과 휴장일 처리를 말한다', () => {
    const r = sellAtCloseRowVerdict({ sellAtClose: true, assetClass: 'stock', closeTimeKst: '20:00' })
    expect(r.note).toContain('보유 중이면')
    expect(r.note).toContain('휴장일')
    expect(r.note).toContain('다음 개장일')
    expect(r.note).toContain('그날 사지 않았으면')
    // 익절·손절에 닿지 않아도 판다 — 이게 고객이 놓치는 지점이다.
    expect(r.note).toContain('익절·손절에 닿지 않아도')
  })

  it('국내주식이 아니면 «안 도는 것을 팔지 않는다»', () => {
    for (const ac of ['coin', 'futures', 'all']) {
      const r = sellAtCloseRowVerdict({ sellAtClose: true, assetClass: ac, closeTimeKst: '15:20' })
      expect(r.kind).toBe('ignored')
      expect(r.value).toContain('돌지 않음')
      expect(r.note).toContain('무시')
      // 안 도는데 시각을 적으면 그 시각에 판다고 읽힌다.
      expect(r.value).not.toContain('15:20')
    }
  })

  it('자산군이 없는 게시본에서는 도는지 단정하지 않는다', () => {
    const r = sellAtCloseRowVerdict({ sellAtClose: true, assetClass: undefined, closeTimeKst: '20:00' })
    expect(r.kind).toBe('unknown')
    expect(r.value).toContain('20:00')
    expect(r.note).toContain('가릴 수 없습니다')
  })

  it('마감 시각이 없거나 모양이 틀리면 단정하지 않고 복제 결과를 알린다', () => {
    for (const t of [undefined, null, '', '  ', '25:00', '15:70', '1520', '오후 3시']) {
      const r = sellAtCloseRowVerdict({ sellAtClose: true, assetClass: 'stock', closeTimeKst: t as never })
      expect(r.kind).toBe('runs')
      expect(r.value).toBe('사용 (장 마감 시각 이후 시장가 청산)')
      expect(r.note).toContain(SELL_AT_CLOSE_ROW_REGISTERED_DEFAULT)
      expect(r.note).toContain('마감 시각이 없어')
    }
  })

  it('앞뒤 공백이 붙은 시각도 그대로 읽는다', () => {
    const r = sellAtCloseRowVerdict({ sellAtClose: true, assetClass: ' stock ', closeTimeKst: ' 20:00 ' })
    expect(r.kind).toBe('runs')
    expect(r.value).toContain('20:00')
  })

  it('금액·수익을 한 글자도 말하지 않는다(컴플라이언스)', () => {
    const texts = ['stock', 'coin', undefined].flatMap((ac) => {
      const r = sellAtCloseRowVerdict({ sellAtClose: true, assetClass: ac, closeTimeKst: '20:00' })
      return [r.value ?? '', r.note ?? '']
    })
    for (const t of texts) {
      expect(t).not.toMatch(/원|％|%|수익|보장|자동매매|일임/)
    }
  })
})


/*
  상세 행으로 실제로 서는지 — 판정이 맞아도 `strategyRows` 가 안 부르면 고객에게는
  여전히 고정 문구다. 폰은 `strategyRows` 를 export 하므로 여기서 함께 못박는다
  (PC 쪽 같은 함수는 컴포넌트 안의 지역 함수라 같은 시험을 걸 자리가 없다).
*/
describe('strategyRows 종가매도 행 (폰 전략마켓 상세)', () => {
  const rowsOf = (extra: Record<string, unknown>) => strategyRows({ ...extra } as never);
  const row = (extra: Record<string, unknown>) => rowsOf(extra).find((r) => r.label === '종가매도');

  it('NXT 20:00 게시본은 상세에 20:00 이 선다 — 옛 고정 문구가 아니다', () => {
    const r = row({ sell_at_close: true, asset_class: 'stock', close_time_kst: '20:00' })!;
    expect(r.value).toContain('20:00');
    expect(r.value).not.toBe('사용 (장 마감 시 청산)');
    expect(r.note).toContain('보유 중이면');
  });

  it('KRX 15:20 게시본과 NXT 20:00 게시본이 상세에서 다른 문장이다', () => {
    const krx = row({ sell_at_close: true, asset_class: 'stock', close_time_kst: '15:20' })!;
    const nxt = row({ sell_at_close: true, asset_class: 'stock', close_time_kst: '20:00' })!;
    expect(krx.value).not.toBe(nxt.value);
  });

  it('옛 게시본(칸 없음)·꺼진 게시본에는 행이 서지 않는다', () => {
    expect(row({ asset_class: 'stock' })).toBeUndefined();
    expect(row({ sell_at_close: false, asset_class: 'stock' })).toBeUndefined();
  });

  it('국내주식이 아닌 게시본은 행은 서되 시각을 팔지 않는다', () => {
    const r = row({ sell_at_close: true, asset_class: 'coin', close_time_kst: '15:20' })!;
    expect(r.value).toContain('돌지 않음');
    expect(r.value).not.toContain('15:20');
  });
});

describe('★마감이 평소와 다른 거래일 — 이 행이 적은 청산 시각은 바뀌지 않는다★', () => {
  const runs = { sellAtClose: true, assetClass: 'stock', closeTimeKst: '20:00' };

  it('도는 갈래가 이 꼬리로 끝난다 — 시각을 아는 회·모르는 회 둘 다', () => {
    expect(sellAtCloseRowNote(runs)!.endsWith(SELL_AT_CLOSE_ROW_FIXED_TIME_NOTE)).toBe(true);
    expect(sellAtCloseRowNote({ ...runs, closeTimeKst: null })!.endsWith(SELL_AT_CLOSE_ROW_FIXED_TIME_NOTE)).toBe(true);
  });

  it('★글자를 못 박는다★ 비워 두면 위 `endsWith` 가 늘 참이 되어 눈이 먼다', () => {
    expect(SELL_AT_CLOSE_ROW_FIXED_TIME_NOTE).toBe(
      '정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.',
    );
  });

  it('★내 전략 목록 쪽과 한 글자도 다르지 않다★ 같은 사실을 두 말로 하면 상담이 갈라진다', () => {
    expect(SELL_AT_CLOSE_ROW_FIXED_TIME_NOTE).toBe(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE);
  });

  it('★달력을 화면에 베끼지 않는다(§178)★ 날짜·시각 숫자가 0개다', () => {
    expect(SELL_AT_CLOSE_ROW_FIXED_TIME_NOTE).not.toMatch(/[0-9]/);
    for (const word of ['수능', '한글날', '설날', '추석', '공휴일']) {
      expect(SELL_AT_CLOSE_ROW_FIXED_TIME_NOTE).not.toContain(word);
    }
  });

  it('★엔진이 무시하는 갈래·도는지 못 가리는 갈래에는 안 붙인다★', () => {
    expect(sellAtCloseRowNote({ ...runs, assetClass: 'crypto' })!).not.toContain(SELL_AT_CLOSE_ROW_FIXED_TIME_NOTE);
    expect(sellAtCloseRowNote({ ...runs, assetClass: null })!).not.toContain(SELL_AT_CLOSE_ROW_FIXED_TIME_NOTE);
  });
});
