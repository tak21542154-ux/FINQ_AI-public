// 폰 모의투자 체결 내역의 「무엇을 근거로 체결됐나」 표시 (조각 ⓡ-1ᵇ¹ᵇ‴ᵃ¹ᵃ¹ᵖ)
//
// ★이 파일이 지키는 것★
// ① 서버가 `delayed` 를 안 준 옛 기록에 "실시간이었다" 를 대신 말하지 않는다(§178).
// ② 종전부터 있던 `*` 각주 문구가 한 글자도 바뀌지 않는다.
// ③ 아무 줄에도 안 붙은 표시를 각주로 설명하지 않는다.

import { describe, it, expect } from 'vitest';
import { fillBasisSuffix, fillBasisFootnotes, FILL_BASIS_NOTES } from './paperFillBasis';

describe('fillBasisSuffix — 서버가 말한 것만 표시한다', () => {
  it('실호가로 체결된 실시간 건은 아무 표시도 안 붙는다(빈 칸도 안 만든다)', () => {
    expect(fillBasisSuffix({ fill_model: 'order_book', delayed: false })).toBe('');
  });

  it('호가 미연동 체결은 종전대로 " *" 하나다', () => {
    expect(fillBasisSuffix({ fill_model: 'last_price', delayed: false })).toBe(' *');
  });

  it('★지연 시세로 체결된 건은 † 를 붙인다★ — 종전 폰 화면은 아무 말도 없었다', () => {
    expect(fillBasisSuffix({ fill_model: 'order_book', delayed: true })).toBe(' †');
  });

  it('둘 다면 둘 다 붙는다', () => {
    expect(fillBasisSuffix({ fill_model: 'last_price', delayed: true })).toBe(' *†');
  });

  it('delayed 를 서버가 안 준 옛 기록은 모르는 것이므로 침묵한다(§178)', () => {
    expect(fillBasisSuffix({ fill_model: 'order_book' })).toBe('');
    expect(fillBasisSuffix({ fill_model: 'order_book', delayed: null })).toBe('');
  });

  it('fill_model 이 없어도 지연은 말한다 — 두 사실은 서로 다른 칸이다', () => {
    expect(fillBasisSuffix({ delayed: true })).toBe(' †');
  });
});

describe('fillBasisFootnotes — 쓰인 표시만 설명한다', () => {
  it('지연 건이 하나도 없으면 † 각주를 달지 않는다', () => {
    expect(fillBasisFootnotes([{ fill_model: 'last_price', delayed: false }])).toEqual([
      '* 호가 미연동 — 현재가 기준 체결',
    ]);
  });

  it('지연 건만 있으면 † 각주만 단다', () => {
    expect(fillBasisFootnotes([{ fill_model: 'order_book', delayed: true }])).toEqual([
      '† 지연 시세 기준 체결 — 실시간 값이 아닙니다',
    ]);
  });

  it('한 줄씩 따로 해당해도 각주는 둘 다 나온다', () => {
    expect(
      fillBasisFootnotes([
        { fill_model: 'last_price', delayed: false },
        { fill_model: 'order_book', delayed: true },
      ]),
    ).toEqual([
      '* 호가 미연동 — 현재가 기준 체결',
      '† 지연 시세 기준 체결 — 실시간 값이 아닙니다',
    ]);
  });

  it('빈 목록이면 각주도 없다', () => {
    expect(fillBasisFootnotes([])).toEqual([]);
  });
});

describe('종전 문구 고정', () => {
  it("★'* 호가 미연동 — 현재가 기준 체결' 은 폰 화면에 이미 있던 문구 그대로다★", () => {
    expect(FILL_BASIS_NOTES[0].footnote).toBe('* 호가 미연동 — 현재가 기준 체결');
    expect(FILL_BASIS_NOTES[0].mark).toBe('*');
  });

  it('PC 와 같은 말을 한다 — 지연 각주 문구가 데스크톱과 동일하다', () => {
    expect(FILL_BASIS_NOTES[1].footnote).toBe('† 지연 시세 기준 체결 — 실시간 값이 아닙니다');
  });
});
